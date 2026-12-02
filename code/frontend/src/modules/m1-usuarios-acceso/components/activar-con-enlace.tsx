import { useEffect, useState } from 'react'
import { Alerta } from '../../../shared/ui/componentes.tsx'
import { activarConEnlace, consultarEnlaceActivacion, type EnlaceActivacion } from '../services/acceso.service.ts'
import { ActivarCuenta } from './activar-cuenta.tsx'
import { MarcoAcceso } from './pantalla-acceso.tsx'
import { PedirEnlaceNuevo, VerificarCorreo } from './verificar-correo.tsx'

const irAlIngreso = () => {
  window.location.hash = ''
}

/**
 * HU-M1-12 · Pantalla pública a la que lleva el correo de activación. Consulta
 * el enlace sin gastarlo y muestra «Crea tu contraseña»; si la cuenta ya se
 * activó con la temporal, el enlace solo verifica el correo.
 */
export function ActivarConEnlace({ token }: { token: string }) {
  const [enlace, setEnlace] = useState<EnlaceActivacion | null>(null)
  const [motivo, setMotivo] = useState<string | null>(null)

  useEffect(() => {
    let vigente = true
    consultarEnlaceActivacion(token)
      .then((respuesta) => vigente && setEnlace(respuesta))
      .catch((e: unknown) => vigente && setMotivo(e instanceof Error ? e.message : 'No se pudo comprobar el enlace.'))
    return () => {
      vigente = false
    }
  }, [token])

  if (motivo) {
    return (
      <MarcoAcceso titulo="No pudimos activar tu cuenta" texto="Pide un enlace nuevo para intentarlo otra vez.">
        <div className="vl-stack">
          <Alerta tono="error" titulo="Este enlace no sirve">
            <p>{motivo}</p>
          </Alerta>
          <PedirEnlaceNuevo conSesion={false} />
          <a className="vl-link m1-acceso__enlace" href="#/">
            Volver a iniciar sesión
          </a>
        </div>
      </MarcoAcceso>
    )
  }

  if (!enlace) {
    return (
      <MarcoAcceso titulo="Activar cuenta" texto="Estamos comprobando tu enlace.">
        <p className="vl-text-body-sm" role="status">Comprobando el enlace…</p>
      </MarcoAcceso>
    )
  }

  if (enlace.estado === 'POR_VERIFICAR') return <VerificarCorreo token={token} />

  if (enlace.estado === 'YA_ACTIVA') {
    return (
      <MarcoAcceso titulo="Tu cuenta ya está activa" texto={`Cuenta ${enlace.correo}`}>
        <a className="vl-button vl-button--primary m1-acceso__accion" href="#/">
          Ir a Velora
        </a>
      </MarcoAcceso>
    )
  }

  return <ActivarCuenta correo={enlace.correo} activar={(nueva) => activarConEnlace(token, nueva)} alCancelar={irAlIngreso} />
}
