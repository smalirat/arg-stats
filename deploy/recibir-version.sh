#!/usr/bin/env bash
# Comando forzado de la llave de despliegue de GitHub Actions. En
# ~ubuntu/.ssh/authorized_keys (lo agrega autorizar-ci.sh):
#
#   restrict,command="sudo /opt/argstats/bin/recibir-version.sh" ssh-ed25519 AAAA... argstats-ci
#
# Con esa llave no se puede abrir una consola ni correr otra cosa: solo
# mandar un paquete por stdin, que se instala con el instalar.sh del servidor
# (no con uno que venga en el paquete). El nombre de la versión llega como
# "comando" del ssh y se limpia antes de usarlo:
#
#   ssh -i llave ubuntu@servidor "a1b2c3d" < argstats.tar.gz
set -euo pipefail

ETIQUETA="$(printf '%s' "${SSH_ORIGINAL_COMMAND:-}" | tr -cd 'A-Za-z0-9' | cut -c1-12)"
VERSION="$(date -u +%Y%m%d-%H%M%S)${ETIQUETA:+-$ETIQUETA}"
PAQUETE="/tmp/argstats-$VERSION.tar.gz"
trap 'rm -f "$PAQUETE"' EXIT

# Tope de 200 MB: el paquete real pesa unos pocos MB
head -c 200M > "$PAQUETE"
if [[ ! -s "$PAQUETE" ]] || ! gzip -t "$PAQUETE" 2>/dev/null; then
    echo "No llegó un .tar.gz válido." >&2
    exit 1
fi

/opt/argstats/bin/instalar.sh "$PAQUETE"
