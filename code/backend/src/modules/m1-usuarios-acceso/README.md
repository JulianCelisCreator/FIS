# M1 · Usuarios y Acceso

Backend de identidad, vinculación, autorización y póliza médica de los patinadores. Usa las tablas y vistas ya definidas en `db/schema.sql`.

## Historias implementadas

| Historia | Alcance | Tablas / vistas |
| --- | --- | --- |
| HU-M1-02/03/04/05/06/07/08 | Registro, sesión, cuentas y roles | `usuario`, `sesion`, `rol`, `rol_permiso` |
| HU-M1-09 | Autorización del acudiente para menores | `autorizacion_acudiente`, `v_perfil_patinador` |
| HU-M1-10 | Registro y consulta de la póliza médica (Acudiente del menor o Administrador) | `poliza`, `v_perfil_patinador`, `auditoria` |
| HU-M1-11 | Vinculación de acudientes y patinadores | `acudiente_patinador` |
| HU-M1-12 | Activación de profesores en primer ingreso | `usuario`, `sesion` |

## HU-M1-10 · Gestión de póliza del patinador

### Endpoints

Base: `/m1/polizas`. Todas las rutas exigen sesión válida (`AutenticacionGuard`) y aplican privacidad M1: el Administrador ve a todos; el Acudiente solo a los patinadores vinculados a su cuenta. Un tercero recibe `403`.

| Método | Ruta | Uso |
| --- | --- | --- |
| `GET` | `/m1/polizas/:patinadorId` | Póliza actual, historial, `puedeRegistrar` y datos del perfil (`tienePolizaVigente`, `estado`) |
| `POST` | `/m1/polizas/:patinadorId` | Registra una póliza nueva (multipart; conserva el historial) |
| `GET` | `/m1/polizas/:patinadorId/archivo/:polizaId` | Descarga autenticada del adjunto privado |

`POST` envía `multipart/form-data` con los campos `aseguradora`, `numeroPoliza`, `vigenteDesde`, `vigenteHasta` (`AAAA-MM-DD`) y `archivo`. No se fija `Content-Type` a mano: el navegador agrega el boundary.

### Criterios de aceptación

- **CA-01:** el adjunto se guarda con nombre aleatorio fuera del directorio público; `poliza.archivo_url` guarda solo la clave privada. Se envía una copia del archivo original, sin nombre de ruta.
- **CA-02:** se validan fechas reales del calendario y que `vigenteHasta >= vigenteDesde` (tanto en el navegador como en el backend; la BD también tiene un `CHECK`).
- **CA-03:** el estado (`VIGENTE`, `VENCIDA`, `PENDIENTE`) se calcula al consultar con `hoyEnClub()` (`America/Bogota`). No hay job ni columna de estado.
- **CA-04:** `v_perfil_patinador` solo considera vigente una póliza `APROBADA` dentro de la vigencia. Sin ella, el perfil del menor sigue `BLOQUEADO` y M4-07 rechaza la inscripción.
- **CA-05:** se aceptan PDF, JPG y PNG de hasta 5 MB. Se valida el MIME declarado y la firma de los primeros bytes. El motivo se devuelve en español tanto al adjuntar (frontend) como en la frontera del API (backend).

### Decisiones y supuestos

- Solo se registran pólizas de **patinadores menores activos y con acudiente**. Los mayores no requieren póliza.
- «Reemplazar póliza» inserta una fila nueva: no hay borrado físico y el historial queda visible en la Card.
- No hay flujo de revisión del Fisioterapeuta con RF propio (REQUIREMENTS §7.4). La póliza registrada queda `APROBADA` para que M4-07 pueda validarla; los campos `revisada_por`, `revisada_en` y `motivo_rechazo` quedan listos si se confirma el flujo.
- Tipos y tamaño máximo del adjunto son un supuesto documentado (el HU los dejaba `[Por definir]`): PDF/JPG/PNG, 5 MB.
- Los archivos se guardan en `POLIZAS_DIR` o, por defecto, en `uploads/polizas` (excluido de git con `.gitignore`). Se sirven por la ruta autenticada, nunca como estáticos.
- Cada registro emite una entrada de `auditoria` (`REGISTRAR_POLIZA`). Si falla la transacción, se elimina el archivo recién guardado.

