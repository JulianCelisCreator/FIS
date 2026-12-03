import { Injectable, Logger, Optional } from '@nestjs/common';
import {
  COOKIE_SESION,
  hashTokenSesion,
  leerCookie,
} from '../../common/auth/token-sesion.js';
import { CorreoService } from '../../common/correo/correo.service.js';
import { BaseDatosService } from '../../common/database/base-datos.service.js';
import {
  type IPuertoM1Usuarios,
  type PolizaDeportivaM1,
  type ProfesorActivoM1,
  type RegistroNotificacionM1,
  type RolExternoM1,
  type SesionUsuarioM1,
  type SolicitudNotificacionM1,
  type ValidacionMenorEdadM1,
} from '../interfaces/external-dependencies.interfaces.js';
import { M1UsuariosMockAdapter } from './m1-usuarios.mock.adapter.js';

interface FilaSesionDb {
  usuarioId: number;
  nombreCompleto: string;
  estado: string;
  roles: string[];
  patinadorPropioId: number | null;
  patinadorAcudidoId: number | null;
}

interface FilaProfesorDb {
  id: number;
  nombreCompleto: string;
  estado: string;
}

interface FilaMenorDb {
  patinadorId: number;
  nombreEstudiante: string;
  edad: number;
  esMenor: boolean;
  tieneAutorizacion: boolean;
  acudienteId: number | null;
  nombreAcudiente: string | null;
}

interface FilaPolizaDb {
  patinadorId: number;
  tienePolizaVigente: boolean;
  numeroPoliza: string | null;
  vigenteHasta: string | null;
}

interface FilaNotificacionDb {
  id: number;
  usuarioId: number;
  titulo: string;
  mensaje: string;
  creadaEn: Date | string;
}

function esIdNumerico(valor: string): boolean {
  return /^\d+$/.test(valor.trim());
}

function mapearRolM1(roles: string[]): RolExternoM1 {
  if (roles.includes('ADMINISTRADOR')) return 'ADMIN';
  if (roles.includes('PROFESOR')) return 'PROFESOR';
  if (roles.includes('ACUDIENTE')) return 'ACUDIENTE';
  return 'ESTUDIANTE';
}

function aIsoUtc(fecha: string | Date | null | undefined): string {
  if (!fecha) return new Date(0).toISOString().replace(/\.\d{3}Z$/, 'Z');
  if (fecha instanceof Date) {
    return fecha.toISOString().replace(/\.\d{3}Z$/, 'Z');
  }
  if (/^\d{4}-\d{2}-\d{2}$/.test(fecha)) {
    return `${fecha}T23:59:59Z`;
  }
  const parsed = new Date(fecha);
  return Number.isNaN(parsed.getTime())
    ? new Date(0).toISOString().replace(/\.\d{3}Z$/, 'Z')
    : parsed.toISOString().replace(/\.\d{3}Z$/, 'Z');
}

/**
 * Adaptador real de integración con Módulo 1 (Usuarios y Acceso) sobre PostgreSQL
 * y CorreoService.
 *
 * Cubre DEP-M1-01, DEP-M1-02, DEP-M1-03, DEP-M1-04 y DEP-M1-05 consultando las
 * tablas y vistas reales de M1 (`sesion`, `usuario`, `usuario_rol`, `rol`,
 * `v_perfil_patinador`, `acudiente_patinador`, `autorizacion_acudiente`, `poliza`
 * y `notificacion`), con respaldo controlado hacia `M1UsuariosMockAdapter` si la
 * base de datos no está disponible o si se consultan IDs/tokens semilla en modo demo.
 */
@Injectable()
export class M1UsuariosDbAdapter implements IPuertoM1Usuarios {
  private readonly logger = new Logger(M1UsuariosDbAdapter.name);

  constructor(
    @Optional() private readonly baseDatos: BaseDatosService | undefined,
    @Optional() private readonly correo: CorreoService | undefined,
    private readonly respaldoMock: M1UsuariosMockAdapter,
  ) {}

