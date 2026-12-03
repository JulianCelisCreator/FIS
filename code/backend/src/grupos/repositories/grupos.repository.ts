import { Injectable, Logger, Optional } from '@nestjs/common';
import { BaseDatosService } from '../../common/database/base-datos.service.js';
import type {
  DiaSemana,
  EventoCalendarioM3,
  Grupo,
  Horario,
  InscripcionEstudianteGrupoM3,
  ProfesorAsignadoGrupo,
  RolDocenteGrupo,
} from '../entities/grupo.entity.js';

const NUMERO_A_DIA: Record<number, DiaSemana> = {
  1: 'Lunes',
  2: 'Martes',
  3: 'Miercoles',
  4: 'Jueves',
  5: 'Viernes',
  6: 'Sabado',
  7: 'Domingo',
};

const DIA_A_NUMERO: Record<DiaSemana, number> = {
  Lunes: 1,
  Martes: 2,
  Miercoles: 3,
  Jueves: 4,
  Viernes: 5,
  Sabado: 6,
  Domingo: 7,
};

interface FilaGrupoDb {
  id: number;
  nombre: string;
  sedeId: number;
  sedeNombre: string;
  pista: string | null;
  aforoMaximoFisico: number | null;
  nivelId: number | null;
  nivelNombre: string | null;
  categoriaId: number | null;
  categoriaNombre: string | null;
  frecuenciaSemanal: number;
  cupoMaximo: number;
  inscritos: number;
  activo: boolean;
}

interface FilaProfesorGrupoDb {
  grupoId: number;
  profesorId: number;
  nombreCompleto: string;
  esTitular: boolean;
  asignadoEn: Date | string;
}

interface FilaHorarioDb {
  id: number;
  grupoId: number;
  diaSemana: number;
  horaInicio: string;
  horaFin: string;
  vigenteHasta: string | null;
}

interface FilaInscripcionDb {
  patinadorId: number;
  nombreEstudiante: string;
  grupoId: number;
  nombreGrupo: string;
  desde: string;
  hasta: string | null;
}

interface FilaEventoCalendarioDb {
  id: number;
  titulo: string;
  descripcion: string | null;
  inicio: Date | string;
  fin: Date | string;
  sedeId: number | null;
  sedeNombre: string | null;
  grupoId: number | null;
}

function esIdNumerico(valor: string | number | null | undefined): boolean {
  if (valor === null || valor === undefined) return false;
  return /^\d+$/.test(String(valor).trim());
}

function aIsoUtc(valor: Date | string): string {
  if (valor instanceof Date) {
    return valor.toISOString().replace(/\.\d{3}Z$/, 'Z');
  }
  if (/^\d{4}-\d{2}-\d{2}$/.test(valor)) {
    return `${valor}T00:00:00Z`;
  }
  const fecha = new Date(valor);
  return Number.isNaN(fecha.getTime())
    ? new Date().toISOString().replace(/\.\d{3}Z$/, 'Z')
    : fecha.toISOString().replace(/\.\d{3}Z$/, 'Z');
}

function mapearNivelLegacy(
  nombreNivel: string,
): 'Iniciacion' | 'Transicion' | 'Intermedio' | 'Avanzado' | 'Elite' {
  const limpio = nombreNivel
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();
  if (limpio.includes('transicion')) return 'Transicion';
  if (limpio.includes('intermedio')) return 'Intermedio';
  if (limpio.includes('avanzado')) return 'Avanzado';
  if (limpio.includes('elite')) return 'Elite';
  return 'Iniciacion';
}

