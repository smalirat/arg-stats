#!/bin/bash
# Prepara la VM A1 como servidor de la base de ArgStats.
#
# Qué instala: Postgres 17 (solo escucha en localhost), PostgREST (la misma API que usa
# @supabase/supabase-js, así el backend no cambia) y Caddy con HTTPS, que solo deja pasar
# a las IPs indicadas. Además: parches automáticos, SSH solo con llave, fail2ban y firewall.
#
# Uso (en la VM):
#   sudo bash preparar-base.sh <dominio> <ip permitida> [<ip permitida> ...]
#   sudo bash preparar-base.sh 152-67-58-41.sslip.io 163.176.233.8
# Después cargar los datos con restaurar-base.sh. Se puede volver a correr sin romper nada.
set -euo pipefail

[ "$(id -u)" = 0 ] || { echo "Correr con sudo"; exit 1; }
[ $# -ge 2 ] || { echo "Uso: sudo bash preparar-base.sh <dominio> <ip permitida> [...]"; exit 1; }
DOMINIO=$1; shift
PERMITIDAS="$*"
PGREST_VERSION=v16.6
PG=17

echo "== Paquetes"
export DEBIAN_FRONTEND=noninteractive
apt-get update -y
apt-get install -y curl ca-certificates gnupg debian-keyring debian-archive-keyring apt-transport-https \
    iptables-persistent unattended-upgrades fail2ban postgresql-common xz-utils

echo "== Postgres $PG (repositorio oficial PGDG)"
if ! dpkg -s "postgresql-$PG" >/dev/null 2>&1; then
    /usr/share/postgresql-common/pgdg/apt.postgresql.org.sh -y
    apt-get install -y "postgresql-$PG"
fi
cat > "/etc/postgresql/$PG/main/conf.d/argstats.conf" <<'CONF'
# VM A1: 4 OCPU / 24 GB. La base pesa ~250 MB: entra entera en memoria.
listen_addresses = 'localhost'
shared_buffers = 2GB
effective_cache_size = 12GB
work_mem = 32MB
maintenance_work_mem = 512MB
random_page_cost = 1.1
max_connections = 50
CONF
systemctl restart postgresql

echo "== Roles"
# argstats: dueño de los objetos (sin login). web_anon: lo que puede leer la API.
# authenticator: el usuario con el que entra PostgREST y que pasa a web_anon.
CONF_PGREST=/etc/postgrest/argstats.conf
mkdir -p /etc/postgrest
if [ -f "$CONF_PGREST" ]; then
    CLAVE=$(sed -n 's|^db-uri = "postgres://authenticator:\([^@]*\)@.*|\1|p' "$CONF_PGREST")
else
    CLAVE=$(openssl rand -hex 24)
fi
sudo -u postgres psql -v ON_ERROR_STOP=1 -q <<SQL
DO \$\$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'argstats') THEN CREATE ROLE argstats NOLOGIN; END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'web_anon') THEN CREATE ROLE web_anon NOLOGIN; END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticator') THEN CREATE ROLE authenticator LOGIN NOINHERIT; END IF;
END \$\$;
ALTER ROLE authenticator PASSWORD '$CLAVE';
GRANT web_anon TO authenticator;
-- Que una consulta pesada no pueda colgar la base
ALTER ROLE web_anon SET statement_timeout = '15s';
SQL
sudo -u postgres psql -tAc "SELECT 1 FROM pg_database WHERE datname = 'argstats'" | grep -q 1 \
    || sudo -u postgres createdb -O argstats argstats

echo "== PostgREST $PGREST_VERSION"
if [ "$(/usr/local/bin/postgrest --version 2>/dev/null | awk '{print $2}')" != "${PGREST_VERSION#v}" ]; then
    ARCH=$(uname -m); [ "$ARCH" = arm64 ] && ARCH=aarch64
    TMP=$(mktemp -d)
    curl -fsSL -o "$TMP/pgrest.tar.xz" \
        "https://github.com/PostgREST/postgrest/releases/download/$PGREST_VERSION/postgrest-$PGREST_VERSION-linux-static-$ARCH.tar.xz"
    tar -xJf "$TMP/pgrest.tar.xz" -C "$TMP"
    install -m 755 "$TMP/postgrest" /usr/local/bin/postgrest
    rm -rf "$TMP"
