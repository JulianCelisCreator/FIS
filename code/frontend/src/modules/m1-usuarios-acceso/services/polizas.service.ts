import { enviarFormulario, pedir, urlApi } from '../../../shared/services/cliente-api.ts'
import type {
  DatosRegistrarPoliza,
  DetallePoliza,
  DetallePolizaEscuela,
} from '../types/polizas.types.ts'

/** HU-M1-10: póliza actual, historial y estado del perfil del patinador. */
export function detallePoliza(patinadorId: number): Promise<DetallePoliza> {
  return pedir<DetallePoliza>(`/m1/polizas/${patinadorId}`)
}

/** HU-M1-10: registra una póliza nueva sin borrar las anteriores. */
export function registrarPoliza(
  patinadorId: number,
  datos: DatosRegistrarPoliza,
): Promise<DetallePoliza> {
  const formulario = new FormData()
  formulario.set('aseguradora', datos.aseguradora)
  formulario.set('numeroPoliza', datos.numeroPoliza)
  formulario.set('vigenteDesde', datos.vigenteDesde)
  formulario.set('vigenteHasta', datos.vigenteHasta)
  formulario.set('archivo', datos.archivo)
  return enviarFormulario<DetallePoliza>(`/m1/polizas/${patinadorId}`, formulario)
}

/** Enlace autenticado al adjunto privado; no es una ruta estática. */
export function urlArchivoPoliza(patinadorId: number, polizaId: number): string {
  return urlApi(`/m1/polizas/${patinadorId}/archivo/${polizaId}`)
}

/** HU-M1-10: póliza global de la escuela, actual e historial. */
export function detallePolizaEscuela(): Promise<DetallePolizaEscuela> {
  return pedir<DetallePolizaEscuela>('/m1/poliza-escuela')
}

/** HU-M1-10: registra o reemplaza la póliza que cubre a toda la escuela. */
export function registrarPolizaEscuela(
  datos: DatosRegistrarPoliza,
): Promise<DetallePolizaEscuela> {
  const formulario = new FormData()
  formulario.set('aseguradora', datos.aseguradora)
  formulario.set('numeroPoliza', datos.numeroPoliza)
  formulario.set('vigenteDesde', datos.vigenteDesde)
  formulario.set('vigenteHasta', datos.vigenteHasta)
  formulario.set('archivo', datos.archivo)
  return enviarFormulario<DetallePolizaEscuela>('/m1/poliza-escuela', formulario)
}

/** Enlace autenticado al adjunto de la póliza global. */
export function urlArchivoPolizaEscuela(polizaId: number): string {
  return urlApi(`/m1/poliza-escuela/archivo/${polizaId}`)
}