/**
 * Repositorio PostgreSQL real del Módulo 3 (Grupos, Horarios y Programación).
 *
 * Persiste y lee directamente de las tablas de `db/schema.sql`:
 * - `sede`, `grupo`, `v_ocupacion_grupo`
 * - `grupo_profesor` (sin borrado físico: cierra `desasignado_en`)
 * - `horario` (sin borrado físico: cierra `vigente_hasta`)
 * - `patinador_grupo` (cambio de grupo atómico en transacción con `FOR UPDATE`)
 * - `evento_calendario`
 *
 * Si PostgreSQL no está disponible en el entorno (ej. pruebas unitarias aisladas
 * o demo sin Docker/Postgres), devuelve `null` / `false` de forma segura para que
 * `GruposService` conserve el respaldo en memoria sin fallar.
 */
@Injectable()
export class GruposRepository {
  private readonly logger = new Logger(GruposRepository.name);

  constructor(
    @Optional() private readonly baseDatos: BaseDatosService | undefined,
  ) {}

  get disponible(): boolean {
    return this.baseDatos !== undefined;
  }

  /** Carga todos los grupos, profesores asignados y horarios desde PostgreSQL. */
  async cargarGruposCompletos(): Promise<Grupo[] | null> {
    if (!this.baseDatos) return null;

    try {
      const filasGrupos = await this.consultarFilasGrupos();
      if (filasGrupos.length === 0) return [];

      const [filasProfesores, filasHorarios] = await Promise.all([
        this.baseDatos.consultar<FilaProfesorGrupoDb>(
          `SELECT gp.grupo_id AS "grupoId",
                  gp.profesor_id AS "profesorId",
                  u.nombres || ' ' || u.apellidos AS "nombreCompleto",
                  gp.es_titular AS "esTitular",
                  gp.asignado_en AS "asignadoEn"
           FROM grupo_profesor gp
           JOIN usuario u ON u.id = gp.profesor_id
           WHERE gp.desasignado_en IS NULL
           ORDER BY gp.es_titular DESC, gp.asignado_en ASC`,
        ),
        this.baseDatos.consultar<FilaHorarioDb>(
          `SELECT h.id,
                  h.grupo_id AS "grupoId",
                  h.dia_semana AS "diaSemana",
                  to_char(h.hora_inicio, 'HH24:MI') AS "horaInicio",
                  to_char(h.hora_fin, 'HH24:MI') AS "horaFin",
                  h.vigente_hasta AS "vigenteHasta"
           FROM horario h
           ORDER BY h.dia_semana, h.hora_inicio, h.id`,
        ),
      ]);

      return filasGrupos.map((fg) => {
        const sedeNombre = fg.sedeNombre;
        const pista = fg.pista?.trim() || `Pista principal · ${sedeNombre}`;
        const aforoFisico = fg.aforoMaximoFisico ?? 25;
        const nivelNombre = fg.nivelNombre ?? 'Iniciación';
        const categoriaNombre = fg.categoriaNombre ?? 'General';
        const ocupados = Number(fg.inscritos ?? 0);
        const aforoMax = fg.cupoMaximo;
        const alerta90 = ocupados * 100 >= aforoMax * 90;
        const bloqueado = ocupados >= aforoMax || !fg.activo;
        const estadoCupo =
          ocupados >= aforoMax
            ? 'lleno'
            : alerta90
              ? 'alerta-90'
              : 'con-cupo';

        const profesoresAsignados: ProfesorAsignadoGrupo[] = filasProfesores
          .filter((p) => p.grupoId === fg.id)
          .map((p) => ({
            profesorId: String(p.profesorId),
            nombreCompleto: p.nombreCompleto,
            rolDocente: p.esTitular ? 'TITULAR' : 'ASISTENTE',
            fechaAsignacion: aIsoUtc(p.asignadoEn),
          }));

        const horarios: Horario[] = filasHorarios
          .filter((h) => h.grupoId === fg.id)
          .map((h) => {
            const dia = NUMERO_A_DIA[h.diaSemana] ?? 'Lunes';
            return {
              id: String(h.id),
              horarioId: String(h.id),
              grupoId: String(fg.id),
              nombreGrupo: fg.nombre,
              nivelNombre,
              dia,
              diaSemana: dia,
              horaInicio: h.horaInicio,
              horaFin: h.horaFin,
              sedeId: String(fg.sedeId),
              sedeNombre,
              pista,
              estado: h.vigenteHasta ? 'CANCELADO' : 'ACTIVO',
              motivoCancelacion: null,
            };
          });

        const diasUnicos = Array.from(
          new Set(
            horarios
              .filter((h) => h.estado !== 'CANCELADO')
              .map((h) => h.dia),
          ),
        );
        const dias: DiaSemana[] =
          diasUnicos.length > 0 ? diasUnicos : ['Lunes', 'Miercoles'];

        return {
          grupoId: String(fg.id),
          id: String(fg.id),
          nombre: fg.nombre,
          nivelId: fg.nivelId !== null ? String(fg.nivelId) : 'SIN-NIVEL',
          nivelNombre,
          categoriaId:
            fg.categoriaId !== null ? String(fg.categoriaId) : 'SIN-CATEGORIA',
          categoriaNombre,
          categoria: mapearNivelLegacy(nivelNombre),
          sedeId: String(fg.sedeId),
          sedeNombre,
          pista,
          aforoMaximoFisicoSede: aforoFisico,
          dias,
          aforoMax,
          cupoMaximo: aforoMax,
          ocupados,
          inscritosActuales: ocupados,
          porcentajeOcupacion: Math.min(
            100,
            Math.round((ocupados * 100) / aforoMax),
          ),
          alerta90,
          estadoCupo,
          bloqueadoInscripcion: bloqueado,
          profesorId: profesoresAsignados[0]?.profesorId ?? null,
          profesorNombre: profesoresAsignados[0]?.nombreCompleto ?? null,
          profesoresAsignados,
          horarios,
          activo: fg.activo,
        };
      });
    } catch (error) {
      this.logger.warn(
        `[GruposRepository] Sin acceso a PostgreSQL al listar grupos: ${(error as Error).message}`,
      );
      return null;
    }
  }

