# Security

**English** · Español abajo

## Reporting a vulnerability

Please **don't open a public issue**. Use GitHub's private reporting instead:
[Security → Report a vulnerability](https://github.com/smalirat/arg-stats/security/advisories/new). Include what you
found, how to reproduce it and its impact. You'll get an answer within a few days.

## Scope

The website at https://arg-stats.duckdns.org, its API and the deployment scripts in this repository. The data comes
from public sources and is read-only: there are no user accounts or personal data.

## How the project is protected

- The API listens only on `127.0.0.1`: it's reachable only from the frontend, on the same server.
- The database is read with Supabase's public key and Row Level Security in read-only mode.
- HTTPS everywhere (HSTS), a Content Security Policy and security headers set by Caddy.
- The services run as an unprivileged user with systemd sandboxing; SSH only with keys, plus fail2ban and daily
  security updates.
- The CI deploy key can only hand over a release: it's bound to a forced command on the server.
- CI checks every change for vulnerable dependencies (`npm audit`), leaked secrets (gitleaks) and insecure code
  (CodeQL). Dependabot opens PRs for security updates.

---

## Reportar una vulnerabilidad

Por favor **no abras un issue público**. Usá el reporte privado de GitHub:
[Security → Report a vulnerability](https://github.com/smalirat/arg-stats/security/advisories/new). Contá qué
encontraste, cómo reproducirlo y su impacto. La respuesta llega en pocos días.

El alcance es el sitio https://arg-stats.duckdns.org, su API y los scripts de despliegue de este repositorio. Los datos
vienen de fuentes públicas y son de solo lectura: no hay cuentas de usuario ni datos personales.
