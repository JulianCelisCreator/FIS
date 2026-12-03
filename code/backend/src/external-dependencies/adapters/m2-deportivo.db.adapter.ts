import { Injectable, Logger, Optional } from '@nestjs/common';
import { BaseDatosService } from '../../common/database/base-datos.service.js';
import { NivelesRepository } from '../../modules/m2-gestion-deportiva/repositories/niveles.repository.js';
import {
  type CategoriaClubM2,
  type IPuertoM2Deportivo,
  type NivelTecnicoM2,
  type PerfilDeportivoEstudianteM2,
} from '../interfaces/external-dependencies.interfaces.js';
import { M2DeportivoMockAdapter } from './m2-deportivo.mock.adapter.js';

interface FilaCategoriaDb {
  id: number;
  nombre: string;
  edadMin: number;
  edadMax: number | null;
}

interface FilaPerfilDeportivoDb {
  patinadorId: number;
  nombreCompleto: string;
  nivelId: number | null;
  categoriaId: number | null;
  activo: boolean;
}

function esIdNumerico(valor: string): boolean {
  return /^\d+$/.test(valor.trim());
}

/**
 * Adaptador real de integración con Módulo 2 (Gestión Deportiva) sobre PostgreSQL.
 *
 * Cubre DEP-M2-01 (`nivel` vía `NivelesRepository`), DEP-M2-02 (`categoria`) y
 * DEP-M2-03 (`patinador` + `patinador_nivel` + `patinador_categoria`), con
 * respaldo controlado hacia `M2DeportivoMockAdapter` si la base de datos no está
 * disponible o aún no tiene registros cargados.
 */
@Injectable()
export class M2DeportivoDbAdapter implements IPuertoM2Deportivo {
  private readonly logger = new Logger(M2DeportivoDbAdapter.name);

  constructor(
    @Optional() private readonly baseDatos: BaseDatosService | undefined,
    @Optional() private readonly nivelesRepo: NivelesRepository | undefined,
    private readonly respaldoMock: M2DeportivoMockAdapter,
  ) {}

  /** DEP-M2-01: Catálogo real de niveles técnicos activos desde M2 (`nivel`). */
  async listarNivelesTecnicosActivos(): Promise<NivelTecnicoM2[]> {
    if (!this.baseDatos) {
      return this.respaldoMock.listarNivelesTecnicosActivos();
    }

    try {
      const filas = this.nivelesRepo
        ? await this.nivelesRepo.listar(this.baseDatos.consultor)
        : await this.baseDatos.consultar<{
            id: number;
            nombre: string;
            descripcion: string | null;
            activo: boolean;
          }>(
            `SELECT id, nombre, descripcion, activo
             FROM nivel
             WHERE activo = true
             ORDER BY orden, nombre`,
          );

      const activos = filas
        .filter((nivel) => nivel.activo)
        .map<NivelTecnicoM2>((nivel) => ({
          nivelId: String(nivel.id),
          nombre: nivel.nombre,
          descripcion: nivel.descripcion ?? '',
          activo: nivel.activo,
        }));

      if (activos.length === 0) {
        return this.respaldoMock.listarNivelesTecnicosActivos();
      }

      return activos;
    } catch (error) {
      this.logger.warn(
        `[DEP-M2-01] Fallback a niveles mock por error de BD: ${(error as Error).message}`,
      );
      return this.respaldoMock.listarNivelesTecnicosActivos();
    }
  }

  /** DEP-M2-02: Catálogo real de categorías deportivas desde M2 (`categoria`). */
  async listarCategorias(): Promise<CategoriaClubM2[]> {
    if (!this.baseDatos) {
      return this.respaldoMock.listarCategorias();
    }

    try {
      const filas = await this.baseDatos.consultar<FilaCategoriaDb>(
        `SELECT id,
                nombre,
                edad_minima AS "edadMin",
                edad_maxima AS "edadMax"
         FROM categoria
         WHERE activo = true
         ORDER BY edad_minima, nombre`,
      );

      if (filas.length === 0) {
        return this.respaldoMock.listarCategorias();
      }

      return filas.map((fila) => ({
        categoriaId: String(fila.id),
        nombre: fila.nombre,
        edadMin: fila.edadMin,
        edadMax: fila.edadMax ?? 99,
      }));
    } catch (error) {
      this.logger.warn(
        `[DEP-M2-02] Fallback a categorías mock por error de BD: ${(error as Error).message}`,
      );
      return this.respaldoMock.listarCategorias();
    }
  }