  private async consultarFilasGrupos(): Promise<FilaGrupoDb[]> {
    if (!this.baseDatos) return [];
    try {
      return await this.baseDatos.consultar<FilaGrupoDb>(
        `SELECT g.id,
                g.nombre,
                g.sede_id AS "sedeId",
                s.nombre AS "sedeNombre",
                s.pista,
                s.aforo_maximo_fisico AS "aforoMaximoFisico",
                g.nivel_id AS "nivelId",
                n.nombre AS "nivelNombre",
                g.categoria_id AS "categoriaId",
                c.nombre AS "categoriaNombre",
                g.frecuencia_semanal AS "frecuenciaSemanal",
                g.cupo_maximo AS "cupoMaximo",
                COALESCE(vo.inscritos, 0)::int AS inscritos,
                g.activo
         FROM grupo g
         JOIN sede s ON s.id = g.sede_id
         LEFT JOIN nivel n ON n.id = g.nivel_id
         LEFT JOIN categoria c ON c.id = g.categoria_id
         LEFT JOIN v_ocupacion_grupo vo ON vo.grupo_id = g.id
         ORDER BY g.id`,
      );
    } catch (error) {
      if ((error as { code?: string }).code === '42703') {
        return this.baseDatos.consultar<FilaGrupoDb>(
          `SELECT g.id,
                  g.nombre,
                  g.sede_id AS "sedeId",
                  s.nombre AS "sedeNombre",
                  NULL::text AS pista,
                  NULL::int AS "aforoMaximoFisico",
                  g.nivel_id AS "nivelId",
                  n.nombre AS "nivelNombre",
                  g.categoria_id AS "categoriaId",
                  c.nombre AS "categoriaNombre",
                  g.frecuencia_semanal AS "frecuenciaSemanal",
                  g.cupo_maximo AS "cupoMaximo",
                  COALESCE(vo.inscritos, 0)::int AS inscritos,
                  g.activo
           FROM grupo g
           JOIN sede s ON s.id = g.sede_id
           LEFT JOIN nivel n ON n.id = g.nivel_id
           LEFT JOIN categoria c ON c.id = g.categoria_id
           LEFT JOIN v_ocupacion_grupo vo ON vo.grupo_id = g.id
           ORDER BY g.id`,
        );
      }
      throw error;
    }
  }

