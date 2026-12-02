import type { Request } from 'express';
import type { BaseDatosService } from '../database/base-datos.service.js';
import { COOKIE_SESION, hashTokenSesion, leerCookie } from './token-sesion.js';
import type { EstadoCuentaSesion, Rol, UsuarioAutenticado } from './usuario-autenticado.js';

/**
 * Carga el usuario de una sesión abierta y vigente. Los guards deciden qué
 * estados aceptan: las pantallas de gestión exigen ACTIVA y la activación de
 * profesores (HU-M1-12) acepta POR_REGISTRAR solo en sus propias rutas.
 */
export async function usuarioDeSesion(
  baseDatos: BaseDatosService,
  solicitud: Request,
  estados: EstadoCuentaSesion[],
): Promise<UsuarioAutenticado | null> {
  const token = leerCookie(solicitud.headers.cookie, COOKIE_SESION);
  if (!token) return null;

  const [usuario] = await baseDatos.consultar<{
    id: number;
    estado: EstadoCuentaSesion;
    roles: Rol[];
    permisos: string[];
  }>(
    `SELECT u.id, u.estado,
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
       AND u.estado = ANY($2::text[])
     GROUP BY u.id`,
    [hashTokenSesion(token), estados],
  );

  if (!usuario) return null;
  return {
    id: usuario.id,
    roles: usuario.roles,
    permisos: usuario.permisos,
    estado: usuario.estado,
  };
}
