import { useState, type FormEvent } from 'react'
import { useSesion } from '../../../shared/sesion/use-sesion.ts'
import { Alerta, Campo, Insignia } from '../../../shared/ui/componentes.tsx'
import { activarCuenta } from '../services/acceso.service.ts'
import { describirCampo } from '../utils/describir-campo.ts'
import {
  validarActivacion,
  type CamposActivacion,
  type ErroresActivacion,
} from '../utils/validar-activacion.ts'
import { ReglasContrasena } from './reglas-contrasena.tsx'
import './activacion-cuenta.css'

const ORDEN_CAMPOS: (keyof CamposActivacion)[] = ['contrasena', 'confirmarContrasena']

/**
 * HU-M1-12 · Crea tu contraseña. El Profesor «Por registrar» entra con la
 * temporal y solo ve esta pantalla: no hay navegación de gestión (CA-01).
 * Al guardar, la cuenta pasa a ACTIVA y entra a la aplicación (CA-03).
 */
export function PantallaActivacion() {
  const { sesion, establecerSesion } = useSesion()
  const [campos, setCampos] = useState<CamposActivacion>({ contrasena: '', confirmarContrasena: '' })
  const [errores, setErrores] = useState<ErroresActivacion>({})
  const [intentado, setIntentado] = useState(false)
  const [enviando, setEnviando] = useState(false)
  const [errorGeneral, setErrorGeneral] = useState<string | null>(null)
  const [verContrasena, setVerContrasena] = useState(false)

  const cambiar = (campo: keyof CamposActivacion, valor: string) => {
    const siguientes = { ...campos, [campo]: valor }
    setCampos(siguientes)
    if (intentado) setErrores(validarActivacion(siguientes))
  }

  const enviar = async (evento: FormEvent<HTMLFormElement>) => {
    evento.preventDefault()
    if (enviando) return
    setIntentado(true)
    setErrorGeneral(null)

    const encontrados = validarActivacion(campos)
    setErrores(encontrados)
    const primero = ORDEN_CAMPOS.find((campo) => encontrados[campo])
    if (primero) {
      document.getElementById(`activacion-${primero}`)?.focus()
      return
    }

    setEnviando(true)
    try {
      const activada = await activarCuenta({
        contrasena: campos.contrasena,
        confirmarContrasena: campos.confirmarContrasena,
      })
      // La ruta que se hubiera intentado antes de activar no aplica al nuevo rol.
      window.location.hash = ''
      establecerSesion(activada, 'Cuenta activada. Ya puedes usar las funciones de tu rol.')
    } catch (error) {
      setErrorGeneral(error instanceof Error ? error.message : 'No se pudo activar la cuenta. Intenta de nuevo.')
      setCampos((actuales) => ({ ...actuales, contrasena: '', confirmarContrasena: '' }))
      document.getElementById('activacion-contrasena')?.focus()
      setEnviando(false)
    }
  }

  return (
    <div className="app-page m1-activacion">
      <header className="app-head">
        <div className="vl-stack">
          <nav className="vl-breadcrumb" aria-label="Ruta">
            <span>Mi cuenta</span>
            <span aria-hidden="true">/</span>
            <span aria-current="page">Activación de cuenta</span>
          </nav>
          <h1>Crea tu contraseña</h1>
          <p className="vl-text-body-sm">
            {sesion?.nombre}, reemplaza la contraseña temporal que te entregó el club para activar tu cuenta.
          </p>
        </div>
        <Insignia entidad="profesor" estado="por-registrar" />
      </header>

      <Alerta tono="info" titulo="Es tu primer ingreso">
        <p>Crea una contraseña personal para activar tu cuenta. Solo tú la conocerás.</p>
      </Alerta>

      {errorGeneral && (
        <Alerta tono="error" titulo="No pudimos activar tu cuenta">
          <p>{errorGeneral}</p>
        </Alerta>
      )}

      <form className="vl-card vl-stack m1-activacion__form" noValidate onSubmit={enviar}>
        <Campo
          etiqueta="Nueva contraseña"
          id="activacion-contrasena"
          obligatorio
          ayuda="No uses la contraseña temporal."
          error={errores.contrasena}
        >
          <input
            id="activacion-contrasena"
            className="vl-input"
            type={verContrasena ? 'text' : 'password'}
            autoComplete="new-password"
            value={campos.contrasena}
            onChange={(evento) => cambiar('contrasena', evento.target.value)}
            aria-invalid={errores.contrasena ? true : undefined}
            aria-describedby={[
              'activacion-contrasena-ayuda',
              'activacion-reglas',
              errores.contrasena && 'activacion-contrasena-error',
            ]
              .filter(Boolean)
              .join(' ')}
          />
        </Campo>
        <ReglasContrasena id="activacion-reglas" contrasena={campos.contrasena} />

        <Campo
          etiqueta="Repite la nueva contraseña"
          id="activacion-confirmarContrasena"
          obligatorio
          error={errores.confirmarContrasena}
        >
          <input
            id="activacion-confirmarContrasena"
            className="vl-input"
            type={verContrasena ? 'text' : 'password'}
            autoComplete="new-password"
            value={campos.confirmarContrasena}
            onChange={(evento) => cambiar('confirmarContrasena', evento.target.value)}
            {...describirCampo('activacion-confirmarContrasena', errores.confirmarContrasena)}
          />
        </Campo>

        <label className="vl-check-row m1-activacion__ver">
          <input
            className="vl-radio"
            type="checkbox"
            checked={verContrasena}
            onChange={(evento) => setVerContrasena(evento.target.checked)}
          />
          <span className="vl-text-body-sm">Mostrar contraseña</span>
        </label>

        <button
          className="vl-button vl-button--primary m1-activacion__accion"
          type="submit"
          aria-disabled={enviando || undefined}
        >
          {enviando ? 'Activando cuenta…' : 'Activar cuenta'}
        </button>
      </form>

      <p className="vl-text-caption">
        Al activar tu cuenta podrás entrar a tus grupos y patinadores. La contraseña temporal dejará de funcionar.
      </p>
    </div>
  )
}