  /** Carga las inscripciones (`patinador_grupo`) desde PostgreSQL. */
  async cargarInscripciones(): Promise<InscripcionEstudianteGrupoM3[] | null> {
    if (!this.baseDatos) return null;
    try {
      const filas = await this.baseDatos.consultar<FilaInscripcionDb>(
        `SELECT pg.patinador_id AS "patinadorId",
                p.nombres || ' ' || p.apellidos AS "nombreEstudiante",
                pg.grupo_id AS "grupoId",
                g.nombre AS "nombreGrupo",
                pg.desde,
                pg.hasta
         FROM patinador_grupo pg
         JOIN patinador p ON p.id = pg.patinador_id
         JOIN grupo g     ON g.id = pg.grupo_id
         ORDER BY pg.creado_en DESC, pg.id DESC`,
      );
      return filas.map((fila) => ({
        estudianteId: String(fila.patinadorId),
        nombreEstudiante: fila.nombreEstudiante,
        grupoId: String(fila.grupoId),
        nombreGrupo: fila.nombreGrupo,
        fechaInscripcion: aIsoUtc(fila.desde),
        estado: fila.hasta ? 'RETIRADO_CAMBIO' : 'ACTIVO',
      }));
    } catch (error) {
      this.logger.warn(
        `[GruposRepository] Sin acceso a PostgreSQL al listar patinador_grupo: ${(error as Error).message}`,
      );
      return null;
    }
  }

  /** Carga eventos globales (`evento_calendario`) desde PostgreSQL. */
  async cargarEventosGlobales(): Promise<EventoCalendarioM3[] | null> {
    if (!this.baseDatos) return null;
    try {
      const filas = await this.baseDatos.consultar<FilaEventoCalendarioDb>(
        `SELECT ec.id,
                ec.titulo,
                ec.descripcion,
                ec.inicio,
                ec.fin,
                ec.sede_id AS "sedeId",
                s.nombre AS "sedeNombre",
                ec.grupo_id AS "grupoId"
         FROM evento_calendario ec
         LEFT JOIN sede s ON s.id = ec.sede_id
         ORDER BY ec.inicio ASC, ec.id ASC`,
      );
      return filas.map((fila) => ({
        eventoId: String(fila.id),
        tipo: 'EVENTO_INSTITUCIONAL',
        titulo: fila.titulo,
        inicio: aIsoUtc(fila.inicio),
        fin: aIsoUtc(fila.fin),
        ubicacion: fila.sedeNombre ?? 'Todas las sedes del club',
        sedeId: fila.sedeId !== null ? String(fila.sedeId) : 'TODAS',
        grupoId: fila.grupoId !== null ? String(fila.grupoId) : null,
        nombreGrupo: 'Todos los grupos del club',
        categorias: ['Todas las categorías'],
        descripcion: fila.descripcion ?? '',
        estado: 'PROGRAMADO',
        editablePorAdmin: true,
      }));
    } catch (error) {
      this.logger.warn(
        `[GruposRepository] Sin acceso a PostgreSQL al listar evento_calendario: ${(error as Error).message}`,
      );
      return null;
    }
  }

