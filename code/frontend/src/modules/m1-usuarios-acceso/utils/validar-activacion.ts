// Validaciones de presentación de la activación (HU-M1-12). La API vuelve a
// validar la política y comprueba que la nueva contraseña no sea la temporal.

export interface CamposActivacion {
  contrasena: string
  confirmarContrasena: string
}

export type ErroresActivacion = Partial<Record<keyof CamposActivacion, string>>

export const LONGITUD_MINIMA_CONTRASENA = 8

export function validarActivacion(campos: CamposActivacion): ErroresActivacion {
  const errores: ErroresActivacion = {}
  if (!campos.contrasena) {
    errores.contrasena = 'Escribe tu nueva contraseña'
  } else if (campos.contrasena.length < LONGITUD_MINIMA_CONTRASENA) {
    errores.contrasena = `Usa al menos ${LONGITUD_MINIMA_CONTRASENA} caracteres`
  }
  if (!campos.confirmarContrasena) {
    errores.confirmarContrasena = 'Confirma tu nueva contraseña'
  } else if (campos.confirmarContrasena !== campos.contrasena) {
    errores.confirmarContrasena = 'Las contraseñas no coinciden'
  }
  return errores
}
