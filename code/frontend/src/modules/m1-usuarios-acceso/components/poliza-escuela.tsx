import { useEffect, useState } from 'react'
import { Alerta, Insignia, ListaDatos } from '../../../shared/ui/componentes.tsx'
import { formatoFecha, formatoFechaHoraDeMarca } from '../../../shared/utils/formato.ts'
import {
  detallePolizaEscuela,
  urlArchivoPolizaEscuela,
} from '../services/polizas.service.ts'
import type {
  DetallePolizaEscuela,
  PolizaEscuela,
} from '../types/polizas.types.ts'
import { formatoTamanoArchivo } from '../utils/validar-poliza.ts'
import { DialogoPolizaEscuela } from './dialogo-poliza.tsx'
import './familia-menor.css'

function estadoParaBadge(actual: PolizaEscuela | null): string {
  return actual ? actual.estado.toLowerCase() : 'sin-registrar'
}

/**
 * HU-M1-10 · Póliza global de la escuela.
 *
 * Una sola póliza cubre a los estudiantes que no tengan una póliza personal
 * vigente. Al registrarla o renovarla se actualiza el estado de todos los
 * perfiles porque v_perfil_patinador la consulta directamente.
 */
export function PolizaEscuela() {
  const [detalle, setDetalle] = useState<DetallePolizaEscuela | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [cargando, setCargando] = useState(true)
  const [dialogoAbierto, setDialogoAbierto] = useState(false)
  const [aviso, setAviso] = useState<string | null>(null)

  useEffect(() => {
    let vigente = true
    detallePolizaEscuela()
      .then((actual) => {
        if (!vigente) return
        setDetalle(actual)
        setError(null)
      })
      .catch((e: Error) => {
        if (vigente) setError(e.message)
      })
      .finally(() => {
        if (vigente) setCargando(false)
      })
    return () => {
      vigente = false
    }
  }, [])

  const actual = detalle?.polizaActual ?? null
  const anteriores = detalle?.historial.filter((poliza) => poliza.id !== actual?.id) ?? []

  const registrada = (actualizado: DetallePolizaEscuela) => {
    setDetalle(actualizado)
    setDialogoAbierto(false)
    setAviso('La póliza de la escuela quedó registrada y ya cubre a todos los estudiantes.')
  }

  return (
    <div className="app-page">
      <header className="vl-stack">
        <nav className="vl-breadcrumb" aria-label="Ruta">
          <span>Administración</span>
          <span aria-hidden="true">/</span>
          <span aria-current="page">Póliza de la escuela</span>
        </nav>
        <h1>Póliza de la escuela</h1>
        <p className="vl-text-body-sm">
          Una sola póliza cubre a todos los estudiantes que no tengan una póliza
          personal vigente. Registrar o renovarla actualiza su estado de inmediato.
        </p>
      </header>

      {aviso && (
        <Alerta tono="success" titulo="Póliza registrada">
          <p>{aviso}</p>
        </Alerta>
      )}

      {error && (
        <Alerta tono="error" titulo="No se pudo cargar la póliza de la escuela">
          <p>{error}</p>
        </Alerta>
      )}

      {cargando && (
        <p className="vl-text-caption" role="status">
          Cargando póliza de la escuela…
        </p>
      )}

      {!cargando && !error && (
        <article className="vl-card m1-poliza" aria-labelledby="poliza-escuela-titulo">
          <header className="m1-familia__card-head">
            <div>
              <h2 id="poliza-escuela-titulo" className="vl-text-heading-h4">
                Cobertura de la escuela
              </h2>
              <p className="vl-text-caption">
                Aplica a quienes no tengan una póliza personal vigente.
              </p>
            </div>
            <Insignia entidad="poliza" estado={estadoParaBadge(actual)} />
          </header>

          {actual ? (
            <>
              <ListaDatos
                filas={[
                  ['Aseguradora', actual.aseguradora],
                  ['Número de póliza', actual.numeroPoliza],
                  [
                    'Vigencia',
                    `${formatoFecha(actual.vigenteDesde)} – ${formatoFecha(actual.vigenteHasta)}`,
                  ],
                  [
                    'Registrada',
                    `${formatoFechaHoraDeMarca(actual.registradaEn)}${
                      actual.registradaPor ? ` · ${actual.registradaPor.nombre}` : ''
                    }`,
                  ],
                ]}
              />

              {actual.archivo ? (
                <p className="m1-poliza__archivo">
                  <a
                    className="vl-link"
                    href={urlArchivoPolizaEscuela(actual.id)}
                    target="_blank"
                    rel="noopener noreferrer"
                  >
                    Ver póliza
                  </a>
                  <span className="vl-text-caption">
                    {actual.archivo.nombre} · {formatoTamanoArchivo(actual.archivo.tamano)}
                  </span>
                </p>
              ) : (
                <p className="vl-text-caption">La póliza no tiene un archivo adjunto.</p>
              )}

              {actual.estado === 'VENCIDA' && (
                <Alerta tono="error" titulo="Póliza de la escuela vencida">
                  <p>
                    La vigencia terminó el {formatoFecha(actual.vigenteHasta)}. Renueva la
                    póliza para que los estudiantes sin póliza personal puedan participar.
                  </p>
                </Alerta>
              )}

              {actual.estado === 'PENDIENTE' && (
                <Alerta tono="warning" titulo="Póliza de la escuela aún no vigente">
                  <p>La vigencia empieza el {formatoFecha(actual.vigenteDesde)}.</p>
                </Alerta>
              )}
            </>
          ) : (
            <p className="vl-text-body-sm">
              No hay una póliza de la escuela registrada. Los menores deben tener
              una póliza personal vigente para habilitar su perfil.
            </p>
          )}

          <div className="m1-familia__accion">
            <button
              className="vl-button vl-button--primary"
              type="button"
              onClick={() => setDialogoAbierto(true)}
            >
              {actual ? 'Reemplazar póliza de la escuela' : 'Registrar póliza de la escuela'}
            </button>
          </div>

          {anteriores.length > 0 && (
            <details className="m1-poliza__historial">
              <summary className="vl-text-label">
                Otras pólizas registradas ({anteriores.length})
              </summary>
              <ul className="m1-poliza__lista">
                {anteriores.map((poliza) => (
                  <li key={poliza.id} className="m1-poliza__item">
                    <div>
                      <p className="vl-text-label">
                        {poliza.aseguradora} · {poliza.numeroPoliza}
                      </p>
                      <p className="vl-text-caption">
                        {formatoFecha(poliza.vigenteDesde)} – {formatoFecha(poliza.vigenteHasta)}
                      </p>
                    </div>
                    <div className="m1-poliza__item-acciones">
                      <Insignia entidad="poliza" estado={estadoParaBadge(poliza)} />
                      {poliza.archivo && (
                        <a
                          className="vl-link"
                          href={urlArchivoPolizaEscuela(poliza.id)}
                          target="_blank"
                          rel="noopener noreferrer"
                        >
                          Ver póliza
                        </a>
                      )}
                    </div>
                  </li>
                ))}
              </ul>
            </details>
          )}
        </article>
      )}

      {dialogoAbierto && detalle && (
        <DialogoPolizaEscuela
          detalle={detalle}
          alCerrar={() => setDialogoAbierto(false)}
          alRegistrar={registrada}
        />
      )}
    </div>
  )
}
