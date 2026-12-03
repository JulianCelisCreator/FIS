import type { PatinadorConAutorizacion } from './autorizaciones.types.ts'

/** Tipos de HU-M1-10 · Póliza médica del patinador. */

export type EstadoPoliza = 'VIGENTE' | 'VENCIDA' | 'PENDIENTE'
export type EstadoRevisionPoliza = 'PENDIENTE' | 'APROBADA' | 'RECHAZADA'

export interface ArchivoPoliza {
  nombre: string
  tipo: string
  /** Tamaño en bytes. */
  tamano: number
}

export interface PolizaRegistrada {
  id: number
  aseguradora: string
  numeroPoliza: string
  /** 'AAAA-MM-DD'. */
  vigenteDesde: string
  /** 'AAAA-MM-DD'. */
  vigenteHasta: string
  /** Vigencia calculada al consultar (CA-03). */
  estado: EstadoPoliza
  estadoRevision: EstadoRevisionPoliza
  archivo: ArchivoPoliza | null
  /** ISO de la marca de tiempo del registro. */
  registradaEn: string
  registradaPor: { id: number; nombre: string } | null
}

/** Póliza global que cubre a los estudiantes sin póliza personal vigente. */
export interface PolizaEscuela {
  id: number
  aseguradora: string
  numeroPoliza: string
  /** 'AAAA-MM-DD'. */
  vigenteDesde: string
  /** 'AAAA-MM-DD'. */
  vigenteHasta: string
  estado: EstadoPoliza
  archivo: ArchivoPoliza | null
  /** ISO de la marca de tiempo del registro. */
  registradaEn: string
  registradaPor: { id: number; nombre: string } | null
}

/** Detalle que alimenta la Card «Póliza médica» y su diálogo. */
export interface DetallePoliza extends PatinadorConAutorizacion {
  polizaActual: PolizaRegistrada | null
  historial: PolizaRegistrada[]
  /** Póliza global vigente que cubre al patinador si no tiene una personal. */
  coberturaEscuela: PolizaEscuela | null
  puedeRegistrar: boolean
  motivoNoRegistra: string | null
}

/** Póliza global de la escuela: actual e historial. */
export interface DetallePolizaEscuela {
  polizaActual: PolizaEscuela | null
  historial: PolizaEscuela[]
}

/** Datos del formulario multipart de registro. */
export interface DatosRegistrarPoliza {
  aseguradora: string
  numeroPoliza: string
  vigenteDesde: string
  vigenteHasta: string
  archivo: File
}