  /** DEP-M2-03: Perfil deportivo vigente de un patinador (`patinador` + nivel/categoría actual). */
  async obtenerPerfilDeportivo(
    estudianteId: string,
  ): Promise<PerfilDeportivoEstudianteM2> {
    if (!this.baseDatos || !esIdNumerico(estudianteId)) {
      return this.respaldoMock.obtenerPerfilDeportivo(estudianteId);
    }

    try {
      const [fila] = await this.baseDatos.consultar<FilaPerfilDeportivoDb>(
        `SELECT p.id AS "patinadorId",
                p.nombres || ' ' || p.apellidos AS "nombreCompleto",
                pn.nivel_id AS "nivelId",
                pc.categoria_id AS "categoriaId",
                p.activo
         FROM patinador p
         LEFT JOIN patinador_nivel pn
           ON pn.patinador_id = p.id AND pn.hasta IS NULL
         LEFT JOIN patinador_categoria pc
           ON pc.patinador_id = p.id AND pc.hasta IS NULL
         WHERE p.id = $1`,
        [Number(estudianteId)],
      );

      if (!fila) {
        return this.respaldoMock.obtenerPerfilDeportivo(estudianteId);
      }

      return {
        estudianteId: String(fila.patinadorId),
        nombreCompleto: fila.nombreCompleto,
        nivelId: fila.nivelId !== null ? String(fila.nivelId) : 'SIN-NIVEL',
        categoriaId:
          fila.categoriaId !== null ? String(fila.categoriaId) : 'SIN-CATEGORIA',
        estadoDeportivo: fila.activo ? 'ACTIVO' : 'INACTIVO',
      };
    } catch (error) {
      this.logger.warn(
        `[DEP-M2-03] Fallback a perfil deportivo mock para ${estudianteId}: ${(error as Error).message}`,
      );
      return this.respaldoMock.obtenerPerfilDeportivo(estudianteId);
    }
  }

  async listarPerfilesDeportivos(): Promise<PerfilDeportivoEstudianteM2[]> {
    if (!this.baseDatos) {
      return this.respaldoMock.listarPerfilesDeportivos();
    }

    try {
      const filas = await this.baseDatos.consultar<FilaPerfilDeportivoDb>(
        `SELECT p.id AS "patinadorId",
                p.nombres || ' ' || p.apellidos AS "nombreCompleto",
                pn.nivel_id AS "nivelId",
                pc.categoria_id AS "categoriaId",
                p.activo
         FROM patinador p
         LEFT JOIN patinador_nivel pn
           ON pn.patinador_id = p.id AND pn.hasta IS NULL
         LEFT JOIN patinador_categoria pc
           ON pc.patinador_id = p.id AND pc.hasta IS NULL
         WHERE p.activo = true
         ORDER BY p.apellidos, p.nombres, p.id`,
      );

      if (filas.length === 0) {
        return this.respaldoMock.listarPerfilesDeportivos();
      }

      return filas.map((fila) => ({
        estudianteId: String(fila.patinadorId),
        nombreCompleto: fila.nombreCompleto,
        nivelId: fila.nivelId !== null ? String(fila.nivelId) : 'SIN-NIVEL',
        categoriaId:
          fila.categoriaId !== null ? String(fila.categoriaId) : 'SIN-CATEGORIA',
        estadoDeportivo: fila.activo ? 'ACTIVO' : 'INACTIVO',
      }));
    } catch (error) {
      this.logger.warn(
        `[DEP-M2-03] Fallback a perfiles mock por error de BD: ${(error as Error).message}`,
      );
      return this.respaldoMock.listarPerfilesDeportivos();
    }
  }
}
