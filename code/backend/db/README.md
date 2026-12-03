# Base de datos

DDL de la base de datos de la plataforma (PostgreSQL 17), común a todos los módulos. Cubre los 77 RF de [`docs/REQUIREMENTS.md`](../../../docs/REQUIREMENTS.md); los campos salen de los wireframes de cada grupo.

| Archivo | Contenido |
| --- | --- |
| `schema.sql` | Todo el DDL: tablas, restricciones, índices, vistas, comentarios y catálogos semilla. |
| `compose.yaml` | Contenedor de PostgreSQL que carga `schema.sql` al crearse. |
| `datos-demo.sql` | Datos de demostración con los nombres de los wireframes (M1, M5; opcional, se cargan a mano). |
| `datos-demo-m2-m3.sql` | Profesor, grupo y matrículas demo para probar el roster/evaluaciones de M2 con las relaciones persistidas de M3. Requiere `datos-demo.sql`, catálogos M2 y sedes M3. |
| `m2-permisos.sql` | Permisos y asignaciones por rol del módulo M2 (ejecutar después de `schema.sql`). |
| `m2-permisos-seguimiento.sql` | Permisos del seguimiento deportivo M2 (ejecutar después de `m2-permisos.sql`). |
| `m4-permisos.sql` | Permisos y asignaciones por rol del módulo M4 (ejecutar después de `schema.sql`). |
| `datos-demo-m6.sql` | Datos de demostración de M6 (personal, proveedores, inventario, ventas con devoluciones y préstamos). Requiere `datos-demo.sql`. |
| `migraciones/` | Scripts para aplicar cambios de `schema.sql` a una base ya creada sin borrar datos (`psql … -f db/migraciones/<archivo>.sql`). Una base nueva no los necesita. La migración `2026-11-19-m6-foto-uniforme.sql` agrega la foto de inventario. `2026-11-19-m6-ventas-formato-actual.sql` actualiza el formato anterior de ventas solo si no existen ventas; de lo contrario, requiere conciliación manual. `2026-11-23-m5-reglas-del-cliente.sql` aplica las reglas de pago de la reunión con el cliente (día límite 5, recargos por mora, clase de valoración y cancelación por no pago). 
`2026-11-25-m1-poliza-archivo.sql` agrega los metadatos del adjunto de la póliza y alinea `v_perfil_patinador` con M4-07 (HU-M1-10). |

## Levantar la base

Para probar el enlace «Ver póliza» con los datos demo de HU-M1-10, copia un PDF de prueba a `uploads/polizas/demo-poliza-882341.pdf` (o a la ruta que indique `POLIZAS_DIR`). El nombre guardado en `poliza.archivo_url` es una clave privada, no una URL pública; sin el archivo físico el endpoint responde un error claro.

Requisito: Docker. Desde `code/backend`:

```bash
docker compose -f db/compose.yaml up -d --wait
```

| Parámetro | Valor por defecto | Variable para cambiarlo |
| --- | --- | --- |
| Host y puerto | `localhost:5432` | `DB_PORT` |
| Base de datos | `patinaje` | `DB_NAME` |
| Usuario | `patinaje` | `DB_USER` |
| Contraseña | `patinaje_dev` | `DB_PASSWORD` |

Las credenciales son solo para desarrollo local. Para cambiarlas, defínelas en `code/backend/.env` (copia de `.env.example`; git la ignora) y levanta el contenedor con `docker compose --env-file .env -f db/compose.yaml up -d`: así la API y el contenedor usan los mismos valores.

```bash
psql -h localhost -U patinaje -d patinaje   # conectarse
\dt+                                        # tablas con su comentario [Mx]
docker compose -f db/compose.yaml down      # detener (conserva los datos)
docker compose -f db/compose.yaml down -v   # borrar los datos y recrear desde cero
```

Para cargar los datos de demostración sobre una base recién creada:

```bash
docker exec -i patinaje-db psql -U patinaje -d patinaje < db/datos-demo.sql
# Opcional, después del anterior: datos del módulo 6
docker exec -i patinaje-db psql -U patinaje -d patinaje < db/datos-demo-m6.sql
```

Los usuarios de demostración ingresan en `/app/` con su correo y la contraseña `Velora2026`. Si cargaste los datos antes de que existiera el inicio de sesión (contraseña `demo`), actualízalos sin recrear la base copiando el hash de `clave_demo` de `datos-demo.sql`:

```sql
UPDATE usuario SET contrasena_hash = '<hash de clave_demo>' WHERE contrasena_hash = 'demo';
```

PostgreSQL ejecuta `schema.sql` **solo cuando el volumen está vacío**. Si el archivo cambia, hay que recrear la base con `down -v` y volver a levantarla.

