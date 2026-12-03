import {
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  Injectable,
  Logger,
  Optional,
  UnauthorizedException,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { PERMISOS_KEY } from '../../common/auth/decoradores.js';
import {
  COOKIE_SESION,
  hashTokenSesion,
  leerCookie,
} from '../../common/auth/token-sesion.js';
import {
  Rol,
  type SolicitudAutenticada,
} from '../../common/auth/usuario-autenticado.js';
import { BaseDatosService } from '../../common/database/base-datos.service.js';

/**
 * Guard de autorización para Módulo 3 integrado con las sesiones y permisos de M1.
 *
 * - Si llega la cookie real httpOnly `velora_sesion` de M1, valida sesión activa
 *   en PostgreSQL (`sesion` + `usuario` + `rol_permiso`) y exige los permisos
 *   declarados con `@RequierePermiso(...)`.
 * - Si NO llega cookie, exige autenticación cuando hay persistencia configurada
 *   o `M3_ESTRICTA_AUTENTICACION=true`.
 * - El acceso anónimo de demo solo se permite sin persistencia o con la opción
 *   explícita `M3_ESTRICTA_AUTENTICACION=false`.
 */
@Injectable()
export class M3AutorizacionGuard implements CanActivate {
  private readonly logger = new Logger(M3AutorizacionGuard.name);

  constructor(
    private readonly reflector: Reflector,
    @Optional() private readonly baseDatos: BaseDatosService | undefined,
  ) {}

  async canActivate(contexto: ExecutionContext): Promise<boolean> {
    const requeridos = this.reflector.getAllAndOverride<string[] | undefined>(
      PERMISOS_KEY,
      [contexto.getHandler(), contexto.getClass()],
    );

    const solicitud = contexto
      .switchToHttp()
      .getRequest<SolicitudAutenticada>();
    const tokenCookie = leerCookie(solicitud.headers.cookie, COOKIE_SESION);
    const autenticacionEstricta =
      process.env.M3_ESTRICTA_AUTENTICACION === 'true' ||
      (this.baseDatos !== undefined &&
        process.env.M3_ESTRICTA_AUTENTICACION !== 'false');

    if (!tokenCookie) {
      if (autenticacionEstricta) {
        throw new UnauthorizedException(
          'Tu sesión no es válida o ya terminó. Ingresa de nuevo.',
        );
      }
      return true;
    }

    if (!this.baseDatos) {
      return true;
    }

    try {
      const [usuario] = await this.baseDatos.consultar<{
        id: number;
        roles: Rol[];
        permisos: string[];
      }>(
        `SELECT u.id,
                COALESCE(array_agg(DISTINCT r.codigo) FILTER (WHERE r.id IS NOT NULL), '{}') AS roles,
                COALESCE(array_agg(DISTINCT pe.codigo) FILTER (WHERE pe.id IS NOT NULL), '{}') AS permisos
         FROM sesion s
         JOIN usuario u           ON u.id = s.usuario_id
         LEFT JOIN usuario_rol ur ON ur.usuario_id = u.id
         LEFT JOIN rol r          ON r.id = ur.rol_id
         LEFT JOIN rol_permiso rp ON rp.rol_id = r.id
         LEFT JOIN permiso pe     ON pe.id = rp.permiso_id
         WHERE s.refresh_token_hash = $1
           AND s.cerrada_en IS NULL
           AND s.expira_en > now()
           AND u.estado = 'ACTIVA'
         GROUP BY u.id`,
        [hashTokenSesion(tokenCookie)],
      );

      if (!usuario) {
        throw new UnauthorizedException(
          'Tu sesión no es válida o ya terminó. Ingresa de nuevo.',
        );
      }

      solicitud.usuario = usuario;

      if (!requeridos || requeridos.length === 0) {
        return true;
      }

      // Compatibilidad: ADMINISTRADOR siempre autorizado; para otros roles valida permiso explícito o rol esperado
      const tienePermisoExplicito = requeridos.some((permiso) =>
        usuario.permisos.includes(permiso),
      );
      if (tienePermisoExplicito || usuario.roles.includes(Rol.ADMINISTRADOR)) {
        return true;
      }

      // Si la base aún no corrió la migración de permisos M3, respalda según el rol real de M1
      const permisoCambioOk =
        requeridos.includes('M3_GRUPO_CAMBIAR') &&
        (usuario.roles.includes(Rol.ACUDIENTE) ||
          usuario.roles.includes(Rol.PATINADOR));
      const permisoCalendarioOk =
        requeridos.includes('M3_CALENDARIO_CONSULTAR') &&
        usuario.roles.length > 0;

      if (permisoCambioOk || permisoCalendarioOk) {
        return true;
      }

      throw new ForbiddenException(
        'No tienes permiso para realizar esta acción en Módulo 3',
      );
    } catch (error) {
      if (
        error instanceof UnauthorizedException ||
        error instanceof ForbiddenException
      ) {
        throw error;
      }
      this.logger.warn(
        `[M3AutorizacionGuard] Omitiendo validación de BD por error de conexión: ${(error as Error).message}`,
      );
      return !autenticacionEstricta;
    }
  }
}