  /** Persiste un grupo nuevo en `grupo` si los IDs foráneos son numéricos de PostgreSQL. */
  async crearGrupo(datos: {
    nombre: string;
    sedeId: string;
    nivelId: string;
    categoriaId: string;
    frecuenciaSemanal: number;
    cupoMaximo: number;
  }): Promise<string | null> {
    if (!this.baseDatos || !esIdNumerico(datos.sedeId)) return null;
    try {
      const [fila] = await this.baseDatos.consultar<{ id: number }>(
        `INSERT INTO grupo (nombre, sede_id, nivel_id, categoria_id, frecuencia_semanal, cupo_maximo, activo)
         VALUES ($1, $2, $3, $4, $5, $6, true)
         RETURNING id`,
        [
          datos.nombre,
          Number(datos.sedeId),
          esIdNumerico(datos.nivelId) ? Number(datos.nivelId) : null,
          esIdNumerico(datos.categoriaId) ? Number(datos.categoriaId) : null,
          Math.min(7, Math.max(1, datos.frecuenciaSemanal)),
          datos.cupoMaximo,
        ],
      );
      return fila ? String(fila.id) : null;
    } catch (error) {
      this.logger.warn(
        `[GruposRepository] No se pudo persistir grupo en BD: ${(error as Error).message}`,
      );
      return null;
    }
  }

  async actualizarGrupo(
    grupoId: string,
    cambios: {
      nombre: string;
      sedeId: string;
      nivelId: string;
      categoriaId: string;
      frecuenciaSemanal: number;
      cupoMaximo: number;
    },
  ): Promise<boolean> {
    if (!this.baseDatos || !esIdNumerico(grupoId)) return false;
    try {
      await this.baseDatos.consultar(
        `UPDATE grupo
         SET nombre = $2,
             sede_id = COALESCE($3, sede_id),
             nivel_id = COALESCE($4, nivel_id),
             categoria_id = COALESCE($5, categoria_id),
             frecuencia_semanal = $6,
             cupo_maximo = $7
         WHERE id = $1`,
        [
          Number(grupoId),
          cambios.nombre,
          esIdNumerico(cambios.sedeId) ? Number(cambios.sedeId) : null,
          esIdNumerico(cambios.nivelId) ? Number(cambios.nivelId) : null,
          esIdNumerico(cambios.categoriaId)
            ? Number(cambios.categoriaId)
            : null,
          Math.min(7, Math.max(1, cambios.frecuenciaSemanal)),
          cambios.cupoMaximo,
        ],
      );
      return true;
    } catch (error) {
      this.logger.warn(
        `[GruposRepository] Error al actualizar grupo ${grupoId}: ${(error as Error).message}`,
      );
      return false;
    }
  }

  async cambiarEstadoGrupo(grupoId: string, activo: boolean): Promise<boolean> {
    if (!this.baseDatos || !esIdNumerico(grupoId)) return false;
    try {
      await this.baseDatos.consultar(
        `UPDATE grupo SET activo = $2 WHERE id = $1`,
        [Number(grupoId), activo],
      );
      return true;
    } catch (error) {
      this.logger.warn(
        `[GruposRepository] Error al cambiar estado de grupo ${grupoId}: ${(error as Error).message}`,
      );
      return false;
    }
  }

  async asignarProfesor(
    grupoId: string,
    profesorId: string,
    rolDocente: RolDocenteGrupo,
  ): Promise<boolean> {
    if (
      !this.baseDatos ||
      !esIdNumerico(grupoId) ||
      !esIdNumerico(profesorId)
    ) {
      return false;
    }
    try {
      await this.baseDatos.consultar(
        `INSERT INTO grupo_profesor (grupo_id, profesor_id, es_titular)
         VALUES ($1, $2, $3)
         ON CONFLICT (grupo_id, profesor_id) WHERE desasignado_en IS NULL
         DO UPDATE SET es_titular = EXCLUDED.es_titular`,
        [Number(grupoId), Number(profesorId), rolDocente === 'TITULAR'],
      );
      return true;
    } catch (error) {
      this.logger.warn(
        `[GruposRepository] Error al asignar profesor ${profesorId} a grupo ${grupoId}: ${(error as Error).message}`,
      );
      return false;
    }
  }

