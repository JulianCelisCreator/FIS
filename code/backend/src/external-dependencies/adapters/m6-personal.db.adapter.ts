import { Injectable, Logger, Optional } from '@nestjs/common';
import { BaseDatosService } from '../../common/database/base-datos.service.js';
import {
  type DisponibilidadPersonalM6,
  type FranjaDisponibilidadDocenteM6,
  type IPuertoM6Personal,
} from '../interfaces/external-dependencies.interfaces.js';
import { M6PersonalMockAdapter } from './m6-personal.mock.adapter.js';

interface FilaDisponibilidadM6Db {
  id: number;
  usuarioId: number | null;
  cargo: string;
  estado: 'ACTIVO' | 'INACTIVO';
  bloques: NonNullable<DisponibilidadPersonalM6['bloquesOcupadosExternos']>;
}

const DIAS_LABORALES_BASE: FranjaDisponibilidadDocenteM6['diaSemana'][] = [
  'Lunes',
  'Martes',
  'Miercoles',
  'Jueves',
  'Viernes',
  'Sabado',
];

function esIdNumerico(valor: string): boolean {
  return /^\d+$/.test(valor.trim());
}

function mapearFilaADisponibilidad(
  fila: FilaDisponibilidadM6Db,
): DisponibilidadPersonalM6 {
  return {
    personalId: String(fila.usuarioId ?? fila.id),
    cargo: fila.cargo,
    estadoContrato: fila.estado === 'ACTIVO' ? 'ACTIVO' : 'FINALIZADO',
    disponibilidad: DIAS_LABORALES_BASE.map((diaSemana) => ({
      diaSemana,
      horaInicio: '07:00',
      horaFin: '19:00',
    })),
    bloquesOcupadosExternos: Array.isArray(fila.bloques) ? fila.bloques : [],
  };
}

/**
 * Adaptador real de integración con Módulo 6 (Administración y Personal) sobre PostgreSQL.
 *
 * Cubre DEP-M6-01 consultando la ficha laboral real en `personal` (`cargo = 'PROFESOR'`)
 * junto con los bloques asignados vigentes en `grupo_profesor` (`desasignado_en IS NULL`)
 * y `horario` (`vigente_hasta IS NULL`), permitiendo buscar tanto por `personal.id` como
 * por `personal.usuario_id` (para correlacionar directamente con DEP-M1-02).
 */
@Injectable()
export class M6PersonalDbAdapter implements IPuertoM6Personal {
  private readonly logger = new Logger(M6PersonalDbAdapter.name);

  constructor(
    @Optional() private readonly baseDatos: BaseDatosService | undefined,
    private readonly respaldoMock: M6PersonalMockAdapter,
  ) {}

  /** DEP-M6-01: Obtiene estado contractual y disponibilidad de un profesor por `personal.id` o `usuario_id`. */
  async obtenerDisponibilidadDocente(
    personalId: string,
  ): Promise<DisponibilidadPersonalM6 | undefined> {
    if (!this.baseDatos || !esIdNumerico(personalId)) {
      return this.respaldoMock.obtenerDisponibilidadDocente(personalId);
    }

    try {
      const idNumerico = Number(personalId);
      const [fila] = await this.baseDatos.consultar<FilaDisponibilidadM6Db>(
        `SELECT p.id,
                p.usuario_id AS "usuarioId",
                p.cargo,
                p.estado,
                COALESCE((
                  SELECT json_agg(json_build_object(
                    'diaSemana', CASE h.dia_semana
                      WHEN 1 THEN 'Lunes'
                      WHEN 2 THEN 'Martes'
                      WHEN 3 THEN 'Miercoles'
                      WHEN 4 THEN 'Jueves'
                      WHEN 5 THEN 'Viernes'
                      WHEN 6 THEN 'Sabado'
                      ELSE 'Domingo'
                    END,
                    'horaInicio', to_char(h.hora_inicio, 'HH24:MI'),
                    'horaFin', to_char(h.hora_fin, 'HH24:MI'),
                    'motivo', g.nombre
                  ) ORDER BY h.dia_semana, h.hora_inicio)
                  FROM grupo_profesor gp
                  JOIN grupo g   ON g.id = gp.grupo_id AND g.activo = true
                  JOIN horario h ON h.grupo_id = g.id AND h.vigente_hasta IS NULL
                  WHERE gp.profesor_id = p.usuario_id
                    AND gp.desasignado_en IS NULL
                ), '[]'::json) AS bloques
         FROM personal p
         WHERE p.cargo = 'PROFESOR'
           AND (p.id = $1 OR p.usuario_id = $1)
         ORDER BY p.id
         LIMIT 1`,
        [idNumerico],
      );

      if (!fila) {
        return this.respaldoMock.obtenerDisponibilidadDocente(personalId);
      }

      return mapearFilaADisponibilidad(fila);
    } catch (error) {
      this.logger.warn(
        `[DEP-M6-01] Fallback a disponibilidad mock para ${personalId}: ${(error as Error).message}`,
      );
      return this.respaldoMock.obtenerDisponibilidadDocente(personalId);
    }
  }

  /** DEP-M6-01: Lista estado contractual y disponibilidad de todo el personal docente en M6. */
  async listarDisponibilidadesDocentes(): Promise<DisponibilidadPersonalM6[]> {
    if (!this.baseDatos) {
      return this.respaldoMock.listarDisponibilidadesDocentes();
    }

    try {
      const filas = await this.baseDatos.consultar<FilaDisponibilidadM6Db>(
        `SELECT p.id,
                p.usuario_id AS "usuarioId",
                p.cargo,
                p.estado,
                COALESCE((
                  SELECT json_agg(json_build_object(
                    'diaSemana', CASE h.dia_semana
                      WHEN 1 THEN 'Lunes'
                      WHEN 2 THEN 'Martes'
                      WHEN 3 THEN 'Miercoles'
                      WHEN 4 THEN 'Jueves'
                      WHEN 5 THEN 'Viernes'
                      WHEN 6 THEN 'Sabado'
                      ELSE 'Domingo'
                    END,
                    'horaInicio', to_char(h.hora_inicio, 'HH24:MI'),
                    'horaFin', to_char(h.hora_fin, 'HH24:MI'),
                    'motivo', g.nombre
                  ) ORDER BY h.dia_semana, h.hora_inicio)
                  FROM grupo_profesor gp
                  JOIN grupo g   ON g.id = gp.grupo_id AND g.activo = true
                  JOIN horario h ON h.grupo_id = g.id AND h.vigente_hasta IS NULL
                  WHERE gp.profesor_id = p.usuario_id
                    AND gp.desasignado_en IS NULL
                ), '[]'::json) AS bloques
         FROM personal p
         WHERE p.cargo = 'PROFESOR'
         ORDER BY p.id`,
      );

      if (filas.length === 0) {
        return this.respaldoMock.listarDisponibilidadesDocentes();
      }

      return filas.map(mapearFilaADisponibilidad);
    } catch (error) {
      this.logger.warn(
        `[DEP-M6-01] Fallback a disponibilidades mock por error de BD: ${(error as Error).message}`,
      );
      return this.respaldoMock.listarDisponibilidadesDocentes();
    }
  }
}