Cambios del esquema que se pueden aplicar sin recrear la base:

```sql
-- HU-M1-09: versión del texto de la autorización del acudiente que se aceptó.
ALTER TABLE autorizacion_acudiente ADD COLUMN IF NOT EXISTS version_texto TEXT NOT NULL DEFAULT 'v1';
```

## Permisos del Módulo M4

Después de levantar una base nueva, ejecutar una vez:

```bash
psql -h localhost -U patinaje -d patinaje -f db/m4-permisos.sql
```

El script es idempotente y agrega los permisos M4 a `permiso` y `rol_permiso`. No recrea tablas ni altera los datos existentes.

## Permisos del Módulo M2

Después de levantar una base nueva, ejecutar una vez:

```bash
psql -h localhost -U patinaje -d patinaje -f db/m2-permisos.sql
```

El script es idempotente y agrega permisos M2 para administrar patinadores y niveles, y para consultar el nivel propio o de perfiles vinculados.

## Permisos del seguimiento deportivo M2

Después de aplicar `m2-permisos.sql`, ejecutar una vez:

```bash
psql -h localhost -U patinaje -d patinaje -f db/m2-permisos-seguimiento.sql
```

El script es idempotente y agrega los permisos de categorías, asignaciones, evaluaciones, habilidades, observaciones e historial para los roles correspondientes.

## Integración demo M2 + M3

En una base nueva, carga `datos-demo.sql` una sola vez. Luego aplica las migraciones necesarias de M3 (incluida `2026-11-30-m3-sede-pista-aforo.sql` si la base no tiene esas columnas), `2026-11-30-m3-permisos-y-sedes.sql` y los permisos M2:

```bash
psql -h localhost -U patinaje -d patinaje -f db/migraciones/2026-11-30-m3-sede-pista-aforo.sql
psql -h localhost -U patinaje -d patinaje -f db/migraciones/2026-11-30-m3-permisos-y-sedes.sql
psql -h localhost -U patinaje -d patinaje -f db/m2-permisos.sql
psql -h localhost -U patinaje -d patinaje -f db/m2-permisos-seguimiento.sql
psql -h localhost -U patinaje -d patinaje -f db/datos-demo.sql
psql -h localhost -U patinaje -d patinaje -f db/datos-demo-m2-m3.sql
```

En una base nueva, ejecuta `datos-demo.sql` antes de `datos-demo-m2-m3.sql`. En una base que ya tiene los usuarios y patinadores demo, no vuelvas a ejecutar `datos-demo.sql`; aplica solo las migraciones/permisos pendientes y el fixture M2/M3.

`datos-demo-m2-m3.sql` es transaccional e idempotente. Crea `profesor.demo@escuela.com` usando el hash actual de la cuenta demo de Andrea (en una base recién cargada, la contraseña es `Velora2026`), una ficha laboral M6, el grupo «Demo M2 - seguimiento deportivo» y relaciones activas con los cinco patinadores de `datos-demo.sql`. Solo inicializa los catálogos M2 si están vacíos; aborta de forma segura si hay catálogos solo inactivos, falta una sede o patinadores demo, o alguno ya pertenece a otro grupo.

## Convenciones

- Nombres en español, `snake_case`, sin tildes ni `ñ`, tablas en singular. Llave primaria `id` y foráneas `<tabla>_id`.
- Estados en `TEXT` con `CHECK` y valores en mayúsculas (`PENDIENTE`, `AL_DIA`). La interfaz los muestra con el texto del catálogo de estados.
- Moneda en COP con `NUMERIC(14,2)`. Tiempos de competencia en milisegundos (`tiempo_ms`); la interfaz los formatea como `MM:SS.mmm`.
- **Sin borrado físico.** Se usan estados (`DESACTIVADA`, `ANULADO`), `activo` o fechas de cierre (`hasta`, `fecha_fin`). Las historias (nivel, categoría, grupo, plan) guardan una fila por periodo; la fila con fin `NULL` es la actual.
- Todo lo derivado es una **vista** y no una columna: así no se desincroniza.
- Cada tabla tiene un `COMMENT` que empieza por su módulo (`[M5]`) y cita los RF que cubre.
- `actualizado_en` se actualiza solo, con un trigger.

## Tablas por módulo