  private extraerTokenReal(
    authorizationHeader?: string,
    cookieHeader?: string,
  ): string | null {
    const tokenCookie = leerCookie(cookieHeader, COOKIE_SESION);
    if (tokenCookie) return tokenCookie;

    if (!authorizationHeader) return null;
    const tokenBearer = authorizationHeader.replace(/^Bearer\s+/i, '').trim();
    if (!tokenBearer || tokenBearer.startsWith('mock-jwt-')) return null;
    return tokenBearer;
  }

  /** DEP-M1-01: Valida sesión activa y rol contra tablas reales de M1 (`sesion` + `usuario`). */
  async validarSesion(
    authorizationHeader?: string,
    cookieHeader?: string,
  ): Promise<SesionUsuarioM1> {
    const tokenReal = this.extraerTokenReal(authorizationHeader, cookieHeader);
    if (!this.baseDatos || !tokenReal) {
      return this.respaldoMock.validarSesion(authorizationHeader);
    }

    try {
      const [fila] = await this.baseDatos.consultar<FilaSesionDb>(
        `SELECT u.id AS "usuarioId",
                u.nombres || ' ' || u.apellidos AS "nombreCompleto",
                u.estado,
                COALESCE(array_agg(DISTINCT r.codigo) FILTER (WHERE r.id IS NOT NULL), '{}') AS roles,
                (SELECT p.id FROM patinador p WHERE p.usuario_id = u.id AND p.activo LIMIT 1) AS "patinadorPropioId",
                (SELECT ap.patinador_id FROM acudiente_patinador ap
                 WHERE ap.acudiente_id = u.id AND ap.desvinculado_en IS NULL
                 ORDER BY ap.es_principal DESC, ap.id ASC LIMIT 1) AS "patinadorAcudidoId"
         FROM sesion s
         JOIN usuario u           ON u.id = s.usuario_id
         LEFT JOIN usuario_rol ur ON ur.usuario_id = u.id
         LEFT JOIN rol r          ON r.id = ur.rol_id
         WHERE s.refresh_token_hash = $1
           AND s.cerrada_en IS NULL
           AND s.expira_en > now()
         GROUP BY u.id`,
        [hashTokenSesion(tokenReal)],
      );

      if (!fila) {
        return this.respaldoMock.validarSesion(authorizationHeader);
      }

      const rol = mapearRolM1(fila.roles);
      const estudianteVinculado =
        rol === 'ACUDIENTE'
          ? fila.patinadorAcudidoId
          : rol === 'ESTUDIANTE'
            ? fila.patinadorPropioId
            : null;

      return {
        userId: String(fila.usuarioId),
        rol,
        activo: fila.estado === 'ACTIVA',
        nombreCompleto: fila.nombreCompleto,
        ...(estudianteVinculado !== null
          ? { estudianteVinculadoId: String(estudianteVinculado) }
          : {}),
      };
    } catch (error) {
      this.logger.warn(
        `[DEP-M1-01] Fallback a mock por error de BD: ${(error as Error).message}`,
      );
      return this.respaldoMock.validarSesion(authorizationHeader);
    }
  }

