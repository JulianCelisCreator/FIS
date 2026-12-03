-- Migración M3 · 2026-11-30 · Permisos oficiales de M3 por rol y sedes base del club
-- Registra los permisos del Módulo 3 en `permiso` y `rol_permiso` (HU-M1-07)
-- e inserta las sedes/pistas iniciales en `sede` de forma idempotente.
-- Uso (desde code/backend):
--   psql -h localhost -U patinaje -d patinaje -f db/migraciones/2026-11-30-m3-permisos-y-sedes.sql

BEGIN;

INSERT INTO permiso (codigo, modulo, descripcion) VALUES
  ('M3_GRUPO_GESTIONAR',      'M3', 'Crear, editar, desactivar grupos y asignar profesores (HU-3.1, HU-3.2)'),
  ('M3_HORARIO_GESTIONAR',    'M3', 'Programar, reprogramar y anular horarios y eventos globales (HU-3.3, HU-3.5)'),
  ('M3_GRUPO_CAMBIAR',        'M3', 'Seleccionar o cambiar de grupo de entrenamiento (HU-3.4)'),
  ('M3_CALENDARIO_CONSULTAR', 'M3', 'Consultar el calendario consolidado según rol (HU-3.5)')
ON CONFLICT (codigo) DO NOTHING;

-- Administrador: todos los permisos de M3
INSERT INTO rol_permiso (rol_id, permiso_id)
SELECT r.id, p.id
FROM rol r
JOIN permiso p ON p.modulo = 'M3'
WHERE r.codigo = 'ADMINISTRADOR'
ON CONFLICT DO NOTHING;

-- Profesor: consulta su calendario y agenda asignada
INSERT INTO rol_permiso (rol_id, permiso_id)
SELECT r.id, p.id
FROM rol r
JOIN permiso p ON p.codigo = 'M3_CALENDARIO_CONSULTAR'
WHERE r.codigo = 'PROFESOR'
ON CONFLICT DO NOTHING;

-- Acudiente y Patinador: cambio/selección de grupo y consulta de calendario
INSERT INTO rol_permiso (rol_id, permiso_id)
SELECT r.id, p.id
FROM rol r
JOIN permiso p ON p.codigo IN ('M3_GRUPO_CAMBIAR', 'M3_CALENDARIO_CONSULTAR')
WHERE r.codigo IN ('ACUDIENTE', 'PATINADOR')
ON CONFLICT DO NOTHING;

-- Sedes y pistas base del club (compatibles con la migración de pista y aforo_maximo_fisico)
INSERT INTO sede (nombre, pista, aforo_maximo_fisico, direccion, ciudad, activa) VALUES
  ('Norte',      'Pista 1 · Norte',                25, 'Calle 170 # 45-20',  'Bogotá', true),
  ('Sur',        'Pista 2 · Sur',                  20, 'Av. Boyacá # 24S',   'Bogotá', true),
  ('El Salitre', 'Pista Principal - El Salitre',   30, 'Calle 63 # 68-95',   'Bogotá', true)
ON CONFLICT (nombre) DO NOTHING;

COMMIT;