| Módulo | Tablas | Vistas |
| --- | --- | --- |
| Transversal | `parametro_sistema`, `auditoria`, `notificacion` | |
| M1 · Usuarios y Acceso | `rol`, `permiso`, `rol_permiso`, `usuario`, `usuario_rol`, `token_usuario`, `sesion`, `acudiente_patinador`¹, `autorizacion_acudiente`, `poliza` | `v_perfil_patinador` |
| M2 · Gestión deportiva | `nivel`, `categoria`, `patinador`, `patinador_nivel`, `patinador_categoria`, `evaluacion_nivel`, `habilidad`, `patinador_habilidad`, `observacion_desempeno`, `propuesta_cambio_categoria` | |
| M3 · Grupos y horarios | `sede`, `grupo`, `grupo_profesor`, `horario`, `patinador_grupo`, `evento_calendario` | `v_ocupacion_grupo` |
| M4 · Competencias | `competencia`, `prueba`, `prueba_categoria`, `preseleccion`, `sancion`, `inscripcion`, `inscripcion_validacion`, `resultado`, `correccion_resultado` | `v_record_personal` |
| M5 · Planes y pagos | `plan`, `tarifa`, `asignacion_plan`, `cobro`, `pago`, `pago_cobro`, `comprobante` | `v_tarifa_vigente`, `v_saldo_cobro`, `v_estado_cartera` |
| M6 · Administración | `personal`, `proveedor`, `uniforme`, `venta_uniforme`, `venta_detalle`, `prestamo_uniforme`, `movimiento_inventario` | `v_stock_uniforme`, `v_prestamo_uniforme` |

¹ M1-11 y M2-04 describen la misma relación; hay una sola tabla.

### Relaciones entre módulos

- `usuario` (M1) es la cuenta de todos los actores. `patinador` (M2) es la ficha deportiva y puede tener cuenta propia (`usuario_id`). El acudiente es un `usuario` con rol `ACUDIENTE` vinculado en `acudiente_patinador`.
- M4 valida las inscripciones con vistas de otros módulos: póliza y autorización con `v_perfil_patinador` (M1) y cartera con `v_estado_cartera` (M5). El resultado de cada validación queda en `inscripcion_validacion`.
- M6 registra el detalle de la venta de uniformes; el dinero entra a M5 como un `cobro` con concepto `VENTA_UNIFORME`, que se paga y genera comprobante igual que cualquier otro.
- `personal` (M6) guarda los datos laborales; las credenciales y los roles siguen en `usuario` y `usuario_rol` (M1).

## Reglas que garantiza la base

Las cumple la base aunque el backend se equivoque:

- Correo de usuario único sin distinguir mayúsculas; documento único por tipo.
- Un solo nivel, categoría, grupo y plan activo por patinador.
- No se genera dos veces la mensualidad del mismo mes para la misma asignación, así que el proceso del día 1 se puede reintentar.
- Un pago no puede tener fecha posterior a su registro. Exige referencia si no es en efectivo. Para anularlo exige usuario, fecha y motivo.
- El plan de día único se cobra por sesión; los demás son mensuales con día límite de pago.
- Las inscripciones cierran antes de la competencia, y una prueba no se repite en la misma competencia.
- Los tiempos son positivos, o la prueba se marca «No finalizó».
- El stock de uniformes nunca queda negativo.

Lo que depende de varias filas o del rol (aforo lleno, que un menor no se asigne un plan solo, que el Contador no anule pagos) lo valida el backend. Los permisos por rol están en `rol_permiso`.

## Supuestos para confirmar con cada grupo

| Grupo | Supuesto |
| --- | --- |
| M1 | La autenticación usa refresh tokens guardados en `sesion`. Como la revisión de la póliza por el Fisioterapeuta no tiene RF propio, la póliza registrada por Acudiente/Administrador queda `APROBADA` para que M4-07 la valide; los campos `revisada_*` quedan listos si se confirma el flujo. Tipos de adjunto: PDF/JPG/PNG hasta 5 MB; se guarda fuera del directorio público y se sirve por una ruta autenticada. |
| M2 | Valores de `evaluacion_nivel.resultado` (`APROBADO`, `EN_PROCESO`, `NO_APROBADO`). Las categorías tienen género, porque M4-03 las usa. |
| M3 | Un patinador está en un solo grupo a la vez. `evento_calendario` cubre lo que no son horarios ni competencias. |
| M4 | Lista de modalidades de `prueba`. Los puntos del ranking se guardan en `resultado.puntos` con una regla que define el grupo. `sancion` no tiene RF propio. |
| M5 | Medios de pago: efectivo, transferencia y consignación. La matrícula y los gastos administrativos son cobros. |
| M6 | La venta de uniformes se cobra a través de M5. Valores de `cargo` en `personal`. |

Para cambiar el esquema, abran un PR que modifique `schema.sql` y avisen al grupo dueño de la tabla (el prefijo `[Mx]` de su comentario). Cuando el backend adopte un ORM, este archivo será la línea base de la primera migración.
