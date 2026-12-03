-- Migración M3 · 2026-11-30 · Pista y aforo físico máximo en tabla `sede` (DEP-G4-01 / HU-3.1)
-- Aplica sobre una base ya creada los campos necesarios para validar el límite físico
-- de patinadores por pista al configurar grupos y evitar solapamientos en M3.
-- Uso (desde code/backend):
--   psql -h localhost -U patinaje -d patinaje -f db/migraciones/2026-11-30-m3-sede-pista-aforo.sql

BEGIN;

ALTER TABLE sede
  ADD COLUMN IF NOT EXISTS pista TEXT NOT NULL DEFAULT 'Pista principal';

ALTER TABLE sede
  ADD COLUMN IF NOT EXISTS aforo_maximo_fisico SMALLINT NOT NULL DEFAULT 25;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'sede_aforo_maximo_fisico_check'
  ) THEN
    ALTER TABLE sede
      ADD CONSTRAINT sede_aforo_maximo_fisico_check CHECK (aforo_maximo_fisico > 0);
  END IF;
END;
$$;

COMMIT;
