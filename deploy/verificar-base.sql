-- Controles de consistencia de la base antes de publicarla (los corre publicar-base.sh).
-- Una fila por control: gravedad|control|cantidad|ejemplos.
--   error: no se publica (algo que el sitio muestra mal)
--   aviso: se publica igual, pero conviene mirarlo
-- Los partidos "terminados" son los de estado FT, AET o Pen (igual que el backend).

WITH
terminado AS (SELECT ARRAY['FT', 'AET', 'Pen']::text[] AS e),
controles AS (
    -- Temporadas: "2026" o "2025/2026". Con etapa ("2026 - Clausura") el sitio la toma como
    -- otra temporada más nueva y el home queda vacío.
    SELECT 'error' AS gravedad, 'temporada con formato raro' AS control,
           count(*) AS cantidad, string_agg(edicion_id || ' ' || nombre_torneo || ' ' || temporada, '; ') AS ejemplos
    FROM ediciones WHERE temporada !~ '^\d{4}(/\d{4})?$'

    UNION ALL
    -- Ediciones sin partidos: el sitio las lista vacías y con equipos "?"
    SELECT 'error', 'edición sin partidos',
           count(*), string_agg(edicion_id || ' ' || nombre_torneo || ' ' || temporada, '; ' ORDER BY edicion_id)
    FROM ediciones e WHERE NOT EXISTS (SELECT 1 FROM partidos p WHERE p.edicion_id = e.edicion_id)

    UNION ALL
    -- En Primera el playoff es parte del torneo (misma edición, rondas 1/8, 1/4...): una
    -- edición "... Playoff" (o la final de la Copa de la Liga) aparte deja el torneo
    -- sin llaves y duplica campeones
    SELECT 'error', 'playoff de Primera en una edición aparte',
           count(*), string_agg(edicion_id || ' ' || nombre_torneo || ' ' || temporada, '; ')
    FROM ediciones
    WHERE nombre_torneo ~ '^(Liga Profesional|Copa de la Liga Profesional).* Playoff$'
       OR nombre_torneo = 'Copa de la Liga Profesional Final'

    UNION ALL
    SELECT 'error', 'terminado sin resultado',
           count(*), string_agg(partido_id::text, ', ')
    FROM partidos, terminado
    WHERE estado = ANY(terminado.e) AND (goles_local IS NULL OR goles_visitante IS NULL)

    UNION ALL
    -- Un partido sin jugar no tiene resultado (NULL, no 0-0)
    SELECT 'error', 'sin terminar con resultado',
           count(*), string_agg(partido_id::text, ', ')
    FROM partidos, terminado
    WHERE estado <> ALL(terminado.e) AND estado NOT IN ('AW', 'Ab')
      AND (goles_local IS NOT NULL OR goles_visitante IS NOT NULL)

    UNION ALL
    -- Equipos del detalle que no son los del partido (p. ej. un equipo provisorio de copa)
    SELECT 'error', 'partido_equipos con un equipo ajeno al partido',
           count(*), string_agg(DISTINCT pe.partido_id::text, ', ')
    FROM partido_equipos pe JOIN partidos p USING (partido_id)
    WHERE pe.equipo_id NOT IN (p.equipo_local_id, p.equipo_visitante_id)

    UNION ALL
    SELECT 'error', 'fecha con otro formato que el del ETL',
           count(*), string_agg(partido_id::text, ', ')
    FROM partidos
    WHERE fecha_utc IS NOT NULL AND fecha_utc !~ '^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z$'

    UNION ALL
    -- Cruces de copa que FotMob publica antes de definirse ("Banfield/Boca Juniors")
    SELECT 'aviso', 'partido con equipo provisorio',
           count(*), string_agg(p.partido_id || ' ' || q.nombre_fuente, '; ')
    FROM partidos p JOIN equipos q ON q.equipo_id IN (p.equipo_local_id, p.equipo_visitante_id)
    WHERE q.nombre_fuente ~ '\S/\S'

    UNION ALL
    -- Jugados según la fecha pero sin cargar: falta correr el workflow de esa categoría
    SELECT 'aviso', 'sin terminar con más de 3 días (temporada actual)',
           count(*), string_agg(DISTINCT e.nombre_torneo || ' ' || e.temporada, '; ')
    FROM partidos p JOIN ediciones e USING (edicion_id), terminado
    WHERE p.estado <> ALL(terminado.e) AND p.estado NOT IN ('PP', 'Canc', 'Ab', 'AW')
      AND p.fecha_utc < to_char(now() - interval '3 days', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"')
      AND left(e.temporada, 4) >= to_char(now() - interval '1 year', 'YYYY')

    UNION ALL
    -- Rondas: número de fecha o eliminación (1/32 ... 1/2, final). Otro nombre ("1st Round",
    -- "Finals") deja el partido afuera de las llaves: agregarlo a fotmob_etl.ronda_playoff
    SELECT 'aviso', 'ronda con nombre fuera del formato',
           count(*), string_agg(DISTINCT p.ronda || ' (' || e.nombre_torneo || ' ' || e.temporada || ')', '; ')
    FROM partidos p JOIN ediciones e USING (edicion_id)
    WHERE p.ronda !~ '^\d+$' AND lower(p.ronda) NOT IN ('1/64', '1/32', '1/16', '1/8', '1/4', '1/2', 'final', 'n/a')

    UNION ALL
    SELECT 'aviso', 'mismo cruce dos veces en 3 días',
           count(*), string_agg(a.partido_id || '/' || b.partido_id, ', ')
    FROM partidos a JOIN partidos b
      ON a.edicion_id = b.edicion_id AND a.equipo_local_id = b.equipo_local_id
     AND a.equipo_visitante_id = b.equipo_visitante_id AND a.partido_id < b.partido_id
    WHERE abs(extract(epoch FROM a.fecha_utc::timestamptz - b.fecha_utc::timestamptz)) <= 3 * 86400
)
SELECT gravedad, control, cantidad, left(coalesce(ejemplos, ''), 300)
FROM controles
ORDER BY gravedad = 'aviso', control;
