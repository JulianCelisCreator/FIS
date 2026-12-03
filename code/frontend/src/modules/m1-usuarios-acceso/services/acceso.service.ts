import { pedir } from '../../../shared/services/cliente-api.ts'
import type { Sesion } from '../../../shared/sesion/sesion.types.ts'

/** Cuerpo de POST /m1/acceso/ingreso. */
export interface DatosIngreso {
  correo: string
  contrasena: string
}

/** HU-M1-02: ingresar. La API deja la cookie de sesión y devuelve el usuario con sus roles y permisos. */
export function ingresar(datos: DatosIngreso): Promise<Sesion> {
  return pedir<Sesion>('/m1/acceso/ingreso', { metodo: 'POST', cuerpo: datos })
}

/** Código con el que el ingreso avisa que la cuenta está «Por registrar» (HU-M1-12 CA-02). */
export const CODIGO_ACTIVACION_REQUERIDA = 'ACTIVACION_REQUERIDA'

/**
 * HU-M1-12: primer ingreso. Reemplaza la contraseña temporal, activa la cuenta
 * y, como el ingreso, deja la cookie de sesión y devuelve el usuario.
 */
export function activarCuenta(datos: DatosIngreso, contrasenaNueva: string): Promise<Sesion> {
  return pedir<Sesion>('/m1/acceso/activacion', {
    metodo: 'POST',
    cuerpo: { correo: datos.correo, contrasenaTemporal: datos.contrasena, contrasenaNueva },
  })
}

export interface EnlaceActivacion {
  estado: 'POR_ACTIVAR' | 'POR_VERIFICAR' | 'YA_ACTIVA'
  correo: string
}

/** HU-M1-12: qué se puede hacer con el enlace del correo (no lo gasta). */
export function consultarEnlaceActivacion(token: string): Promise<EnlaceActivacion> {
  return pedir<EnlaceActivacion>('/m1/acceso/activacion/enlace/validar', { metodo: 'POST', cuerpo: { token } })
}

/** HU-M1-12: activar con el enlace del correo, sin la contraseña temporal. */
export function activarConEnlace(token: string, contrasenaNueva: string): Promise<Sesion> {
  return pedir<Sesion>('/m1/acceso/activacion/enlace', { metodo: 'POST', cuerpo: { token, contrasenaNueva } })
}

/** HU-M1-08 CA-01: pedir el enlace. La respuesta es la misma exista o no la cuenta. */
export function solicitarRecuperacion(correo: string): Promise<{ mensaje: string }> {
  return pedir<{ mensaje: string }>('/m1/acceso/recuperacion', { metodo: 'POST', cuerpo: { correo } })
}

/** HU-M1-08 CA-02: ¿el enlace sigue sirviendo? */
export function validarEnlaceRecuperacion(token: string): Promise<{ valido: boolean }> {
  return pedir<{ valido: boolean }>('/m1/acceso/recuperacion/validar', { metodo: 'POST', cuerpo: { token } })
}

/** HU-M1-08 CA-03: definir la nueva contraseña con el enlace. */
export function restablecerContrasena(token: string, contrasena: string): Promise<{ mensaje: string }> {
  return pedir<{ mensaje: string }>('/m1/acceso/recuperacion/restablecer', { metodo: 'POST', cuerpo: { token, contrasena } })
}

/** HU-M1-04 CA-02 y CA-03: usar el enlace de verificación; si falla, el error trae el motivo. */
export function confirmarVerificacion(token: string): Promise<{ mensaje: string }> {
  return pedir<{ mensaje: string }>('/m1/acceso/verificacion/confirmar', { metodo: 'POST', cuerpo: { token } })
}

/** HU-M1-04 CA-03: pedir otro enlace sin sesión. La respuesta es la misma exista o no la cuenta. */
export function reenviarVerificacionPorCorreo(correo: string): Promise<{ mensaje: string }> {
  return pedir<{ mensaje: string }>('/m1/acceso/verificacion/reenviar', { metodo: 'POST', cuerpo: { correo } })
}