  async listarSesionesDisponibles(): Promise<SesionUsuarioM1[]> {
    if (!this.baseDatos) {
      return this.respaldoMock.listarSesionesDisponibles();
    }

    try {
      const filas = await this.baseDatos.consultar<FilaSesionDb>(
        `SELECT u.id AS "usuarioId",
                u.nombres || ' ' || u.apellidos AS "nombreCompleto",
                u.estado,
                COALESCE(array_agg(DISTINCT r.codigo) FILTER (WHERE r.id IS NOT NULL), '{}') AS roles,
                (SELECT p.id FROM patinador p WHERE p.usuario_id = u.id AND p.activo LIMIT 1) AS "patinadorPropioId",
                (SELECT ap.patinador_id FROM acudiente_patinador ap
                 WHERE ap.acudiente_id = u.id AND ap.desvinculado_en IS NULL
                 ORDER BY ap.es_principal DESC, ap.id ASC LIMIT 1) AS "patinadorAcudidoId"
         FROM usuario u
         JOIN usuario_rol ur ON ur.usuario_id = u.id
         JOIN rol r          ON r.id = ur.rol_id
         WHERE u.estado = 'ACTIVA'
           AND r.codigo IN ('ADMINISTRADOR', 'PROFESOR', 'PATINADOR', 'ACUDIENTE')
         GROUP BY u.id
         ORDER BY u.id
         LIMIT 20`,
      );

      if (filas.length === 0) {
        return this.respaldoMock.listarSesionesDisponibles();
      }

      return filas.map((fila) => {
        const rol = mapearRolM1(fila.roles);
        const estudianteVinculado =
          rol === 'ACUDIENTE'
            ? fila.patinadorAcudidoId
            : rol === 'ESTUDIANTE'
              ? fila.patinadorPropioId
              : null;

        return {
          userId: String(fila.usuarioId),
          rol,
          activo: fila.estado === 'ACTIVA',
          nombreCompleto: fila.nombreCompleto,
          ...(estudianteVinculado !== null
            ? { estudianteVinculadoId: String(estudianteVinculado) }
            : {}),
        };
      });
    } catch (error) {
      this.logger.warn(
        `[DEP-M1-01] Fallback a sesiones mock por error de BD: ${(error as Error).message}`,
      );
      return this.respaldoMock.listarSesionesDisponibles();
    }
  }

  /** DEP-M1-02: Lista profesores activos reales desde `usuario` + `usuario_rol` + `rol`. */
  async listarProfesoresActivos(): Promise<ProfesorActivoM1[]> {
    if (!this.baseDatos) {
      return this.respaldoMock.listarProfesoresActivos();
    }

    try {
      const filas = await this.baseDatos.consultar<FilaProfesorDb>(
        `SELECT u.id,
                u.nombres || ' ' || u.apellidos AS "nombreCompleto",
                u.estado
         FROM usuario u
         JOIN usuario_rol ur ON ur.usuario_id = u.id
         JOIN rol r          ON r.id = ur.rol_id
         WHERE r.codigo = 'PROFESOR'
           AND u.estado = 'ACTIVA'
         ORDER BY u.apellidos, u.nombres, u.id`,
      );

      if (filas.length === 0) {
        return this.respaldoMock.listarProfesoresActivos();
      }

      return filas.map((fila) => ({
        profesorId: String(fila.id),
        nombreCompleto: fila.nombreCompleto,
        estado: fila.estado === 'ACTIVA' ? 'ACTIVO' : 'INACTIVO',
        especialidad: 'Entrenamiento deportivo',
      }));
    } catch (error) {
      this.logger.warn(
        `[DEP-M1-02] Fallback a profesores mock por error de BD: ${(error as Error).message}`,
      );
      return this.respaldoMock.listarProfesoresActivos();
    }
  }

  /** DEP-M1-03: Validación real de menor de edad y acudiente autorizado en M1 (`v_perfil_patinador`). */
  async validarMenorYAcudiente(
    estudianteId: string,
  ): Promise<ValidacionMenorEdadM1> {
    if (!this.baseDatos || !esIdNumerico(estudianteId)) {
      return this.respaldoMock.validarMenorYAcudiente(estudianteId);
    }

    try {
      const [fila] = await this.baseDatos.consultar<FilaMenorDb>(
        `SELECT p.id AS "patinadorId",
                p.nombres || ' ' || p.apellidos AS "nombreEstudiante",
                vp.edad,
                vp.es_menor AS "esMenor",
                vp.tiene_autorizacion AS "tieneAutorizacion",
                ac.acudiente_id AS "acudienteId",
                ac.nombre_acudiente AS "nombreAcudiente"
         FROM patinador p
         JOIN v_perfil_patinador vp ON vp.patinador_id = p.id
         LEFT JOIN LATERAL (
           SELECT ap.acudiente_id,
                  u.nombres || ' ' || u.apellidos AS nombre_acudiente
           FROM acudiente_patinador ap
           JOIN usuario u ON u.id = ap.acudiente_id
           WHERE ap.patinador_id = p.id
             AND ap.desvinculado_en IS NULL
           ORDER BY ap.es_principal DESC, ap.id ASC
           LIMIT 1
         ) ac ON true
         WHERE p.id = $1`,
        [Number(estudianteId)],
      );

      if (!fila) {
        return this.respaldoMock.validarMenorYAcudiente(estudianteId);
      }

      return {
        estudianteId: String(fila.patinadorId),
        nombreEstudiante: fila.nombreEstudiante,
        edad: fila.edad,
        esMenorEdad: fila.esMenor,
        acudienteId:
          fila.acudienteId !== null ? String(fila.acudienteId) : null,
        nombreAcudiente: fila.nombreAcudiente,
        tieneAutorizacion: fila.tieneAutorizacion,
      };
    } catch (error) {
      this.logger.warn(
        `[DEP-M1-03] Fallback a mock para estudiante ${estudianteId}: ${(error as Error).message}`,
      );
      return this.respaldoMock.validarMenorYAcudiente(estudianteId);
    }
  }

