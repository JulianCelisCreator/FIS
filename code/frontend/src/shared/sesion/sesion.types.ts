export type Rol =
  | 'ADMINISTRADOR'
  | 'PROFESOR'
  | 'PATINADOR'
  | 'ACUDIENTE'
  | 'CONTADOR'
  | 'FISIOTERAPEUTA'
  | 'VISITANTE'

/** Estado de la cuenta: «Por registrar» solo puede completar la activación (HU-M1-12). */
export type EstadoSesion = 'POR_REGISTRAR' | 'ACTIVA'

/** Usuario de la sesión actual (GET /sesion y POST /m1/acceso/ingreso), con sus roles y permisos. */
export interface Sesion {
  id: number
  nombre: string
  roles: Rol[]
  permisos: string[]
  estado: EstadoSesion
  /** true mientras el Profesor no reemplaza su contraseña temporal. */
  debeCambiarContrasena: boolean
}

export interface ContextoSesion {
  sesion: Sesion | null
  /** true mientras se consulta si hay una sesión abierta. */
  cargando: boolean
  error: string | null
  /** Guarda la sesión que devolvió el ingreso (HU-M1-02) o la activación (HU-M1-12). */
  establecerSesion: (sesion: Sesion, aviso?: string) => void
  /** Confirmación breve después de una acción, p. ej. «Cuenta activada». */
  avisoSesion: string | null
  descartarAvisoSesion: () => void
  /**
   * Cierra la sesión en el servidor y vuelve al ingreso (HU-M1-03). Si el
   * servidor no responde, lanza el error y la sesión sigue abierta.
   */
  cerrarSesion: () => Promise<void>
  /** true justo después de cerrar sesión, para confirmarlo en el ingreso. */
  sesionRecienCerrada: boolean
  tienePermiso: (permiso: string) => boolean
  tieneRol: (rol: Rol) => boolean
}

export const NOMBRE_ROL: Record<Rol, string> = {
  ADMINISTRADOR: 'Administrador',
  PROFESOR: 'Profesor',
  PATINADOR: 'Patinador',
  ACUDIENTE: 'Acudiente',
  CONTADOR: 'Contador',
  FISIOTERAPEUTA: 'Fisioterapeuta',
  VISITANTE: 'Visitante',
}
