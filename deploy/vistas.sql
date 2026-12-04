-- Vistas que lee el backend (por PostgREST). Se aplican a la base local, que es la
-- maestra; publicar-base.sh las lleva a la VM junto con los datos.
--   docker exec -i argstats-db psql "$URL" < deploy/vistas.sql

-- Ediciones para listas y menús. principal_id: en las ediciones que son solo
-- eliminación directa (reducido, final por el campeonato, descenso...), el torneo
-- regular de la misma competición y temporada. El sitio no las muestra como torneo
-- aparte: su página lleva a la pestaña Llaves de principal_id con ese playoff
-- elegido. NULL si es un torneo en sí (Copa Argentina, o no hay torneo regular).
CREATE OR REPLACE VIEW v_ediciones_resumen AS
WITH tipo AS (
    SELECT e.edicion_id, e.nombre_torneo, e.temporada,
           substring(e.nombre_torneo FROM '^(Liga Profesional|Primera Nacional|Primera B Metropolitana|Federal A)') AS competicion,
           EXISTS (SELECT 1 FROM partidos p WHERE p.edicion_id = e.edicion_id) AS con_partidos,
           EXISTS (SELECT 1 FROM partidos p WHERE p.edicion_id = e.edicion_id
                   AND coalesce(lower(p.ronda), '') NOT IN ('1/64', '1/32', '1/16', '1/8', '1/4', '1/2', 'final')) AS con_fechas,
           (SELECT min(p.fecha_utc) FROM partidos p WHERE p.edicion_id = e.edicion_id) AS inicio
    FROM ediciones e
)
SELECT t.edicion_id, t.nombre_torneo, t.temporada,
       CASE WHEN t.con_partidos AND NOT t.con_fechas AND t.competicion IS NOT NULL THEN (
           SELECT h.edicion_id FROM tipo h
           WHERE h.competicion = t.competicion AND h.temporada = t.temporada AND h.con_fechas
           -- El que se llama como la competición ("Primera Nacional"); si no, el que empezó primero
           ORDER BY h.nombre_torneo = h.competicion DESC, h.inicio, h.edicion_id
           LIMIT 1)
       END AS principal_id
FROM tipo t;