  async asignarProfesoresAtomico(
    grupoId: string,
    profesores: Pick<ProfesorAsignadoGrupo, 'profesorId' | 'rolDocente'>[],
  ): Promise<boolean> {
    if (
      !this.baseDatos ||
      !esIdNumerico(grupoId) ||
      profesores.some((profesor) => !esIdNumerico(profesor.profesorId))
    ) {
      return false;
    }

    try {
      await this.baseDatos.transaccion(async (tx) => {
        for (const profesor of profesores) {
          await tx.query(
            `INSERT INTO grupo_profesor (grupo_id, profesor_id, es_titular)
             VALUES ($1, $2, $3)
             ON CONFLICT (grupo_id, profesor_id) WHERE desasignado_en IS NULL
             DO UPDATE SET es_titular = EXCLUDED.es_titular`,
            [
              Number(grupoId),
              Number(profesor.profesorId),
              profesor.rolDocente === 'TITULAR',
            ],
          );
        }
      });
      return true;
    } catch (error) {
      this.logger.warn(
        `[GruposRepository] Error al asignar profesores al grupo ${grupoId}: ${(error as Error).message}`,
      );
      return false;
    }
  }

  async desasignarProfesor(
    grupoId: string,
    profesorId: string,
  ): Promise<boolean> {
    if (
      !this.baseDatos ||
      !esIdNumerico(grupoId) ||
      !esIdNumerico(profesorId)
    ) {
      return false;
    }
    try {
      await this.baseDatos.consultar(
        `UPDATE grupo_profesor
         SET desasignado_en = now()
         WHERE grupo_id = $1 AND profesor_id = $2 AND desasignado_en IS NULL`,
        [Number(grupoId), Number(profesorId)],
      );
      return true;
    } catch (error) {
      this.logger.warn(
        `[GruposRepository] Error al desasignar profesor ${profesorId}: ${(error as Error).message}`,
      );
      return false;
    }
  }

  async crearHorario(datos: {
    grupoId: string;
    dia: DiaSemana;
    horaInicio: string;
    horaFin: string;
  }): Promise<string | null> {
    if (!this.baseDatos || !esIdNumerico(datos.grupoId)) return null;
    try {
      const [fila] = await this.baseDatos.consultar<{ id: number }>(
        `INSERT INTO horario (grupo_id, dia_semana, hora_inicio, hora_fin)
         VALUES ($1, $2, $3::time, $4::time)
         RETURNING id`,
        [
          Number(datos.grupoId),
          DIA_A_NUMERO[datos.dia] ?? 1,
          datos.horaInicio,
          datos.horaFin,
        ],
      );
      return fila ? String(fila.id) : null;
    } catch (error) {
      this.logger.warn(
        `[GruposRepository] Error al persistir horario: ${(error as Error).message}`,
      );
      return null;
    }
  }

  async actualizarHorario(
    horarioId: string,
    datos: {
      grupoId: string;
      dia: DiaSemana;
      horaInicio: string;
      horaFin: string;
    },
  ): Promise<boolean> {
    if (
      !this.baseDatos ||
      !esIdNumerico(horarioId) ||
      !esIdNumerico(datos.grupoId)
    ) {
      return false;
    }
    try {
      await this.baseDatos.consultar(
        `UPDATE horario
         SET grupo_id = $2,
             dia_semana = $3,
             hora_inicio = $4::time,
             hora_fin = $5::time
         WHERE id = $1`,
        [
          Number(horarioId),
          Number(datos.grupoId),
          DIA_A_NUMERO[datos.dia] ?? 1,
          datos.horaInicio,
          datos.horaFin,
        ],
      );
      return true;
    } catch (error) {
      this.logger.warn(
        `[GruposRepository] Error al actualizar horario ${horarioId}: ${(error as Error).message}`,
      );
      return false;
    }
  }

  async cancelarHorario(horarioId: string): Promise<boolean> {
    if (!this.baseDatos || !esIdNumerico(horarioId)) return false;
    try {
      await this.baseDatos.consultar(
        `UPDATE horario SET vigente_hasta = current_date WHERE id = $1`,
        [Number(horarioId)],
      );
      return true;
    } catch (error) {
      this.logger.warn(
        `[GruposRepository] Error al cancelar horario ${horarioId}: ${(error as Error).message}`,
      );
      return false;
    }
  }

