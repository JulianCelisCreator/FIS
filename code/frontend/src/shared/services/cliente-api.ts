// Cliente HTTP de la aplicación. Por ahora llama directo a la API NestJS por
// /api (proxy de Vite en desarrollo); cuando exista el BFF, solo cambia aquí.
// La sesión viaja en una cookie httpOnly del mismo origen: el navegador la
// envía solo y JavaScript no la puede leer.

const BASE = '/api'

/** URL completa de un recurso de la API, para enlaces de descarga (PDF, XLSX). */
export function urlApi(ruta: string): string {
  return `${BASE}${ruta}`
}

/**
 * Error de la API con el mensaje en español que devuelve el backend. `codigo`
 * viene solo cuando el backend necesita que la interfaz reaccione de una forma
 * concreta (por ejemplo, ACTIVACION_REQUERIDA en el primer ingreso).
 */
export class ErrorApi extends Error {
  readonly estado: number
  readonly codigo: string | undefined

  constructor(estado: number, mensaje: string, codigo?: string) {
    super(mensaje)
    this.name = 'ErrorApi'
    this.estado = estado
    this.codigo = codigo
  }
}

function codigoDeError(cuerpo: unknown): string | undefined {
  if (cuerpo && typeof cuerpo === 'object' && 'codigo' in cuerpo) {
    const { codigo } = cuerpo as { codigo: unknown }
    if (typeof codigo === 'string') return codigo
  }
  return undefined
}

function mensajeDeError(cuerpo: unknown, estado: number): string {
  if (cuerpo && typeof cuerpo === 'object' && 'message' in cuerpo) {
    const { message } = cuerpo as { message: unknown }
    if (Array.isArray(message)) return message.join('. ')
    if (typeof message === 'string') return message
  }
  if (estado === 0) return 'No hay conexión con el servidor. Revisa que la API esté encendida.'
  return 'Ocurrió un error inesperado. Intenta de nuevo.'
}

export async function pedir<T>(
  ruta: string,
  opciones: {
    metodo?: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE'
    cuerpo?: unknown
    consulta?: Record<string, string | undefined>
  } = {},
): Promise<T> {
  const parametros = new URLSearchParams()
  for (const [clave, valor] of Object.entries(opciones.consulta ?? {})) {
    if (valor !== undefined && valor !== '') parametros.set(clave, valor)
  }
  const url = `${BASE}${ruta}${parametros.size ? `?${parametros}` : ''}`

  const cabeceras: Record<string, string> = { Accept: 'application/json' }
  if (opciones.cuerpo !== undefined) cabeceras['Content-Type'] = 'application/json'

  let respuesta: Response
  try {
    respuesta = await fetch(url, {
      method: opciones.metodo ?? 'GET',
      headers: cabeceras,
      credentials: 'same-origin',
      body: opciones.cuerpo === undefined ? undefined : JSON.stringify(opciones.cuerpo),
    })
  } catch {
    throw new ErrorApi(0, mensajeDeError(null, 0))
  }

  const cuerpo: unknown = await respuesta.json().catch(() => null)
  if (!respuesta.ok) {
    throw new ErrorApi(respuesta.status, mensajeDeError(cuerpo, respuesta.status), codigoDeError(cuerpo))
  }
  return cuerpo as T
}

/**
 * Envía un formulario multipart (archivos). No se fija Content-Type: el
 * navegador agrega el boundary que necesita multer en el backend.
 */
export async function enviarFormulario<T>(ruta: string, formulario: FormData): Promise<T> {
  let respuesta: Response
  try {
    respuesta = await fetch(urlApi(ruta), {
      method: 'POST',
      headers: { Accept: 'application/json' },
      credentials: 'same-origin',
      body: formulario,
    })
  } catch {
    throw new ErrorApi(0, mensajeDeError(null, 0))
  }

  const cuerpo: unknown = await respuesta.json().catch(() => null)
  if (!respuesta.ok) throw new ErrorApi(respuesta.status, mensajeDeError(cuerpo, respuesta.status))
  return cuerpo as T
}
