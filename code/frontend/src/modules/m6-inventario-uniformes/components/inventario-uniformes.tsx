import { useEffect, useRef, useState } from 'react'
import { Alerta, Campo, Insignia } from '../../../shared/ui/componentes.tsx'
import { Icono } from '../../../shared/ui/icono.tsx'
import { cerrarFrase, formatoCop } from '../../../shared/utils/formato.ts'
import { listarInventario, listarProveedores } from '../services/inventario.service.ts'
import {
  contactoProveedor,
  estadoInsigniaUniforme,
  textoTipoUniforme,
  type Proveedor,
  type UniformeInventario,
} from '../types/inventario.types.ts'
import {
  DialogoAjustarStock,
  DialogoEstadoProveedor,
  DialogoEstadoUniforme,
  DialogoMovimientos,
  DialogoProveedor,
  DialogoUniforme,
} from './dialogos-inventario.tsx'

type FiltroStock = '' | 'STOCK_NORMAL' | 'ALERTA_MINIMO'
type FiltroEstado = '' | 'ACTIVO' | 'INACTIVO'
type Accion = 'editar' | 'ajustar-stock' | 'movimientos' | 'activar' | 'desactivar'

type Dialogo =
  | { tipo: 'crear-uniforme' }
  | { tipo: 'editar-uniforme'; uniforme: UniformeInventario }
  | { tipo: 'ajustar-stock'; uniforme: UniformeInventario }
  | { tipo: 'movimientos'; uniforme: UniformeInventario }
  | { tipo: 'crear-proveedor' }
  | { tipo: 'estado-uniforme'; uniforme: UniformeInventario; activar: boolean }
  | { tipo: 'estado-proveedor'; proveedor: Proveedor; activar: boolean }
  | null

const POR_PAGINA = 8

/** Sin tildes ni mayúsculas para que «pantalon» encuentre «Pantalón». */
function normalizar(texto: string): string {
  return texto
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
}

function contarReferencias(uniformes: UniformeInventario[], proveedorId: number): number {
  return uniformes.filter((uniforme) => uniforme.proveedorId === proveedorId).length
}

/**
 * RF-M6-06: inventario de uniformes del Administrador. Usa la API /m6/uniformes
 * con un usuario real y datos en memoria con el usuario «Demo local».
 */
