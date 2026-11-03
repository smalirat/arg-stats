#!/usr/bin/env bash
# Autoriza la llave pública de despliegue de GitHub Actions en la VM, atada al
# comando forzado recibir-version.sh. Se corre una vez (y de nuevo si se rota
# la llave; la anterior se reemplaza):
#
#   sudo bash autorizar-ci.sh "ssh-ed25519 AAAA... argstats-ci"
set -euo pipefail

LLAVE="${1:?Uso: sudo bash autorizar-ci.sh \"ssh-ed25519 AAAA... argstats-ci\"}"
USUARIO=ubuntu
ARCHIVO="/home/$USUARIO/.ssh/authorized_keys"
MARCA=argstats-ci

if [[ $EUID -ne 0 ]]; then
    echo "Correlo con sudo." >&2
    exit 1
fi
if [[ ! "$LLAVE" =~ ^ssh-ed25519\ [A-Za-z0-9+/=]+( .*)?$ ]]; then
    echo "No parece una llave pública ed25519." >&2
    exit 1
fi
if [[ ! -x /opt/argstats/bin/recibir-version.sh ]]; then
    echo "Falta /opt/argstats/bin/recibir-version.sh (correr antes preparar-servidor.sh)." >&2
    exit 1
fi

TIPO_Y_CLAVE="$(cut -d' ' -f1-2 <<< "$LLAVE")"
touch "$ARCHIVO"
# Saca la llave de CI anterior (si había) y agrega la nueva
grep -v " $MARCA\$" "$ARCHIVO" > "$ARCHIVO.nuevo" || true
echo "restrict,command=\"sudo /opt/argstats/bin/recibir-version.sh\" $TIPO_Y_CLAVE $MARCA" >> "$ARCHIVO.nuevo"
install -o "$USUARIO" -g "$USUARIO" -m 600 "$ARCHIVO.nuevo" "$ARCHIVO"
rm -f "$ARCHIVO.nuevo"
echo "Llave de CI autorizada (solo puede entregar versiones)."