  async listarValidacionesMenores(): Promise<ValidacionMenorEdadM1[]> {
    if (!this.baseDatos) {
      return this.respaldoMock.listarValidacionesMenores();
    }

    try {
      const filas = await this.baseDatos.consultar<FilaMenorDb>(
        `SELECT p.id AS "patinadorId",
                p.nombres || ' ' || p.apellidos AS "nombreEstudiante",
                vp.edad,
                vp.es_menor AS "esMenor",
                vp.tiene_autorizacion AS "tieneAutorizacion",
                ac.acudiente_id AS "acudienteId",
                ac.nombre_acudiente AS "nombreAcudiente"
         FROM patinador p
         JOIN v_perfil_patinador vp ON vp.patinador_id = p.id
         LEFT JOIN LATERAL (
           SELECT ap.acudiente_id,
                  u.nombres || ' ' || u.apellidos AS nombre_acudiente
           FROM acudiente_patinador ap
           JOIN usuario u ON u.id = ap.acudiente_id
           WHERE ap.patinador_id = p.id
             AND ap.desvinculado_en IS NULL
           ORDER BY ap.es_principal DESC, ap.id ASC
           LIMIT 1
         ) ac ON true
         WHERE p.activo = true
         ORDER BY p.id`,
      );

      if (filas.length === 0) {
        return this.respaldoMock.listarValidacionesMenores();
      }

      return filas.map((fila) => ({
        estudianteId: String(fila.patinadorId),
        nombreEstudiante: fila.nombreEstudiante,
        edad: fila.edad,
        esMenorEdad: fila.esMenor,
        acudienteId:
          fila.acudienteId !== null ? String(fila.acudienteId) : null,
        nombreAcudiente: fila.nombreAcudiente,
        tieneAutorizacion: fila.tieneAutorizacion,
      }));
    } catch (error) {
      this.logger.warn(
        `[DEP-M1-03] Fallback a lista mock por error de BD: ${(error as Error).message}`,
      );
      return this.respaldoMock.listarValidacionesMenores();
    }
  }

  /** DEP-M1-04: Valida vigencia real de póliza médico-deportiva desde `poliza` + `v_perfil_patinador`. */
  async validarPolizaVigente(estudianteId: string): Promise<PolizaDeportivaM1> {
    if (!this.baseDatos || !esIdNumerico(estudianteId)) {
      return this.respaldoMock.validarPolizaVigente(estudianteId);
    }

    try {
      const [fila] = await this.baseDatos.consultar<FilaPolizaDb>(
        `SELECT vp.patinador_id AS "patinadorId",
                vp.tiene_poliza_vigente AS "tienePolizaVigente",
                po.numero_poliza AS "numeroPoliza",
                po.vigente_hasta AS "vigenteHasta"
         FROM v_perfil_patinador vp
         LEFT JOIN LATERAL (
           SELECT numero_poliza, vigente_hasta
           FROM poliza
           WHERE patinador_id = vp.patinador_id
             AND estado_revision <> 'RECHAZADA'
           ORDER BY vigente_hasta DESC
           LIMIT 1
         ) po ON true
         WHERE vp.patinador_id = $1`,
        [Number(estudianteId)],
      );

      if (!fila) {
        return this.respaldoMock.validarPolizaVigente(estudianteId);
      }

      return {
        estudianteId: String(fila.patinadorId),
        polizaVigente: fila.tienePolizaVigente,
        fechaVencimiento: aIsoUtc(fila.vigenteHasta),
        ...(fila.numeroPoliza ? { numeroPoliza: fila.numeroPoliza } : {}),
      };
    } catch (error) {
      this.logger.warn(
        `[DEP-M1-04] Fallback a póliza mock para ${estudianteId}: ${(error as Error).message}`,
      );
      return this.respaldoMock.validarPolizaVigente(estudianteId);
    }
  }