export function InventarioUniformes() {
  const [uniformes, setUniformes] = useState<UniformeInventario[] | null>(null)
  const [proveedores, setProveedores] = useState<Proveedor[] | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [aviso, setAviso] = useState<{ id: number; texto: string } | null>(null)
  const [version, setVersion] = useState(0)

  const [buscar, setBuscar] = useState('')
  const [buscarAplicado, setBuscarAplicado] = useState('')
  const [filtroStock, setFiltroStock] = useState<FiltroStock>('')
  const [filtroProveedor, setFiltroProveedor] = useState<number | ''>('')
  const [filtroEstado, setFiltroEstado] = useState<FiltroEstado>('ACTIVO')
  const [pagina, setPagina] = useState(1)

  const [dialogo, setDialogo] = useState<Dialogo>(null)
  const tablaRef = useRef<HTMLDivElement>(null)

  // Solo el buscador espera a que se deje de escribir; los filtros y la recarga
  // después de guardar consultan de inmediato.
  useEffect(() => {
    const espera = setTimeout(() => setBuscarAplicado(buscar.trim()), 300)
    return () => clearTimeout(espera)
  }, [buscar])

  // El aviso de guardado se retira solo: permanecía empujando el contenido y
  // podía dar a entender que una acción antigua acababa de ocurrir.
  useEffect(() => {
    if (!aviso) return
    const temporizador = setTimeout(() => setAviso(null), 7000)
    return () => clearTimeout(temporizador)
  }, [aviso])

  useEffect(() => {
    let vigente = true
    Promise.all([listarInventario(), listarProveedores()])
      .then(([inventario, listaProveedores]) => {
        if (!vigente) return
        setUniformes(inventario)
        setProveedores(listaProveedores)
        setError(null)
      })
      .catch((e: Error) => {
        if (vigente) setError(e.message)
      })
    return () => {
      vigente = false
    }
  }, [version])

  const listaUniformes = uniformes ?? []
  const listaProveedores = proveedores ?? []
  const cargando = uniformes === null || proveedores === null

  const activas = listaUniformes.filter((uniforme) => uniforme.activo)
  const inactivas = listaUniformes.length - activas.length
  const alertas = activas.filter((uniforme) => uniforme.estadoStock === 'ALERTA_MINIMO')
  const unidadesDisponibles = activas.reduce(
    (total, uniforme) => total + uniforme.cantidadDisponible,
    0,
  )
  const proveedoresActivos = listaProveedores.filter((proveedor) => proveedor.activo)
  const hayProveedoresActivos = proveedoresActivos.length > 0
  const busquedaActiva =
    buscarAplicado !== '' || filtroStock !== '' || filtroProveedor !== '' || filtroEstado !== 'ACTIVO'

  // Los conteos de estado se calculan sobre la búsqueda y los demás filtros,
  // para que «Activas (N)» describa lo que el usuario está viendo.
  const coincidencias = listaUniformes.filter((uniforme) => {
    if (filtroStock && uniforme.estadoStock !== filtroStock) return false
    if (filtroProveedor !== '' && uniforme.proveedorId !== filtroProveedor) return false
    if (!buscarAplicado) return true
    const texto = normalizar(
      [
        uniforme.referencia,
        textoTipoUniforme(uniforme.tipo),
        `talla ${uniforme.talla}`,
        uniforme.proveedor.razonSocial,
      ].join(' '),
    )
    return texto.includes(normalizar(buscarAplicado))
  })
  const activasCoincidentes = coincidencias.filter((uniforme) => uniforme.activo).length
  const inactivasCoincidentes = coincidencias.length - activasCoincidentes
  const filtrados = coincidencias.filter((uniforme) => {
    if (filtroEstado === 'ACTIVO') return uniforme.activo
    if (filtroEstado === 'INACTIVO') return !uniforme.activo
    return true
  })

  const totalPaginas = Math.max(1, Math.ceil(filtrados.length / POR_PAGINA))
  const paginaActual = Math.min(pagina, totalPaginas)
  const inicio = (paginaActual - 1) * POR_PAGINA
  const visibles = filtrados.slice(inicio, inicio + POR_PAGINA)

  const limpiarFiltros = () => {
    setBuscar('')
    setBuscarAplicado('')
    setFiltroStock('')
    setFiltroProveedor('')
    setFiltroEstado('ACTIVO')
    setPagina(1)
  }

  const verAlertas = () => {
    setFiltroEstado('ACTIVO')
    setFiltroStock('ALERTA_MINIMO')
    setFiltroProveedor('')
    setBuscar('')
    setBuscarAplicado('')
    setPagina(1)
    tablaRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' })
    tablaRef.current?.focus({ preventScroll: true })
  }

  const cerrar = () => setDialogo(null)
  const recargar = (mensaje: string) => {
    setAviso((anterior) => ({ id: (anterior?.id ?? 0) + 1, texto: mensaje }))
    setVersion((valor) => valor + 1)
    setDialogo(null)
  }

  const elegirAccion = (uniforme: UniformeInventario, accion: Accion) => {
    if (accion === 'editar') {
      setDialogo({ tipo: 'editar-uniforme', uniforme })
    } else if (accion === 'ajustar-stock') {
      setDialogo({ tipo: 'ajustar-stock', uniforme })
    } else if (accion === 'movimientos') {
      setDialogo({ tipo: 'movimientos', uniforme })
    } else {
      setDialogo({ tipo: 'estado-uniforme', uniforme, activar: accion === 'activar' })
    }
  }

  return (
    <div className="app-page">
      <header className="app-head">
        <div className="vl-stack">
          <nav className="vl-breadcrumb" aria-label="Ruta">
            <span>Uniformes</span>
            <span aria-hidden="true">/</span>
            <span aria-current="page">Inventario</span>
          </nav>
          <h1>Inventario de uniformes</h1>
          <p className="vl-text-body-sm">Referencias, tallas, existencias y proveedores.</p>
          <p className="vl-text-caption">RF-M6-06</p>
        </div>
        <button
          className="vl-button vl-button--primary"
          type="button"
          disabled={cargando || !hayProveedoresActivos}
          title={
            !cargando && !hayProveedoresActivos
              ? 'Registra un proveedor activo para poder crear referencias.'
              : undefined
          }
          onClick={() => setDialogo({ tipo: 'crear-uniforme' })}
        >
          Registrar referencia
        </button>
      </header>

      {!cargando && !hayProveedoresActivos && (
        <Alerta tono="warning" titulo="Falta un proveedor activo">
          <p>Antes de registrar referencias, crea un proveedor activo.</p>
          <div className="app-actions">
            <button
              className="vl-button vl-button--secondary vl-button--sm"
              type="button"
              onClick={() => setDialogo({ tipo: 'crear-proveedor' })}
            >
              Registrar proveedor
            </button>
          </div>
        </Alerta>
      )}

      {aviso && (
        <Alerta tono="success" alCerrar={() => setAviso(null)}>
          <p key={aviso.id} className="app-aviso">
            {aviso.texto}
          </p>
        </Alerta>
      )}

      {error && (
        <Alerta tono="error" titulo="No se pudo cargar el inventario">
          <p>{error}</p>
          <div className="app-actions">
            <button
              className="vl-button vl-button--secondary vl-button--sm"
              type="button"
              onClick={() => setVersion((valor) => valor + 1)}
            >
              Reintentar
            </button>
          </div>
        </Alerta>
      )}

      {cargando && !error && (
        <div className="app-esqueleto" aria-hidden="true">
          <div className="app-esqueleto__stats">
            {[0, 1, 2, 3].map((clave) => (
              <div key={clave} className="app-esqueleto__stat">
                <span className="app-esqueleto__linea app-esqueleto__linea--corta" />
                <span className="app-esqueleto__linea" />
              </div>
            ))}
          </div>
          <div className="app-esqueleto__tabla">
            {[0, 1, 2, 3, 4].map((clave) => (
              <div key={clave} className="app-esqueleto__fila">
                <span className="app-esqueleto__linea" />
                <span className="app-esqueleto__linea app-esqueleto__linea--corta" />
              </div>
            ))}
          </div>
          <span className="app-oculto" role="status">Cargando inventario…</span>
        </div>
      )}

      {!cargando && (
        <>
          <dl className="app-stats" aria-label="Resumen del inventario">
            <div className="app-stat">
              <dt>Referencias activas</dt>
              <dd>
                <span className="app-stat__valor">{activas.length}</span>
                <span className="app-stat__nota">de {listaUniformes.length} registradas</span>
              </dd>
            </div>
            <div className="app-stat">
              <dt>Unidades disponibles</dt>
              <dd>
                <span className="app-stat__valor">{unidadesDisponibles}</span>
                <span className="app-stat__nota">en referencias activas</span>
              </dd>
            </div>
            <div className={`app-stat${alertas.length > 0 ? ' app-stat--alerta' : ''}`}>
              <dt>Alertas de mínimo</dt>
              <dd>
                <span className="app-stat__valor">{alertas.length}</span>
                <span className="app-stat__nota">
                  {alertas.length === 0 ? 'sin alertas' : 'requieren reposición'}
                </span>
              </dd>
            </div>
            <div className="app-stat">
              <dt>Proveedores activos</dt>
              <dd>
                <span className="app-stat__valor">{proveedoresActivos.length}</span>
                <span className="app-stat__nota">de {listaProveedores.length} registrados</span>
              </dd>
            </div>
          </dl>

          <div className="app-cols app-cols--2">
            {alertas.length > 0 ? (
              <Alerta
                tono="warning"
                titulo={`${alertas.length} ${
                  alertas.length === 1 ? 'referencia requiere reposición' : 'referencias requieren reposición'
                }`}
              >
                <p>Están en el mínimo o por debajo. Revisa antes de confirmar ventas o préstamos.</p>
                <ul className="app-alerta-lista">
                  {alertas.slice(0, 3).map((uniforme) => (
                    <li key={uniforme.id}>
                      <span className="app-referencia">{uniforme.referencia}</span>
                      <span>
                        {' '}· {uniforme.cantidadDisponible} disponibles · mínimo{' '}
                        {uniforme.cantidadMinima}
                      </span>
                    </li>
                  ))}
                </ul>
                <div className="app-actions">
                  <button
                    className="vl-button vl-button--secondary vl-button--sm"
                    type="button"
                    onClick={verAlertas}
                  >
                    Ver referencias en mínimo
                  </button>
                  {alertas.length > 3 && (
                    <span className="vl-text-caption">+{alertas.length - 3} más</span>
                  )}
                </div>
              </Alerta>
            ) : (
              <Alerta tono="success" titulo="Stock por encima del mínimo">
                <p>Todas las referencias activas tienen existencias suficientes.</p>
              </Alerta>
            )}

            <section className="vl-card vl-stack" aria-labelledby="proveedores-titulo">
              <div className="app-panel-head">
                <div>
                  <h2 id="proveedores-titulo" className="vl-text-heading-h5">
                    Proveedores registrados
                  </h2>
                  <p className="vl-text-caption">
                    {proveedoresActivos.length} activos de {listaProveedores.length}
                  </p>
                </div>
                <button
                  className="vl-button vl-button--secondary vl-button--sm"
                  type="button"
                  onClick={() => setDialogo({ tipo: 'crear-proveedor' })}
                >
                  Registrar proveedor
                </button>
              </div>

              {listaProveedores.length === 0 ? (
                <p className="vl-text-body-sm">
                  Aún no hay proveedores. Registra uno para poder crear referencias.
                </p>
              ) : (
                <ul className="app-proveedores">
                  {listaProveedores.map((proveedor) => {
                    const referencias = contarReferencias(listaUniformes, proveedor.id)
                    return (
                      <li key={proveedor.id} className="app-proveedor">
                        <div className="app-proveedor__datos">
                          <div className="app-proveedor__linea">
                            <span className="app-proveedor__nombre">{proveedor.razonSocial}</span>
                            <Insignia
                              entidad="proveedor"
                              estado={proveedor.activo ? 'activo' : 'inactivo'}
                            />
                          </div>
                          <p className="app-proveedor__meta">
                            NIT {proveedor.nitDocumento} · {contactoProveedor(proveedor)}
                          </p>
                          <p className="vl-text-caption">
                            {referencias === 1
                              ? '1 referencia asociada'
                              : `${referencias} referencias asociadas`}
                          </p>
                        </div>
                        <div className="app-proveedor__acciones">
                          <button
                            className={`vl-button ${
                              proveedor.activo ? 'vl-button--ghost' : 'vl-button--secondary'
                            } vl-button--sm`}
                            type="button"
                            aria-label={`${proveedor.activo ? 'Desactivar' : 'Reactivar'} el proveedor ${proveedor.razonSocial}`}
                            onClick={() =>
                              setDialogo({
                                tipo: 'estado-proveedor',
                                proveedor,
                                activar: !proveedor.activo,
                              })
                            }
                          >
                            {proveedor.activo ? 'Desactivar' : 'Reactivar'}
                          </button>
                        </div>
                      </li>
                    )
                  })}
                </ul>
              )}
            </section>
          </div>

          <div className="app-filtros">
            <form
              className="vl-filter-bar"
              role="search"
              aria-label="Filtrar inventario"
              onSubmit={(evento) => evento.preventDefault()}
            >
              <Campo etiqueta="Buscar" id="filtro-inventario-buscar">
                <input
                  id="filtro-inventario-buscar"
                  className="vl-input"
                  type="search"
                  placeholder="Referencia, tipo o talla"
                  value={buscar}
                  onChange={(evento) => {
                    setBuscar(evento.target.value)
                    setPagina(1)
                  }}
                />
              </Campo>
              <Campo etiqueta="Estado de stock" id="filtro-inventario-stock">
                <select
                  id="filtro-inventario-stock"
                  className="vl-select"
                  value={filtroStock}
                  onChange={(evento) => {
                    setFiltroStock(evento.target.value as FiltroStock)
                    setPagina(1)
                  }}
                >
                  <option value="">Todos</option>
                  <option value="STOCK_NORMAL">Stock normal</option>
                  <option value="ALERTA_MINIMO">En mínimo</option>
                </select>
              </Campo>
              <Campo etiqueta="Proveedor" id="filtro-inventario-proveedor">
                <select
                  id="filtro-inventario-proveedor"
                  className="vl-select"
                  value={filtroProveedor}
                  onChange={(evento) => {
                    setFiltroProveedor(evento.target.value ? Number(evento.target.value) : '')
                    setPagina(1)
                  }}
                >
                  <option value="">Todos</option>
                  {listaProveedores.map((proveedor) => (
                    <option key={proveedor.id} value={proveedor.id}>
                      {proveedor.razonSocial}
                      {proveedor.activo ? '' : ' (inactivo)'}
                    </option>
                  ))}
                </select>
              </Campo>
              <Campo etiqueta="Estado" id="filtro-inventario-estado">
                <select
                  id="filtro-inventario-estado"
                  className="vl-select"
                  value={filtroEstado}
                  onChange={(evento) => {
                    setFiltroEstado(evento.target.value as FiltroEstado)
                    setPagina(1)
                  }}
                >
                  <option value="ACTIVO">Activas ({activasCoincidentes})</option>
                  <option value="INACTIVO">Inactivas ({inactivasCoincidentes})</option>
                  <option value="">Todas ({coincidencias.length})</option>
                </select>
              </Campo>
            </form>
            {busquedaActiva && (
              <div className="app-filtros__estado" role="status">
                <p className="vl-text-caption">
                  {filtrados.length}{' '}
                  {filtrados.length === 1 ? 'resultado' : 'resultados'}
                  {buscarAplicado ? ` para «${buscarAplicado}»` : ''}.
                </p>
                <button
                  className="vl-button vl-button--ghost vl-button--sm"
                  type="button"
                  onClick={limpiarFiltros}
                >
                  Limpiar filtros
                </button>
              </div>
            )}
          </div>

          {filtrados.length === 0 ? (
            <div className="vl-card vl-stack">
              <p className="vl-text-heading-h5">
                {listaUniformes.length === 0
                  ? 'Aún no hay referencias registradas'
                  : 'No hay referencias con esos filtros'}
              </p>
              <p className="vl-text-body-sm">
                {listaUniformes.length === 0
                  ? 'Registra la primera referencia para empezar a controlar existencias y proveedores.'
                  : filtroEstado === 'ACTIVO' && inactivas > 0 && !buscarAplicado && !filtroStock && filtroProveedor === ''
                    ? `Solo hay ${inactivas} ${inactivas === 1 ? 'referencia inactiva' : 'referencias inactivas'}. Cambia el estado para consultarlas.`
                    : 'Cambia los filtros o limpia la búsqueda para ver referencias.'}
              </p>
              <div className="app-actions">
                {busquedaActiva && (
                  <button
                    className="vl-button vl-button--secondary vl-button--sm"
                    type="button"
                    onClick={limpiarFiltros}
                  >
                    Limpiar filtros
                  </button>
                )}
                {listaUniformes.length > 0 &&
                  filtroEstado === 'ACTIVO' &&
                  inactivas > 0 &&
                  !buscarAplicado &&
                  !filtroStock &&
                  filtroProveedor === '' && (
                    <button
                      className="vl-button vl-button--secondary vl-button--sm"
                      type="button"
                      onClick={() => {
                        setFiltroEstado('INACTIVO')
                        setPagina(1)
                      }}
                    >
                      Ver inactivas ({inactivas})
                    </button>
                  )}
                {listaUniformes.length === 0 && hayProveedoresActivos && (
                  <button
                    className="vl-button vl-button--primary vl-button--sm"
                    type="button"
                    onClick={() => setDialogo({ tipo: 'crear-uniforme' })}
                  >
                    Registrar referencia
                  </button>
                )}
              </div>
            </div>
          ) : (
            <>
              <div
                className="vl-table-wrap"
                ref={tablaRef}
                role="region"
                aria-label="Resultados del inventario"
                tabIndex={-1}
              >
                <table className="vl-table app-tabla-inventario">
                  <caption className="app-oculto">Inventario de uniformes</caption>
                  <thead>
                    <tr>
                      <th>Referencia</th>
                      <th>Tipo</th>
                      <th>Talla</th>
                      <th>Proveedor</th>
                      <th className="vl-num">Precio</th>
                      <th className="vl-num">Stock</th>
                      <th>Estado</th>
                      <th>
                        <span className="app-oculto">Acciones</span>
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {visibles.map((uniforme) => {
                      const enMinimo = uniforme.estadoStock === 'ALERTA_MINIMO'
                      return (
                        <tr key={uniforme.id}>
                          <td data-label="Referencia">
                            <span className="app-producto">
                              {uniforme.fotoUrl ? (
                                <img
                                  className="app-producto__foto"
                                  src={uniforme.fotoUrl}
                                  alt={`Foto de ${uniforme.referencia}`}
                                />
                              ) : (
                                <span className="app-producto__sin-foto" aria-label="Sin fotografía">
                                  Sin foto
                                </span>
                              )}
                              <span className="app-referencia">{uniforme.referencia}</span>
                            </span>
                          </td>
                          <td data-label="Tipo">{textoTipoUniforme(uniforme.tipo)}</td>
                          <td data-label="Talla">{uniforme.talla}</td>
                          <td data-label="Proveedor">
                            <span className="app-celda-apilada">
                              {uniforme.proveedor.razonSocial}
                              {!uniforme.proveedor.activo && (
                                <span className="vl-text-caption">Proveedor inactivo</span>
                              )}
                            </span>
                          </td>
                          <td data-label="Precio" className="vl-num">
                            <span className="app-celda-apilada">
                              <span>{formatoCop(uniforme.precioVenta)}</span>
                              <span className="vl-text-caption">Costo {formatoCop(uniforme.costo)}</span>
                            </span>
                          </td>
                          <td data-label="Stock" className="vl-num">
                            <span className="app-celda-apilada">
                              <span className={enMinimo ? 'app-stock-bajo' : undefined}>
                                {uniforme.cantidadDisponible}{' '}
                                <span className="app-stock-meta">/ mín. {uniforme.cantidadMinima}</span>
                              </span>
                              {enMinimo && (
                                <span className="vl-text-caption">Bajo mínimo</span>
                              )}
                            </span>
                          </td>
                          <td data-label="Estado">
                            <Insignia
                              entidad="uniforme"
                              estado={estadoInsigniaUniforme(uniforme)}
                            />
                          </td>
                          <td data-label="Acciones">
                            <MenuAcciones uniforme={uniforme} alElegir={elegirAccion} />
                          </td>
                        </tr>
                      )
                    })}
                  </tbody>
                </table>
              </div>

              <div className="app-table-footer">
                <p className="vl-text-caption" role="status">
                  Mostrando {inicio + 1}–{Math.min(inicio + POR_PAGINA, filtrados.length)} de{' '}
                  {filtrados.length} referencias
                </p>
                <div className="app-pagination">
                  <button
                    className="vl-button vl-button--secondary vl-button--sm"
                    type="button"
                    disabled={paginaActual === 1}
                    onClick={() => setPagina((valor) => Math.max(1, valor - 1))}
                  >
                    Anterior
                  </button>
                  <span className="app-pagination__estado">
                    Página {paginaActual} de {totalPaginas}
                  </span>
                  <button
                    className="vl-button vl-button--secondary vl-button--sm"
                    type="button"
                    disabled={paginaActual === totalPaginas}
                    onClick={() => setPagina((valor) => Math.min(totalPaginas, valor + 1))}
                  >
                    Siguiente
                  </button>
                </div>
              </div>
            </>
          )}

          <details className="app-detalles">
            <summary>Reglas del inventario</summary>
            <div className="app-detalles__contenido">
              <p>
                Cantidades y precios no admiten valores negativos. La referencia es única y la
                combinación de tipo, talla y proveedor también. Las referencias con movimientos no
                se eliminan físicamente: se desactivan y conservan su historial.
              </p>
            </div>
          </details>
        </>
      )}

      {dialogo?.tipo === 'ajustar-stock' && (
        <DialogoAjustarStock
          uniforme={dialogo.uniforme}
          alCerrar={cerrar}
          alGuardar={(actualizado) =>
            recargar(
              `Se ajustó el stock de ${actualizado.referencia}; disponible: ${actualizado.cantidadDisponible}.`,
            )
          }
        />
      )}
      {dialogo?.tipo === 'movimientos' && (
        <DialogoMovimientos uniforme={dialogo.uniforme} alCerrar={cerrar} />
      )}

      {dialogo?.tipo === 'crear-uniforme' && (
        <DialogoUniforme
          uniforme={null}
          uniformes={listaUniformes}
          proveedores={listaProveedores}
          alCerrar={cerrar}
          alGuardar={(creado) => recargar(`Se registró la referencia ${creado.referencia}.`)}
        />
      )}

      {dialogo?.tipo === 'editar-uniforme' && (
        <DialogoUniforme
          uniforme={dialogo.uniforme}
          uniformes={listaUniformes}
          proveedores={listaProveedores}
          alCerrar={cerrar}
          alGuardar={(editado) => recargar(`Se guardaron los cambios de ${editado.referencia}.`)}
        />
      )}

      {dialogo?.tipo === 'crear-proveedor' && (
        <DialogoProveedor
          proveedores={listaProveedores}
          alCerrar={cerrar}
          alGuardar={(creado) => recargar(cerrarFrase(`Se registró el proveedor ${creado.razonSocial}`))}
        />
      )}

      {dialogo?.tipo === 'estado-uniforme' && (
        <DialogoEstadoUniforme
          uniforme={dialogo.uniforme}
          activar={dialogo.activar}
          alCerrar={cerrar}
          alGuardar={(actualizado) =>
            recargar(
              actualizado.activo
                ? `La referencia ${actualizado.referencia} quedó activa.`
                : `La referencia ${actualizado.referencia} quedó inactiva; su historial se conserva.`,
            )
          }
        />
      )}

      {dialogo?.tipo === 'estado-proveedor' && (
        <DialogoEstadoProveedor
          proveedor={dialogo.proveedor}
          referencias={contarReferencias(listaUniformes, dialogo.proveedor.id)}
          activar={dialogo.activar}
          alCerrar={cerrar}
          alGuardar={(actualizado) =>
            recargar(
              actualizado.activo
                ? cerrarFrase(`El proveedor ${actualizado.razonSocial} quedó activo`)
                : cerrarFrase(
                    `El proveedor ${actualizado.razonSocial} quedó inactivo; sus referencias conservan el vínculo`,
                  ),
            )
          }
        />
      )}
    </div>
  )
}

