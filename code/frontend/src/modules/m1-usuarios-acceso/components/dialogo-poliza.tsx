import { useState, type ReactNode } from 'react'
import {
  Alerta,
  Campo,
  DialogoConfirmacion,
  ListaDatos,
} from '../../../shared/ui/componentes.tsx'
import { formatoFecha } from '../../../shared/utils/formato.ts'
import {
  registrarPoliza,
  registrarPolizaEscuela,
} from '../services/polizas.service.ts'
import type {
  DatosRegistrarPoliza,
  DetallePoliza,
  DetallePolizaEscuela,
} from '../types/polizas.types.ts'
import {
  ACEPTAR_ARCHIVO_POLIZA,
  formatoTamanoArchivo,
  validarArchivoPoliza,
  validarDatosPoliza,
} from '../utils/validar-poliza.ts'

interface FormularioPolizaProps {
  titulo: string
  resumen: [string, ReactNode][]
  reemplaza: boolean
  aviso?: ReactNode
  alCerrar: () => void
  alGuardar: (datos: DatosRegistrarPoliza) => Promise<void>
}

function FormularioPoliza({
  titulo,
  resumen,
  reemplaza,
  aviso,
  alCerrar,
  alGuardar,
}: FormularioPolizaProps) {
  const [aseguradora, setAseguradora] = useState('')
  const [numeroPoliza, setNumeroPoliza] = useState('')
  const [vigenteDesde, setVigenteDesde] = useState('')
  const [vigenteHasta, setVigenteHasta] = useState('')
  const [archivo, setArchivo] = useState<File | null>(null)
  const [intentado, setIntentado] = useState(false)
  const [enviando, setEnviando] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const errores = validarDatosPoliza({
    aseguradora,
    numeroPoliza,
    vigenteDesde,
    vigenteHasta,
  })
  const motivoArchivo = validarArchivoPoliza(archivo)
  const errorArchivo = archivo ? motivoArchivo : intentado ? motivoArchivo : null

  const guardar = async () => {
    setIntentado(true)
    if (enviando) return
    if (Object.keys(errores).length > 0 || motivoArchivo || !archivo) return

    setEnviando(true)
    setError(null)
    try {
      await alGuardar({
        aseguradora,
        numeroPoliza,
        vigenteDesde,
        vigenteHasta,
        archivo,
      })
    } catch (e) {
      setError(
        e instanceof Error
          ? e.message
          : 'No se pudo registrar la póliza. Intenta de nuevo.',
      )
    } finally {
      setEnviando(false)
    }
  }

  return (
    <DialogoConfirmacion
      abierto
      variante="form"
      titulo={titulo}
      textoConfirmar="Guardar póliza"
      ocupado={enviando}
      alConfirmar={() => void guardar()}
      alCancelar={alCerrar}
    >
      {error && (
        <Alerta tono="error" titulo="No se pudo registrar la póliza">
          <p>{error}</p>
        </Alerta>
      )}

      <ListaDatos filas={resumen} />

      {aviso}

      {reemplaza && (
        <Alerta tono="info" titulo="Se conserva el historial">
          <p>
            La póliza anterior no se borra: queda en el historial y la nueva pasa
            a ser la póliza actual.
          </p>
        </Alerta>
      )}

      <Campo
        etiqueta="Aseguradora"
        id="poliza-aseguradora"
        obligatorio
        error={intentado ? errores.aseguradora : undefined}
      >
        <input
          id="poliza-aseguradora"
          className="vl-input"
          type="text"
          value={aseguradora}
          onChange={(evento) => setAseguradora(evento.target.value)}
          autoComplete="organization"
          aria-invalid={intentado && errores.aseguradora ? true : undefined}
        />
      </Campo>

      <Campo
        etiqueta="Número de póliza"
        id="poliza-numero"
        obligatorio
        error={intentado ? errores.numeroPoliza : undefined}
      >
        <input
          id="poliza-numero"
          className="vl-input"
          type="text"
          value={numeroPoliza}
          onChange={(evento) => setNumeroPoliza(evento.target.value)}
          aria-invalid={intentado && errores.numeroPoliza ? true : undefined}
        />
      </Campo>

      <div className="m1-poliza__fechas">
        <Campo
          etiqueta="Vigente desde"
          id="poliza-desde"
          obligatorio
          error={intentado ? errores.vigenteDesde : undefined}
        >
          <input
            id="poliza-desde"
            className="vl-input"
            type="date"
            value={vigenteDesde}
            max={vigenteHasta || undefined}
            onChange={(evento) => setVigenteDesde(evento.target.value)}
            aria-invalid={intentado && errores.vigenteDesde ? true : undefined}
          />
        </Campo>

        <Campo
          etiqueta="Vigente hasta"
          id="poliza-hasta"
          obligatorio
          ayuda="No puede ser anterior a la fecha de inicio."
          error={intentado ? errores.vigenteHasta : undefined}
        >
          <input
            id="poliza-hasta"
            className="vl-input"
            type="date"
            value={vigenteHasta}
            min={vigenteDesde || undefined}
            onChange={(evento) => setVigenteHasta(evento.target.value)}
            aria-invalid={intentado && errores.vigenteHasta ? true : undefined}
          />
        </Campo>
      </div>

      <Campo
        etiqueta="Documento de la póliza"
        id="poliza-archivo"
        obligatorio
        ayuda="PDF, JPG o PNG. Máximo 5 MB."
        error={errorArchivo ?? undefined}
      >
        <input
          id="poliza-archivo"
          className="vl-input m1-poliza__archivo-input"
          type="file"
          accept={ACEPTAR_ARCHIVO_POLIZA}
          onChange={(evento) => {
            setArchivo(evento.target.files?.[0] ?? null)
            setError(null)
          }}
          aria-invalid={errorArchivo ? true : undefined}
        />
      </Campo>

      {archivo && !errorArchivo && (
        <p className="vl-text-caption">
          {archivo.name} · {formatoTamanoArchivo(archivo.size)}
        </p>
      )}
    </DialogoConfirmacion>
  )
}

