// Validaciones de presentación de la activación (HU-M1-12). Reutiliza la
// política de HU-M1-08; la API vuelve a validarla y comprueba que la nueva
// contraseña no sea la temporal.

import { reglasIncumplidas } from './politica-contrasena.ts'

export interface CamposActivacion {
  contrasena: string
  confirmarContrasena: string
}

export type ErroresActivacion = Partial<Record<keyof CamposActivacion, string>>

export function validarActivacion(campos: CamposActivacion): ErroresActivacion {
  const faltan = reglasIncumplidas(campos.contrasena)
  return {
    contrasena: !campos.contrasena
      ? 'Escribe la nueva contraseña'
      : faltan.length
        ? faltan.join('. ')
        : undefined,
    confirmarContrasena: !campos.confirmarContrasena
      ? 'Repite la nueva contraseña'
      : campos.confirmarContrasena !== campos.contrasena
        ? 'Las contraseñas no coinciden'
        : undefined,
  }
}