/** Acciones por fila: botón que abre un desplegable con las acciones disponibles. */
function MenuAcciones({
  uniforme,
  alElegir,
}: {
  uniforme: UniformeInventario
  alElegir: (uniforme: UniformeInventario, accion: Accion) => void
}) {
  const [abierto, setAbierto] = useState(false)
  const contenedor = useRef<HTMLSpanElement>(null)
  const disparador = useRef<HTMLButtonElement>(null)
  const primerItem = useRef<HTMLButtonElement>(null)

  useEffect(() => {
    if (!abierto) return
    primerItem.current?.focus()
    const cerrarFuera = (evento: MouseEvent) => {
      if (!contenedor.current?.contains(evento.target as Node)) setAbierto(false)
    }
    const cerrarConEscape = (evento: KeyboardEvent) => {
      if (evento.key !== 'Escape') return
      evento.preventDefault()
      setAbierto(false)
      disparador.current?.focus()
    }
    document.addEventListener('mousedown', cerrarFuera)
    document.addEventListener('keydown', cerrarConEscape)
    return () => {
      document.removeEventListener('mousedown', cerrarFuera)
      document.removeEventListener('keydown', cerrarConEscape)
    }
  }, [abierto])

  const acciones: { id: Accion; texto: string }[] = [
    { id: 'editar', texto: 'Consultar / editar' },
    ...(uniforme.activo ? [{ id: 'ajustar-stock' as Accion, texto: 'Ajustar stock' }] : []),
    { id: 'movimientos', texto: 'Consultar movimientos' },
    uniforme.activo
      ? { id: 'desactivar', texto: 'Desactivar' }
      : { id: 'activar', texto: 'Reactivar' },
  ]
  const idMenu = `acciones-uniforme-${uniforme.id}`

  return (
    <span
      className="app-row-menu"
      ref={contenedor}
      onBlur={(evento) => {
        const siguiente = evento.relatedTarget as Node | null
        if (!contenedor.current?.contains(siguiente) || siguiente === disparador.current) {
          setAbierto(false)
        }
      }}
    >
      <button
        ref={disparador}
        className="vl-icon-button"
        type="button"
        aria-label={`Acciones de la referencia ${uniforme.referencia}`}
        aria-expanded={abierto}
        aria-controls={idMenu}
        onClick={() => setAbierto((valor) => !valor)}
      >
        <Icono nombre="mas" />
      </button>
      <div id={idMenu} className="vl-menu__list app-menu" hidden={!abierto}>
        {acciones.map((accion, indice) => (
          <button
            key={accion.id}
            ref={indice === 0 ? primerItem : undefined}
            className="vl-button vl-button--ghost vl-button--sm"
            type="button"
            onClick={() => {
              setAbierto(false)
              alElegir(uniforme, accion.id)
            }}
          >
            {accion.texto}
          </button>
        ))}
      </div>
    </span>
  )
}
