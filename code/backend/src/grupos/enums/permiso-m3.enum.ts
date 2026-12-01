/** Códigos oficiales de permiso del Módulo 3 (tabla `permiso` en db/schema.sql). */
export const PermisoM3 = {
  GRUPO_GESTIONAR: 'M3_GRUPO_GESTIONAR',
  HORARIO_GESTIONAR: 'M3_HORARIO_GESTIONAR',
  GRUPO_CAMBIAR: 'M3_GRUPO_CAMBIAR',
  CALENDARIO_CONSULTAR: 'M3_CALENDARIO_CONSULTAR',
} as const;

export type PermisoM3Codigo = (typeof PermisoM3)[keyof typeof PermisoM3];
