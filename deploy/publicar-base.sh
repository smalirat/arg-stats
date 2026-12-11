#!/bin/bash
# Publica la base local (Postgres en Docker) en la VM de la base: dump, copia y restauración.
#
# Uso (Git Bash, con el contenedor de la base local prendido):
#   ARGSTATS_DB_URL=postgresql://... bash deploy/publicar-base.sh
# Variables opcionales:
#   BASE_HOST       usuario@ip de la VM de la base (default ubuntu@152.67.58.41)
#   BASE_LLAVE      llave SSH (default ~/.ssh/oracle_argstats)
#   BASE_CONTENEDOR contenedor de la base local (default argstats-db)
#   PUBLICAR_FORZAR=1 publicar aunque verificar-base.sql encuentre errores
# Antes de publicar corre verificar-base.sql: con algún error no publica.
set -euo pipefail
export MSYS_NO_PATHCONV=1   # que Git Bash no reescriba /tmp/... al pasarlo a docker

# Desde 2026-12-11 la base maestra es la de la VM: las cargas automáticas (n8n en el
# servidor, argstats-n8n/servidor) escriben ahí. Publicar la local la pisaría y se
# perderían esas cargas. Solo con PUBLICAR_PISAR_SERVIDOR=1, sabiendo eso.
if [ "${PUBLICAR_PISAR_SERVIDOR:-}" != 1 ]; then
    echo "La base maestra ahora es la de la VM: publicar la local pisaría las cargas automáticas."
    echo "Si de verdad querés reemplazarla: PUBLICAR_PISAR_SERVIDOR=1 bash deploy/publicar-base.sh"
    exit 1
fi

: "${ARGSTATS_DB_URL:?Falta ARGSTATS_DB_URL (la de la base local)}"
HOST=${BASE_HOST:-ubuntu@152.67.58.41}
LLAVE=${BASE_LLAVE:-$HOME/.ssh/oracle_argstats}
CONTENEDOR=${BASE_CONTENEDOR:-argstats-db}
# Dentro del contenedor Postgres escucha en 5432, no en el puerto publicado
URL_INTERNA=$(echo "$ARGSTATS_DB_URL" | sed -E 's#@(127\.0\.0\.1|localhost):[0-9]+/#@127.0.0.1:5432/#')
LOCAL=$(mktemp -d)/argstats.dump
command -v cygpath >/dev/null && LOCAL=$(cygpath -m "$LOCAL")   # docker.exe necesita la ruta de Windows
SSH=(ssh -i "$LLAVE" -o BatchMode=yes "$HOST")
DIR=$(cd "$(dirname "$0")" && pwd)

echo "== Controles (verificar-base.sql)"
CONTROLES=$(docker exec -i "$CONTENEDOR" psql "$URL_INTERNA" -tA -F'|' -v ON_ERROR_STOP=1 < "$DIR/verificar-base.sql")
echo "$CONTROLES" | awk -F'|' '$3 > 0 { printf "   %-6s %-50s %6s  %s\n", $1, $2, $3, substr($4, 1, 120) }'
if echo "$CONTROLES" | awk -F'|' '$1 == "error" && $3 > 0 { e = 1 } END { exit !e }'; then
    if [ "${PUBLICAR_FORZAR:-0}" != 1 ]; then
        echo "Hay errores: no publico. Corregirlos (o PUBLICAR_FORZAR=1 para publicar igual)."
        exit 1
    fi
    echo "Hay errores, pero PUBLICAR_FORZAR=1: publico igual."
fi

echo "== Dump de la base local"
docker exec "$CONTENEDOR" pg_dump "$URL_INTERNA" -Fc -Z 6 -f /tmp/argstats.dump
docker cp "$CONTENEDOR:/tmp/argstats.dump" "$LOCAL"
docker exec "$CONTENEDOR" rm -f /tmp/argstats.dump
ls -la "$LOCAL"

echo "== Copia a $HOST"
scp -q -i "$LLAVE" -o BatchMode=yes "$LOCAL" "$DIR/restaurar-base.sh" "$HOST:/tmp/"
rm -f "$LOCAL"

echo "== Restauración"
"${SSH[@]}" "sudo bash /tmp/restaurar-base.sh /tmp/argstats.dump && rm -f /tmp/argstats.dump"
