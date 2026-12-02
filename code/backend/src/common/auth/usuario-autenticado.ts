import type { Request } from 'express';

/** Roles del sistema (tabla rol, M1-06). */
export enum Rol {
  ADMINISTRADOR = 'ADMINISTRADOR',
  PROFESOR = 'PROFESOR',
  PATINADOR = 'PATINADOR',
  ACUDIENTE = 'ACUDIENTE',
  CONTADOR = 'CONTADOR',
  FISIOTERAPEUTA = 'FISIOTERAPEUTA',
  VISITANTE = 'VISITANTE',
}

/** Estado de la cuenta en la sesión: «Por registrar» solo puede completar la activación. */
export type EstadoCuentaSesion = 'POR_REGISTRAR' | 'ACTIVA';

/** Usuario de la solicitud, con sus roles y los permisos de esos roles (M1-07). */
export interface UsuarioAutenticado {
  id: number;
  roles: Rol[];
  permisos: string[];
  estado?: EstadoCuentaSesion;
}

export interface SolicitudAutenticada extends Request {
  usuario?: UsuarioAutenticado;
}
