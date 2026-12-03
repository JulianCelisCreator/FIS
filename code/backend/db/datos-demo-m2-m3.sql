-- Datos de demostración para la integración de M2 (seguimiento) con M3 (grupos).
-- Requiere schema.sql, datos-demo.sql y las migraciones/permisos M2 y M3.
-- Carga:
--   psql -h localhost -U patinaje -d patinaje -f db/datos-demo-m2-m3.sql
--
-- Crea un profesor de demo y lo vincula explícitamente con patinadores demo.
-- No reasigna patinadores que ya estén matriculados en otro grupo.

BEGIN;

DO $$
DECLARE
  v_admin_id BIGINT;
  v_hash_demo TEXT;
  v_profesor_id BIGINT;
  v_sede_id BIGINT;
  v_nivel_id BIGINT;
  v_categoria_id BIGINT;
  v_grupo_id BIGINT;
  v_count INTEGER;
  v_patinador RECORD;
  v_estado_grupo BOOLEAN;
  v_nivel_grupo BIGINT;
  v_categoria_grupo BIGINT;
  v_cargo_personal TEXT;
  v_estado_personal TEXT;
BEGIN
  SELECT id, contrasena_hash
    INTO v_admin_id, v_hash_demo
  FROM usuario
  WHERE lower(correo) = lower('andrea.lopez@escuela.com')
    AND estado = 'ACTIVA';

  IF v_admin_id IS NULL OR v_hash_demo IS NULL THEN
    RAISE EXCEPTION 'Ejecute primero datos-demo.sql y conserve activa la cuenta de Andrea López.';
  END IF;

  IF NOT EXISTS (SELECT 1 FROM nivel WHERE activo) THEN
    IF EXISTS (SELECT 1 FROM nivel) THEN
      RAISE EXCEPTION 'No hay niveles activos y ya existen niveles; revise el catálogo M2 antes de cargar la demo.';
    END IF;
    INSERT INTO nivel (nombre, descripcion, orden) VALUES
      ('Fundamentos', 'Nivel inicial de técnica de patinaje.', 1),
      ('Transición', 'Consolidación de habilidades básicas.', 2),
      ('Intermedio', 'Desarrollo técnico y control.', 3),
      ('Avanzado', 'Dominio de habilidades avanzadas.', 4),
      ('Élite', 'Nivel de alto rendimiento.', 5);
  END IF;

  IF NOT EXISTS (SELECT 1 FROM categoria WHERE activo) THEN
    IF EXISTS (SELECT 1 FROM categoria) THEN
      RAISE EXCEPTION 'No hay categorías activas y ya existen categorías; revise el catálogo M2 antes de cargar la demo.';
    END IF;
    INSERT INTO categoria (nombre, edad_minima, edad_maxima, genero)
    VALUES ('General', 0, 99, 'MIXTO');
  END IF;

  SELECT id INTO v_nivel_id
  FROM nivel
  WHERE activo
  ORDER BY orden, id
  LIMIT 1;

  SELECT id INTO v_categoria_id
  FROM categoria
  WHERE activo
  ORDER BY edad_minima, nombre, id
  LIMIT 1;

  SELECT id INTO v_sede_id
  FROM sede
  WHERE nombre = 'Norte' AND activa;

  IF v_sede_id IS NULL THEN
    RAISE EXCEPTION 'No existe la sede Norte activa. Ejecute primero la migración M3 de permisos y sedes.';
  END IF;

  SELECT id INTO v_profesor_id
  FROM usuario
  WHERE lower(correo) = lower('profesor.demo@escuela.com');

  IF v_profesor_id IS NULL THEN
    INSERT INTO usuario (
      nombres, apellidos, correo, contrasena_hash,
      correo_verificado_en, creado_por
    )
    VALUES (
      'Carlos', 'Mendoza', 'profesor.demo@escuela.com', v_hash_demo,
      now(), v_admin_id
    )
    RETURNING id INTO v_profesor_id;

    INSERT INTO usuario_rol (usuario_id, rol_id, asignado_por)
    SELECT v_profesor_id, id, v_admin_id
    FROM rol
    WHERE codigo = 'PROFESOR';

    IF NOT FOUND THEN
      RAISE EXCEPTION 'No existe el rol PROFESOR. Aplique primero schema.sql.';
    END IF;
  ELSE
    IF NOT EXISTS (
      SELECT 1
      FROM usuario_rol ur
      JOIN rol r ON r.id = ur.rol_id
      WHERE ur.usuario_id = v_profesor_id
        AND r.codigo = 'PROFESOR'
    ) THEN
      RAISE EXCEPTION 'profesor.demo@escuela.com ya existe sin el rol PROFESOR; no se modificó esa cuenta.';
    END IF;
    IF NOT EXISTS (
      SELECT 1 FROM usuario
      WHERE id = v_profesor_id AND estado = 'ACTIVA'
    ) THEN
      RAISE EXCEPTION 'La cuenta profesor.demo@escuela.com no está activa.';
    END IF;
  END IF;

  SELECT cargo, estado
    INTO v_cargo_personal, v_estado_personal
  FROM personal
  WHERE usuario_id = v_profesor_id;

  IF v_cargo_personal IS NULL THEN
    IF EXISTS (
      SELECT 1 FROM personal
      WHERE lower(correo_institucional) = lower('profesor.demo@escuela.com')
    ) THEN
      RAISE EXCEPTION 'El correo del profesor demo ya está asociado a otra ficha laboral.';
    END IF;

    INSERT INTO personal (
      usuario_id, tipo_documento, numero_documento, nombres, apellidos,
      correo_institucional, telefono, cargo, estado
    )
    VALUES (
      v_profesor_id, 'OTRO', 'DEMO-M2-01', 'Carlos', 'Mendoza',
      'profesor.demo@escuela.com', '0000000000', 'PROFESOR', 'ACTIVO'
    );
  ELSIF v_cargo_personal <> 'PROFESOR' OR v_estado_personal <> 'ACTIVO' THEN
    RAISE EXCEPTION 'La ficha laboral del profesor demo debe estar activa y tener cargo PROFESOR.';
  END IF;

  SELECT id INTO v_grupo_id
  FROM grupo
  WHERE sede_id = v_sede_id
    AND nombre = 'Demo M2 - seguimiento deportivo';

  IF v_grupo_id IS NULL THEN
    INSERT INTO grupo (
      nombre, sede_id, nivel_id, categoria_id,
      frecuencia_semanal, cupo_maximo, activo
    )
    VALUES (
      'Demo M2 - seguimiento deportivo', v_sede_id, v_nivel_id,
      v_categoria_id, 2, 20, true
    )
    RETURNING id INTO v_grupo_id;
  ELSE
    SELECT activo, nivel_id, categoria_id
      INTO v_estado_grupo, v_nivel_grupo, v_categoria_grupo
    FROM grupo
    WHERE id = v_grupo_id;

    IF NOT v_estado_grupo
       OR v_nivel_grupo IS DISTINCT FROM v_nivel_id
       OR v_categoria_grupo IS DISTINCT FROM v_categoria_id THEN
      RAISE EXCEPTION 'El grupo reservado para la demo existe con estado o catálogo diferente; revíselo manualmente.';
    END IF;
  END IF;

  INSERT INTO grupo_profesor (grupo_id, profesor_id, es_titular)
  VALUES (v_grupo_id, v_profesor_id, true)
  ON CONFLICT (grupo_id, profesor_id) WHERE desasignado_en IS NULL
  DO NOTHING;

  SELECT count(*) INTO v_count
  FROM patinador
  WHERE activo
    AND numero_documento IN (
      '1023456789', '1034567890', '1045678901', '1012345678', '1056789012'
    );

  IF v_count <> 5 THEN
    RAISE EXCEPTION 'Se esperaban cinco patinadores activos de datos-demo.sql y se encontraron %.', v_count;
  END IF;

  IF EXISTS (
    SELECT 1
    FROM patinador p
    JOIN patinador_grupo pg ON pg.patinador_id = p.id AND pg.hasta IS NULL
    WHERE p.numero_documento IN (
      '1023456789', '1034567890', '1045678901', '1012345678', '1056789012'
    )
      AND pg.grupo_id <> v_grupo_id
  ) THEN
    RAISE EXCEPTION 'Un patinador demo ya está matriculado en otro grupo; no se reasignó ningún patinador.';
  END IF;

  FOR v_patinador IN
    SELECT id
    FROM patinador
    WHERE activo
      AND numero_documento IN (
        '1023456789', '1034567890', '1045678901', '1012345678', '1056789012'
      )
  LOOP
    INSERT INTO patinador_grupo (
      patinador_id, grupo_id, motivo_cambio, solicitado_por
    )
    VALUES (
      v_patinador.id, v_grupo_id, 'Matrícula de demostración M2-M3', v_admin_id
    )
    ON CONFLICT (patinador_id) WHERE hasta IS NULL
    DO NOTHING;
  END LOOP;
END;
$$;

COMMIT;