fi
id postgrest >/dev/null 2>&1 || useradd --system --no-create-home --shell /usr/sbin/nologin postgrest
cat > "$CONF_PGREST" <<CONF
db-uri = "postgres://authenticator:$CLAVE@127.0.0.1:5432/argstats"
db-schemas = "public"
db-anon-role = "web_anon"
# Igual que Supabase: como mucho 1000 filas por pedido (traerTodo pagina con range)
db-max-rows = 1000
db-pool = 10
server-host = "127.0.0.1"
server-port = 3001
openapi-mode = "disabled"
CONF
chown root:postgrest "$CONF_PGREST"
chmod 640 "$CONF_PGREST"
cat > /etc/systemd/system/postgrest.service <<'UNIT'
[Unit]
Description=PostgREST (API de la base de ArgStats)
After=postgresql.service
Requires=postgresql.service

[Service]
User=postgrest
ExecStart=/usr/local/bin/postgrest /etc/postgrest/argstats.conf
ExecReload=/bin/kill -SIGUSR1 $MAINPID
Restart=always
RestartSec=3
MemoryMax=512M
NoNewPrivileges=true
ProtectSystem=strict
ProtectHome=true
PrivateTmp=true

[Install]
WantedBy=multi-user.target
UNIT
systemctl daemon-reload
systemctl enable postgrest
systemctl restart postgrest

echo "== Caddy"
if ! command -v caddy >/dev/null; then
    curl -1sLf 'https://dl.cloudsmith.io/public/caddy/stable/gpg.key' | gpg --dearmor --yes -o /usr/share/keyrings/caddy-stable-archive-keyring.gpg
    curl -1sLf 'https://dl.cloudsmith.io/public/caddy/stable/debian.deb.txt' > /etc/apt/sources.list.d/caddy-stable.list
    apt-get update -y
    apt-get install -y caddy
fi
cat > /etc/caddy/Caddyfile <<EOF
# API de la base: solo la VM de la app (y las IPs que se pasen al script).
# Imita la ruta de Supabase (/rest/v1) para que supabase-js funcione sin cambios.
$DOMINIO {
	encode zstd gzip
	request_body {
		max_size 64KB
	}
	@permitido remote_ip $PERMITIDAS
	handle @permitido {
		handle_path /rest/v1/* {
			reverse_proxy 127.0.0.1:3001 {
				# La clave de Supabase no es un JWT: PostgREST la rechazaría
				header_up -Authorization
				header_up -apikey
			}
		}
		respond 404
	}
	respond 403
	log {
		output file /var/log/caddy/base.log {
			roll_size 20MiB
			roll_keep 5
		}
	}
}
EOF
caddy fmt --overwrite /etc/caddy/Caddyfile
caddy validate --config /etc/caddy/Caddyfile
mkdir -p /var/log/caddy
chown -R caddy:caddy /var/log/caddy
systemctl restart caddy

echo "== Parches automáticos, SSH y fail2ban"
cat > /etc/apt/apt.conf.d/20auto-upgrades <<'CONF'
APT::Periodic::Update-Package-Lists "1";
APT::Periodic::Unattended-Upgrade "1";
CONF
cat > /etc/ssh/sshd_config.d/90-argstats.conf <<'CONF'
PasswordAuthentication no
KbdInteractiveAuthentication no
PermitRootLogin no
CONF
sshd -t
systemctl reload ssh
cat > /etc/fail2ban/jail.d/argstats.local <<'CONF'
[DEFAULT]
banaction = nftables

[sshd]
enabled = true
backend = systemd
maxretry = 5
bantime = 1h
CONF
systemctl enable fail2ban
systemctl restart fail2ban

echo "== Firewall"
# Las imágenes de Ubuntu de Oracle traen iptables que rechaza todo salvo SSH.
for puerto in 80 443; do
    iptables -C INPUT -p tcp -m state --state NEW --dport "$puerto" -j ACCEPT 2>/dev/null \
        || iptables -I INPUT 1 -p tcp -m state --state NEW --dport "$puerto" -j ACCEPT
done
netfilter-persistent save

echo "== Listo. Cargar los datos con: sudo bash restaurar-base.sh <archivo.dump>"