/** Dialog/Form de la póliza personal de un patinador (HU-M1-10). */
export function DialogoPoliza({
  detalle,
  alCerrar,
  alRegistrar,
}: {
  detalle: DetallePoliza
  alCerrar: () => void
  alRegistrar: (detalle: DetallePoliza) => void
}) {
  const reemplaza = detalle.polizaActual !== null
  return (
    <FormularioPoliza
      titulo={reemplaza ? 'Reemplazar póliza' : 'Registrar póliza'}
      resumen={[
        ['Patinador', `${detalle.nombre} · ${detalle.edad} años`],
        [
          'Póliza actual',
          detalle.polizaActual
            ? `${detalle.polizaActual.aseguradora} ${detalle.polizaActual.numeroPoliza} · hasta ${formatoFecha(detalle.polizaActual.vigenteHasta)}`
            : 'Sin póliza registrada',
        ],
      ]}
      reemplaza={reemplaza}
      alCerrar={alCerrar}
      alGuardar={async (datos) => alRegistrar(await registrarPoliza(detalle.id, datos))}
    />
  )
}

/** Dialog/Form de la póliza global que cubre a toda la escuela (HU-M1-10). */
export function DialogoPolizaEscuela({
  detalle,
  alCerrar,
  alRegistrar,
}: {
  detalle: DetallePolizaEscuela
  alCerrar: () => void
  alRegistrar: (detalle: DetallePolizaEscuela) => void
}) {
  const reemplaza = detalle.polizaActual !== null
  return (
    <FormularioPoliza
      titulo={reemplaza ? 'Reemplazar póliza de la escuela' : 'Registrar póliza de la escuela'}
      resumen={[
        ['Cobertura', 'Todos los estudiantes sin póliza personal vigente'],
        [
          'Póliza actual',
          detalle.polizaActual
            ? `${detalle.polizaActual.aseguradora} ${detalle.polizaActual.numeroPoliza} · hasta ${formatoFecha(detalle.polizaActual.vigenteHasta)}`
            : 'Sin póliza registrada',
        ],
      ]}
      reemplaza={reemplaza}
      aviso={
        <Alerta tono="info" titulo="Cobertura para toda la escuela">
          <p>
            Al guardar, la póliza cubre a todos los estudiantes que no tengan una
            póliza personal vigente. El perfil de los menores se actualiza de
            inmediato.
          </p>
        </Alerta>
      }
      alCerrar={alCerrar}
      alGuardar={async (datos) => alRegistrar(await registrarPolizaEscuela(datos))}
    />
  )
}
