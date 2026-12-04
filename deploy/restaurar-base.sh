#!/bin/bash
# Carga un dump (pg_dump -Fc) en la base de la VM y deja la API leyendo los datos nuevos.
#
# Restaura en una base aparte y recién al final la intercambia con la actual: si algo falla,
# la API sigue con los datos de antes. El corte de la API dura unos segundos.
#
# Uso (en la VM): sudo bash restaurar-base.sh /tmp/argstats.dump
set -euo pipefail

[ "$(id -u)" = 0 ] || { echo "Correr con sudo"; exit 1; }
DUMP=${1:?Uso: sudo bash restaurar-base.sh <archivo.dump>}
[ -r "$DUMP" ] || { echo "No puedo leer $DUMP"; exit 1; }

PSQL="sudo -u postgres psql -v ON_ERROR_STOP=1 -q"
NUEVA=argstats_nueva

echo "== Restaurando en $NUEVA"
$PSQL -c "DROP DATABASE IF EXISTS $NUEVA"
$PSQL -c "CREATE DATABASE $NUEVA OWNER argstats"
# Sin dueños ni permisos del origen: todo queda a nombre de argstats y los permisos se dan abajo
sudo -u postgres pg_restore --no-owner --no-acl --role=argstats --exit-on-error -d "$NUEVA" < "$DUMP"

echo "== Permisos de lectura para la API"
$PSQL -d "$NUEVA" <<'SQL'
REVOKE ALL ON SCHEMA public FROM PUBLIC;
GRANT USAGE ON SCHEMA public TO web_anon;
GRANT SELECT ON ALL TABLES IN SCHEMA public TO web_anon;
-- Uso interno de n8n: no se publica
REVOKE ALL ON TABLE public.n8n_match_sync FROM web_anon;
ANALYZE;
SQL

echo "== Controles"
for t in partidos jugadores equipos; do
    n=$(sudo -u postgres psql -tAc "SELECT count(*) FROM public.$t" "$NUEVA")
    echo "   $t: $n"
    [ "$n" -gt 0 ] || { echo "La tabla $t quedó vacía: no reemplazo la base actual"; exit 1; }
done

echo "== Intercambio"
systemctl stop postgrest
$PSQL <<SQL
SELECT pg_terminate_backend(pid) FROM pg_stat_activity WHERE datname IN ('argstats', '$NUEVA') AND pid <> pg_backend_pid();
DROP DATABASE IF EXISTS argstats_anterior;
ALTER DATABASE argstats RENAME TO argstats_anterior;
ALTER DATABASE $NUEVA RENAME TO argstats;
SQL
systemctl start postgrest
$PSQL -c "DROP DATABASE argstats_anterior"

sleep 2
codigo=$(curl -s -o /dev/null -w '%{http_code}' 'http://127.0.0.1:3001/equipos?select=equipo_id&limit=1')
echo "== API: HTTP $codigo"
[ "$codigo" = 200 ]