  /**
   * Cambio / matrícula atómica en `patinador_grupo` dentro de transacción PostgreSQL:
   * bloquea el grupo destino (`FOR UPDATE`), cierra matrícula anterior (`hasta = current_date`)
   * y registra la nueva matrícula activa.
   */
  async cambiarGrupoPatinadorAtomico(datos: {
    patinadorId: string;
    grupoDestinoId: string;
    solicitadoPor?: string;
    motivo?: string;
  }): Promise<boolean> {
    if (
      !this.baseDatos ||
      !esIdNumerico(datos.patinadorId) ||
      !esIdNumerico(datos.grupoDestinoId)
    ) {
      return false;
    }
    try {
      await this.baseDatos.transaccion(async (tx) => {
        await tx.query(`SELECT id FROM grupo WHERE id = $1 FOR UPDATE`, [
          Number(datos.grupoDestinoId),
        ]);
        await tx.query(
          `UPDATE patinador_grupo
           SET hasta = current_date,
               motivo_cambio = COALESCE($2, motivo_cambio)
           WHERE patinador_id = $1 AND hasta IS NULL`,
          [Number(datos.patinadorId), datos.motivo ?? 'Cambio de grupo M3'],
        );
        await tx.query(
          `INSERT INTO patinador_grupo (patinador_id, grupo_id, motivo_cambio, solicitado_por)
           VALUES ($1, $2, $3, $4)`,
          [
            Number(datos.patinadorId),
            Number(datos.grupoDestinoId),
            datos.motivo ?? null,
            esIdNumerico(datos.solicitadoPor)
              ? Number(datos.solicitadoPor)
              : null,
          ],
        );
      });
      return true;
    } catch (error) {
      this.logger.warn(
        `[GruposRepository] Error en transacción patinador_grupo: ${(error as Error).message}`,
      );
      return false;
    }
  }

  async crearEventoGlobal(datos: {
    titulo: string;
    descripcion: string;
    inicio: string;
    fin: string;
    sedeId?: string;
  }): Promise<string | null> {
    if (!this.baseDatos) return null;
    try {
      const [fila] = await this.baseDatos.consultar<{ id: number }>(
        `INSERT INTO evento_calendario (titulo, descripcion, tipo, inicio, fin, sede_id)
         VALUES ($1, $2, 'ENTRENAMIENTO_ESPECIAL', $3::timestamptz, $4::timestamptz, $5)
         RETURNING id`,
        [
          datos.titulo,
          datos.descripcion,
          datos.inicio,
          datos.fin,
          esIdNumerico(datos.sedeId) ? Number(datos.sedeId) : null,
        ],
      );
      return fila ? String(fila.id) : null;
    } catch (error) {
      this.logger.warn(
        `[GruposRepository] Error al persistir evento_calendario: ${(error as Error).message}`,
      );
      return null;
    }
  }

  async actualizarEventoGlobal(
    eventoId: string,
    datos: {
      titulo: string;
      descripcion: string;
      inicio: string;
      fin: string;
    },
  ): Promise<boolean> {
    if (!this.baseDatos || !esIdNumerico(eventoId)) return false;
    try {
      await this.baseDatos.consultar(
        `UPDATE evento_calendario
         SET titulo = $2,
             descripcion = $3,
             inicio = $4::timestamptz,
             fin = $5::timestamptz
         WHERE id = $1`,
        [
          Number(eventoId),
          datos.titulo,
          datos.descripcion,
          datos.inicio,
          datos.fin,
        ],
      );
      return true;
    } catch (error) {
      this.logger.warn(
        `[GruposRepository] Error al actualizar evento_calendario ${eventoId}: ${(error as Error).message}`,
      );
      return false;
    }
  }
}
