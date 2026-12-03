-- Migración M1: póliza médica global de la escuela (HU-M1-10).
-- Uso (desde code/backend):
--   psql -h localhost -p 5432 -U patinaje -d patinaje -f db/migraciones/2026-12-02-m1-poliza-escuela.sql
-- Una base nueva no la necesita: schema.sql ya incluye estos cambios.

CREATE TABLE IF NOT EXISTS poliza_escuela (
  id             BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  aseguradora    TEXT NOT NULL,
  numero_poliza  TEXT NOT NULL,
  vigente_desde  DATE NOT NULL,
  vigente_hasta  DATE NOT NULL,
  archivo_url    TEXT,
  archivo_nombre TEXT,
  archivo_tipo   TEXT,
  archivo_tamano INTEGER CHECK (archivo_tamano IS NULL OR archivo_tamano > 0),
  registrado_por BIGINT REFERENCES usuario(id),
  creado_en      TIMESTAMPTZ NOT NULL DEFAULT now(),
  CHECK (vigente_hasta >= vigente_desde)
);

CREATE INDEX IF NOT EXISTS poliza_escuela_vigencia_idx
  ON poliza_escuela (vigente_hasta DESC, creado_en DESC);

COMMENT ON TABLE poliza_escuela IS
  '[M1] Póliza médica global de la escuela (M1-10). Cubre a los patinadores que no tengan una póliza personal vigente; registrarla actualiza el estado de todos los estudiantes de la escuela. Se conserva el historial.';

CREATE OR REPLACE VIEW v_perfil_patinador AS
SELECT pt.id AS patinador_id,
       date_part('year', age(current_date, pt.fecha_nacimiento))::int AS edad,
       (age(current_date, pt.fecha_nacimiento) < interval '18 years') AS es_menor,
       EXISTS (SELECT 1 FROM autorizacion_acudiente a
               WHERE a.patinador_id = pt.id AND a.revocada_en IS NULL)  AS tiene_autorizacion,
       (EXISTS (SELECT 1 FROM poliza po
                WHERE po.patinador_id = pt.id AND po.estado_revision = 'APROBADA'
                  AND current_date BETWEEN po.vigente_desde AND po.vigente_hasta)
        OR EXISTS (SELECT 1 FROM poliza_escuela pe
                   WHERE current_date BETWEEN pe.vigente_desde AND pe.vigente_hasta)) AS tiene_poliza_vigente,
       CASE
         WHEN age(current_date, pt.fecha_nacimiento) >= interval '18 years' THEN 'HABILITADO'
         WHEN EXISTS (SELECT 1 FROM autorizacion_acudiente a
                      WHERE a.patinador_id = pt.id AND a.revocada_en IS NULL)
          AND (EXISTS (SELECT 1 FROM poliza po
                       WHERE po.patinador_id = pt.id AND po.estado_revision = 'APROBADA'
                         AND current_date BETWEEN po.vigente_desde AND po.vigente_hasta)
               OR EXISTS (SELECT 1 FROM poliza_escuela pe
                          WHERE current_date BETWEEN pe.vigente_desde AND pe.vigente_hasta)) THEN 'HABILITADO'
         ELSE 'BLOQUEADO'
       END AS estado_perfil
FROM patinador pt;

COMMENT ON VIEW v_perfil_patinador IS
  '[M1] Edad, autorización, póliza vigente y estado Bloqueado/Habilitado del perfil (M1-09, M1-10). La póliza puede ser personal del patinador o la global de la escuela. M4 la usa para validar póliza y autorización (M4-07, M4-09).';
