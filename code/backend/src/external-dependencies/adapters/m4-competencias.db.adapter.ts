import { Injectable, Logger, Optional } from '@nestjs/common';
import { BaseDatosService } from '../../common/database/base-datos.service.js';
import {
  type CompetenciaEventoM4,
  type IPuertoM4Competencias,
} from '../interfaces/external-dependencies.interfaces.js';
import { M4CompetenciasMockAdapter } from './m4-competencias.mock.adapter.js';

interface FilaCompetenciaM4Db {
  id: number;
  nombre: string;
  fechaHora: Date | string;
  lugar: string;
  tipo: 'INTERNA' | 'FEDERADA' | 'FESTIVAL';
  categorias: string[];
}

const DURACION_ESTANDAR_COMPETENCIA_MS = 4 * 60 * 60 * 1000;

function aIsoUtcSinMs(fecha: Date): string {
  return fecha.toISOString().replace(/\.\d{3}Z$/, 'Z');
}

/**
 * Adaptador real de integración con Módulo 4 (Competencias y Resultados) sobre PostgreSQL.
 *
 * Cubre DEP-M4-01 consultando las competencias en estado `PUBLICADA` junto con las
 * categorías convocadas a través de `prueba` + `prueba_categoria` + `categoria`,
 * con respaldo controlado hacia `M4CompetenciasMockAdapter` si la base de datos
 * no está disponible o no tiene competencias publicadas aún.
 */
@Injectable()
export class M4CompetenciasDbAdapter implements IPuertoM4Competencias {
  private readonly logger = new Logger(M4CompetenciasDbAdapter.name);

  constructor(
    @Optional() private readonly baseDatos: BaseDatosService | undefined,
    private readonly respaldoMock: M4CompetenciasMockAdapter,
  ) {}

  /** DEP-M4-01: Lista competencias oficiales publicadas en M4 filtrables por rango de fechas ISO 8601. */
  async listarCompetenciasPublicadas(
    fechaInicio?: string,
    fechaFin?: string,
  ): Promise<CompetenciaEventoM4[]> {
    if (!this.baseDatos) {
      return this.respaldoMock.listarCompetenciasPublicadas(
        fechaInicio,
        fechaFin,
      );
    }

    try {
      const filas = await this.baseDatos.consultar<FilaCompetenciaM4Db>(
        `SELECT c.id,
                c.nombre,
                c.fecha_hora AS "fechaHora",
                c.lugar,
                c.tipo,
                COALESCE(
                  array_agg(DISTINCT ca.nombre ORDER BY ca.nombre)
                    FILTER (WHERE ca.id IS NOT NULL),
                  '{}'
                ) AS categorias
         FROM competencia c
         LEFT JOIN prueba p            ON p.competencia_id = c.id
         LEFT JOIN prueba_categoria pc ON pc.prueba_id = p.id
         LEFT JOIN categoria ca        ON ca.id = pc.categoria_id
         WHERE c.estado = 'PUBLICADA'
           AND ($1::timestamptz IS NULL OR c.fecha_hora >= $1::timestamptz)
           AND ($2::timestamptz IS NULL OR c.fecha_hora <= $2::timestamptz)
         GROUP BY c.id
         ORDER BY c.fecha_hora ASC, c.id ASC`,
        [fechaInicio ?? null, fechaFin ?? null],
      );

      if (filas.length === 0) {
        return this.respaldoMock.listarCompetenciasPublicadas(
          fechaInicio,
          fechaFin,
        );
      }

      return filas.map((fila) => {
        const inicio =
          fila.fechaHora instanceof Date
            ? fila.fechaHora
            : new Date(fila.fechaHora);
        const fin = new Date(
          inicio.getTime() + DURACION_ESTANDAR_COMPETENCIA_MS,
        );

        return {
          competenciaId: String(fila.id),
          titulo: fila.nombre,
          fechaInicio: aIsoUtcSinMs(inicio),
          fechaFin: aIsoUtcSinMs(fin),
          sedeId: fila.lugar,
          categorias:
            fila.categorias.length > 0
              ? fila.categorias
              : ['Todas las categorías'],
          tipoEvento: fila.tipo === 'FESTIVAL' ? 'INSTITUCIONAL' : 'COMPETENCIA',
        };
      });
    } catch (error) {
      this.logger.warn(
        `[DEP-M4-01] Fallback a competencias mock por error de BD: ${(error as Error).message}`,
      );
      return this.respaldoMock.listarCompetenciasPublicadas(
        fechaInicio,
        fechaFin,
      );
    }
  }
}