  /**
   * DEP-M1-05: Registra la notificación en la tabla real `notificacion` (módulo M3)
   * y despacha correo mediante `CorreoService` a destinatarios con cuenta real.
   */
  async enviarNotificacion(
    payload: SolicitudNotificacionM1,
  ): Promise<RegistroNotificacionM1> {
    const registroLocal = this.respaldoMock.enviarNotificacion(payload);
    if (!this.baseDatos) {
      return registroLocal;
    }

    const usuariosNumericos = payload.destinatariosIds
      .filter((id) => esIdNumerico(id))
      .map((id) => Number(id));

    if (usuariosNumericos.length === 0) {
      return registroLocal;
    }

    try {
      const usuariosDestino = await this.baseDatos.consultar<{
        id: number;
        correo: string;
      }>(
        `SELECT id, correo FROM usuario WHERE id = ANY($1::bigint[]) AND estado = 'ACTIVA'`,
        [usuariosNumericos],
      );

      let ultimoIdInsertado: number | null = null;
      for (const usuario of usuariosDestino) {
        const [insertada] = await this.baseDatos.consultar<{ id: number }>(
          `INSERT INTO notificacion (usuario_id, modulo, titulo, mensaje, entidad)
           VALUES ($1, 'M3', $2, $3, 'horario')
           RETURNING id`,
          [usuario.id, payload.asunto, payload.mensaje],
        );
        ultimoIdInsertado = insertada?.id ?? ultimoIdInsertado;

        if (this.correo && usuario.correo) {
          await this.correo
            .enviar({
              para: usuario.correo,
              asunto: payload.asunto,
              texto: payload.mensaje,
              html: `<p>${payload.mensaje}</p>`,
            })
            .catch((err: unknown) => {
              this.logger.warn(
                `[DEP-M1-05] No se pudo enviar correo a ${usuario.correo}: ${(err as Error).message}`,
              );
            });
        }
      }

      if (ultimoIdInsertado !== null) {
        return {
          ...registroLocal,
          notificacionId: `NOTIF-DB-${ultimoIdInsertado}`,
        };
      }

      return registroLocal;
    } catch (error) {
      this.logger.warn(
        `[DEP-M1-05] Persistencia en tabla notificacion omitida por error de BD: ${(error as Error).message}`,
      );
      return registroLocal;
    }
  }

  async listarNotificacionesEnviadas(): Promise<RegistroNotificacionM1[]> {
    const locales = this.respaldoMock.listarNotificacionesEnviadas();
    if (!this.baseDatos) {
      return locales;
    }

    try {
      const filas = await this.baseDatos.consultar<FilaNotificacionDb>(
        `SELECT id,
                usuario_id AS "usuarioId",
                titulo,
                mensaje,
                creada_en AS "creadaEn"
         FROM notificacion
         WHERE modulo = 'M3'
         ORDER BY creada_en DESC, id DESC
         LIMIT 50`,
      );

      if (filas.length === 0) {
        return locales;
      }

      const persistidas: RegistroNotificacionM1[] = filas.map((fila) => ({
        notificacionId: `NOTIF-DB-${fila.id}`,
        destinatariosIds: [String(fila.usuarioId)],
        asunto: fila.titulo,
        mensaje: fila.mensaje,
        canal: 'EMAIL_PUSH',
        fechaEnvio: aIsoUtc(fila.creadaEn),
        estadoEnvio: 'ENVIADO',
      }));

      return [...persistidas, ...locales];
    } catch (error) {
      this.logger.warn(
        `[DEP-M1-05] Fallback a notificaciones locales por error de BD: ${(error as Error).message}`,
      );
      return locales;
    }
  }
}
