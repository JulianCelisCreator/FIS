import { Injectable, Logger, Optional } from '@nestjs/common';
import { BaseDatosService } from '../../common/database/base-datos.service.js';
import {
  type EstadoPlanCarteraG4,
  type IPuertoG4SedesCartera,
  type SedePistaG4,
} from '../interfaces/external-dependencies.interfaces.js';
import { G4SedesCarteraMockAdapter } from './g4-sedes-cartera.mock.adapter.js';

interface FilaSedeDb {
  id: number;
  nombre: string;
  pista?: string | null;
  aforoMaximoFisico?: number | null;
}

interface FilaPlanCarteraM5Db {
  patinadorId: number;
  estadoCartera: 'AL_DIA' | 'PENDIENTE' | 'VENCIDO';
  planId: number | null;
  nombrePlan: string | null;
  planEstado: 'ACTIVO' | 'INACTIVO' | null;
  diasPorSemana: number | null;
}

const AFORO_FISICO_DEFECTO = 25;

function esIdNumerico(valor: string): boolean {
  return /^\d+$/.test(valor.trim());
}

function mapearPlanCartera(fila: FilaPlanCarteraM5Db): EstadoPlanCarteraG4 {
  const planActivo = fila.planId !== null && fila.planEstado === 'ACTIVO';
  const alDiaEnPagos = fila.estadoCartera !== 'VENCIDO';
  return {
    estudianteId: String(fila.patinadorId),
    nombrePlan: fila.nombrePlan ?? 'Sin plan activo',
    planActivo,
    alDiaEnPagos,
    estadoCartera: fila.estadoCartera,
    limiteClasesSemanales: planActivo ? (fila.diasPorSemana ?? 6) : 0,
  };
}

/**
 * Adaptador real de integración con Sedes (tabla `sede`) y Módulo 5 (Planes y Cartera)
 * sobre PostgreSQL.
 *
 * - Cubre DEP-G4-01 leyendo `sede` (compatible tanto con la migración `pista` +
 *   `aforo_maximo_fisico` como con el esquema base de `sede`).
 * - Cubre DEP-G4-02 leyendo `v_estado_cartera`, `asignacion_plan` y `plan` de M5.
 * - Mantiene respaldo controlado hacia `G4SedesCarteraMockAdapter` si la BD no está
 *   disponible o aún no tiene registros semilla cargados.
 */
@Injectable()
export class G4SedesCarteraDbAdapter implements IPuertoG4SedesCartera {
  private readonly logger = new Logger(G4SedesCarteraDbAdapter.name);

  constructor(
    @Optional() private readonly baseDatos: BaseDatosService | undefined,
    private readonly respaldoMock: G4SedesCarteraMockAdapter,
  ) {}

  private async consultarSedesActivasDb(): Promise<FilaSedeDb[]> {
    if (!this.baseDatos) return [];
    try {
      return await this.baseDatos.consultar<FilaSedeDb>(
        `SELECT id,
                nombre,
                pista,
                aforo_maximo_fisico AS "aforoMaximoFisico"
         FROM sede
         WHERE activa = true
         ORDER BY nombre, id`,
      );
    } catch (error) {
      // Compatibilidad con bases donde aún no se aplicó la migración 2026-11-30-m3-sede-pista-aforo.sql
      const codigo = (error as { code?: string }).code;
      if (codigo === '42703') {
        return this.baseDatos.consultar<FilaSedeDb>(
          `SELECT id, nombre FROM sede WHERE activa = true ORDER BY nombre, id`,
        );
      }
      throw error;
    }
  }

  /** DEP-G4-01: Lista sedes/pistas activas y su capacidad física máxima desde tabla `sede`. */
  async listarSedesYPistas(): Promise<SedePistaG4[]> {
    if (!this.baseDatos) {
      return this.respaldoMock.listarSedesYPistas();
    }

    try {
      const filas = await this.consultarSedesActivasDb();
      if (filas.length === 0) {
        return this.respaldoMock.listarSedesYPistas();
      }

      return filas.map((fila) => ({
        sedeId: String(fila.id),
        nombreSede: fila.nombre,
        pista: fila.pista?.trim() || `Pista principal · ${fila.nombre}`,
        aforoMaximoFisico: fila.aforoMaximoFisico ?? AFORO_FISICO_DEFECTO,
      }));
    } catch (error) {
      this.logger.warn(
        `[DEP-G4-01] Fallback a sedes mock por error de BD: ${(error as Error).message}`,
      );
      return this.respaldoMock.listarSedesYPistas();
    }
  }