## HU-M1-12 · Activación de la cuenta de Profesor

### Flujo

1. El Administrador crea la cuenta con `POST /m1/cuentas` (HU-M1-01): queda `POR_REGISTRAR` y recibe una contraseña temporal aleatoria, mostrada una sola vez.
2. El Profesor ingresa con `POST /m1/acceso/ingreso`. La respuesta trae `estado: "POR_REGISTRAR"` y `debeCambiarContrasena: true`; la sesión solo sirve para la activación.
3. `GET /sesion` también acepta esa sesión pendiente para que la pantalla «Crea tu contraseña» sobreviva a una recarga. En este estado el `AppShell` no muestra navegación de gestión.
4. El Profesor envía `POST /m1/acceso/activar` con `contrasena` y `confirmarContrasena`. La API aplica la política de HU-M1-08, reemplaza el hash, marca `estado = ACTIVA` y `activado_en = now()` en una sola transacción, cierra las demás sesiones abiertas con la temporal (conserva la actual), registra la auditoría y devuelve la sesión habilitada.
5. En ingresos posteriores la cuenta ya es `ACTIVA`: no se pide de nuevo el cambio ni se repite la activación.

| Método | Ruta | Uso |
| --- | --- | --- |
| `POST` | `/m1/acceso/activar` | Cambia la contraseña temporal y activa la cuenta (`AutenticacionPendienteGuard`) |

### Criterios de aceptación

- **CA-01:** mientras el estado sea `POR_REGISTRAR`, `AutenticacionGuard` (el de todas las rutas de gestión) rechaza la sesión; solo `GET /sesion` y `POST /m1/acceso/activar` la aceptan.
- **CA-02:** el primer ingreso con la contraseña temporal abre la pantalla de creación de contraseña.
- **CA-03:** el cambio de contraseña y el paso a `ACTIVA` son atómicos. Si algo falla, no queda una cuenta activa con la contraseña temporal.
- **CA-04:** una cuenta ya `ACTIVA` vuelve al ingreso normal; `activar` responde `409` si se intenta repetir.
- **CA-05:** el listado de Usuarios muestra «Por registrar» (neutral) y «Cuenta activa» (success) para los Profesores.
- **CA-06:** el hash de la temporal se reemplaza; si el Profesor intenta reutilizarla como nueva contraseña, se rechaza. Además, se cierran las demás sesiones abiertas con la temporal para que no sigan habilitadas tras la activación.

### Decisiones y supuestos

- La marca de «debe cambiar contraseña» es el estado `POR_REGISTRAR`; no se agrega una columna nueva. Al activar, el estado pasa a `ACTIVA`.
- Solo las cuentas con rol `PROFESOR` usan este flujo. Los demás roles creados por el Administrador siguen esperando la habilitación desde HU-M1-05.
- La política de contraseña reutiliza `utils/politica-contrasena.ts` de HU-M1-08: mínimo 8 caracteres, máximo 128, con al menos una mayúscula, una minúscula y un número. Debe ser distinta a la temporal y coincidir con la confirmación.
- El cierre de las demás sesiones reutiliza `SesionesRepository.cerrarDeUsuario` de HU-M1-08, con el mismo criterio: la sesión desde la que se activa sigue abierta.
- La vigencia de la contraseña temporal quedó `[Por definir]` en el requisito; por ahora no vence por tiempo. Mientras no se active, la cuenta no puede usar funciones de gestión.
- La activación queda en `auditoria` con acción `ACTIVAR` y el estado anterior, sin guardar la contraseña.

### Pruebas

```bash
cd code/backend
pnpm test
```

Cubren cálculo de vigencia, validación de fechas y archivos, control de acceso, registro con auditoría, limpieza ante duplicados y descarga segura.