  async obtenerSedePorId(sedeId: string): Promise<SedePistaG4 | undefined> {
    if (!this.baseDatos) {
      return this.respaldoMock.obtenerSedePorId(sedeId);
    }

    const sedes = await this.listarSedesYPistas();
    const encontrada = sedes.find(
      (s) =>
        s.sedeId === sedeId ||
        s.nombreSede.toLowerCase() === sedeId.toLowerCase(),
    );
    return encontrada ?? this.respaldoMock.obtenerSedePorId(sedeId);
  }

  /** DEP-G4-02: Consulta el plan activo y el estado de cartera (`v_estado_cartera`) en M5. */
  async obtenerEstadoPlanYCartera(
    estudianteId: string,
  ): Promise<EstadoPlanCarteraG4> {
    if (!this.baseDatos || !esIdNumerico(estudianteId)) {
      return this.respaldoMock.obtenerEstadoPlanYCartera(estudianteId);
    }

    try {
      const [fila] = await this.baseDatos.consultar<FilaPlanCarteraM5Db>(
        `SELECT p.id AS "patinadorId",
                ec.estado AS "estadoCartera",
                pa.plan_id AS "planId",
                pa.nombre AS "nombrePlan",
                pa.plan_estado AS "planEstado",
                pa.dias_por_semana AS "diasPorSemana"
         FROM patinador p
         JOIN v_estado_cartera ec ON ec.patinador_id = p.id
         LEFT JOIN LATERAL (
           SELECT a.plan_id,
                  pl.nombre,
                  pl.estado AS plan_estado,
                  pl.dias_por_semana
           FROM asignacion_plan a
           JOIN plan pl ON pl.id = a.plan_id
           WHERE a.patinador_id = p.id
             AND a.fecha_inicio <= current_date
             AND (a.fecha_fin IS NULL OR a.fecha_fin >= current_date)
           ORDER BY a.fecha_inicio DESC, a.id DESC
           LIMIT 1
         ) pa ON true
         WHERE p.id = $1`,
        [Number(estudianteId)],
      );

      if (!fila) {
        return this.respaldoMock.obtenerEstadoPlanYCartera(estudianteId);
      }

      return mapearPlanCartera(fila);
    } catch (error) {
      this.logger.warn(
        `[DEP-G4-02] Fallback a cartera mock para ${estudianteId}: ${(error as Error).message}`,
      );
      return this.respaldoMock.obtenerEstadoPlanYCartera(estudianteId);
    }
  }

  async listarEstadosPlanYCartera(): Promise<EstadoPlanCarteraG4[]> {
    if (!this.baseDatos) {
      return this.respaldoMock.listarEstadosPlanYCartera();
    }

    try {
      const filas = await this.baseDatos.consultar<FilaPlanCarteraM5Db>(
        `SELECT p.id AS "patinadorId",
                ec.estado AS "estadoCartera",
                pa.plan_id AS "planId",
                pa.nombre AS "nombrePlan",
                pa.plan_estado AS "planEstado",
                pa.dias_por_semana AS "diasPorSemana"
         FROM patinador p
         JOIN v_estado_cartera ec ON ec.patinador_id = p.id
         LEFT JOIN LATERAL (
           SELECT a.plan_id,
                  pl.nombre,
                  pl.estado AS plan_estado,
                  pl.dias_por_semana
           FROM asignacion_plan a
           JOIN plan pl ON pl.id = a.plan_id
           WHERE a.patinador_id = p.id
             AND a.fecha_inicio <= current_date
             AND (a.fecha_fin IS NULL OR a.fecha_fin >= current_date)
           ORDER BY a.fecha_inicio DESC, a.id DESC
           LIMIT 1
         ) pa ON true
         WHERE p.activo = true
         ORDER BY p.id`,
      );

      if (filas.length === 0) {
        return this.respaldoMock.listarEstadosPlanYCartera();
      }

      return filas.map(mapearPlanCartera);
    } catch (error) {
      this.logger.warn(
        `[DEP-G4-02] Fallback a lista de cartera mock por error de BD: ${(error as Error).message}`,
      );
      return this.respaldoMock.listarEstadosPlanYCartera();
    }
  }
}
