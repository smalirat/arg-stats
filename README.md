# ArgStats · Web

**English** · [Español](docs/README.es.md)

[![CI](https://github.com/smalirat/arg-stats/actions/workflows/ci.yml/badge.svg?branch=master)](https://github.com/smalirat/arg-stats/actions/workflows/ci.yml)
[![CodeQL](https://github.com/smalirat/arg-stats/actions/workflows/codeql.yml/badge.svg?branch=master)](https://github.com/smalirat/arg-stats/actions/workflows/codeql.yml)
[![Live demo](https://img.shields.io/badge/demo-arg--stats.duckdns.org-0f5231)](https://arg-stats.duckdns.org)

A statistics site for Argentine football, in the spirit of FBref: competitions, clubs, players and matches from the
Liga Profesional, Primera Nacional, Primera B Metropolitana, Federal A and Copa Argentina. Astro (server-rendered)
on top of an Express API that reads a PostgreSQL database on Supabase.

**Live demo:** https://arg-stats.duckdns.org

> Non-commercial prototype. The data comes from public sources (mainly FotMob) and belongs to them; the goal is to
> move to a licensed source once the project has funding.

---

## The ArgStats ecosystem

This repository is the part people see. The data gets there through two other projects that write to the same database:

| Repository | Role |
|---|---|
| [arg-football-scrapper](https://github.com/smalirat/arg-football-scrapper) | The central repository: scrapers and ETL per source (FotMob, Kaggle, Football-Data.co.uk), historical loads and database checks. |
| [argstats-n8n](https://github.com/smalirat/argstats-n8n) | Weekly pipeline orchestrated by n8n that keeps every competition up to date. |
| **arg-stats** (this one) | The website and its API. |

```
 arg-football-scrapper ──┐
   (historical loads)    │ write    ┌──────────────┐   read   ┌──────────────┐        ┌──────────────┐
                         ├────────► │ PostgreSQL   │ ◄─────── │ Express API  │ ◄───── │ Astro (SSR)  │ ◄── browser
 argstats-n8n ───────────┘          │ (Supabase)   │          │ :3000        │        │ :4321        │
   (weekly updates)                 └──────────────┘          └──────────────┘        └──────────────┘
```

## What it does

- **Competitions:** standings (with zones and playoffs), results by round, and season leaders: goals, assists, xG, xA,
  rating and dozens of per-player metrics.
- **Clubs:** summary, matches, squad with minutes and goals per player, team statistics and their position history.
  Squad and player tables export to CSV.
- **Players:** career summary, stats per competition and season, every match played, a shot map with xG, and a
  **scouting report**: percentiles per 90 minutes against players in the same position, competition and season.
- **Matches:** lineups, events, team stats, shots and momentum.
- **Search** for players and clubs, an A–Z index, and matches by date.
- **Data coverage:** each competition shows what the database has for its matches (player stats, team stats, shots,
  lineups), since the source doesn't publish the same detail for every division.
- **History** (champions since 1931, all-time table, records, season archive): built and hidden behind a flag
  (`HISTORIAL_VISIBLE=1`) until the historical data is complete.

## Technical decisions

- **Server-side rendering.** Astro renders every page on the server with `@astrojs/node`. The browser never talks to
  the API or the database: it only gets HTML and the hashed static assets.
- **Layered API.** Express 5 with routes → controllers → services. Errors go through a single handler (`AppError`,
  `catchAsync`) and IDs are validated before reaching the database.
- **Pagination against PostgREST.** Supabase returns at most 1,000 rows per request. `traerTodo` walks every page, and
  `traerTodoEnParalelo` counts first and fetches every page at once for the big tables.
- **In-memory cache for expensive aggregates.** Indexes and per-season rankings are computed once and kept for a few
  minutes (`conCache`). Requests that arrive together share the computation in progress instead of repeating it.
- **One data model for every source.** Matches from FotMob and from historical datasets live in the same tables,
  so the site doesn't need to know where a match came from.

## Deployment

It runs on an **Oracle Cloud Always Free** VM (Ubuntu 24.04, 1 GB of RAM) at no cost:

- **Caddy** in front: automatic HTTPS (Let's Encrypt), compression, security headers, and the `/_astro/*` files served
  straight from disk with a one-year cache. Old domains redirect to the current one.
- **systemd** runs the backend and the frontend as an unprivileged user, sandboxed, with memory caps sized for the
  machine.
- **Release folders with automatic rollback.** `deploy/desplegar.ps1` builds the site, packs it, uploads it over SSH
  and runs `instalar.sh`. Each version goes to its own folder and a symlink points to the live one. If the new version
  doesn't answer its health checks within a minute, it switches back to the previous one. The last 3 are kept.
- **Free domain** on DuckDNS, and a daily timer that queries the API so the free Supabase project isn't paused for
  inactivity.
- `deploy/oci_crear_vm.py` creates the VM, subnet and firewall rules with the OCI SDK, so the server can be rebuilt
  from scratch.

## CI/CD

GitHub Actions, free for public repositories:

| Workflow | When | What |
|---|---|---|
| [CI](.github/workflows/ci.yml) | Every push and PR | Backend syntax check and tests (`node:test`), frontend build, `npm audit` of production dependencies (fails on high or critical) and gitleaks over the whole history. |
| [Deploy](.github/workflows/deploy.yml) | When CI passes on `master`, or by hand | Waits for approval of the `production` environment, builds the frontend, packs the release and hands it to the VM over SSH. The server installs it with automatic rollback, and the workflow checks the site answers. |
| [CodeQL](.github/workflows/codeql.yml) | Every push, PR and weekly | Static security analysis (`security-extended`) of the backend and frontend. |
| [Monitoreo](.github/workflows/monitoreo.yml) | Every 30 minutes | Checks the site. If it's down, it opens a "Sitio caído" issue (GitHub sends an email) telling the server apart from the database; it closes it when the site is back. |

[Dependabot](.github/dependabot.yml) opens PRs for npm and Actions updates (security ones right away, the rest grouped
weekly), and each one goes through CI.

**Deploy key with a forced command.** The CI key isn't a shell: on the server it's bound to
`deploy/recibir-version.sh`, which only accepts a `.tar.gz` on stdin and installs it with the server's own
`instalar.sh`. A leaked key can't run commands, and the release runs as the unprivileged app user. The VM's host key is
pinned in the workflow (`StrictHostKeyChecking=yes`).

## Security

- **Minimal surface:** only Caddy listens on the internet (80/443). The API listens on `127.0.0.1` and has no CORS:
  the browser never talks to it.
- **Headers:** HSTS, Content Security Policy, `X-Frame-Options`, `nosniff`, `Referrer-Policy` and
  `Permissions-Policy`; no `Server` or `X-Powered-By`.
- **Read-only data:** the API uses Supabase's public key and the tables only allow reads (RLS).
- **Server:** systemd sandboxing for both services (read-only system, no new privileges, no capabilities), SSH with
  keys only and no root login, fail2ban, and daily unattended security updates.
- **API errors** don't expose stack traces or internals in production, and IDs are validated before reaching the
  database.

See [SECURITY.md](SECURITY.md) to report a vulnerability.

## Structure

```
├── app-arg-stats/
│   ├── backend/            Express API
│   │   ├── server.js
│   │   └── src/            config · routes · controllers · services · middlewares · utils · data
│   └── frontend/           Astro site
│       └── src/            pages · components · layouts · lib (API client, URLs, columns, formatting)
├── .github/                Workflows (CI, Deploy, CodeQL, Monitoreo) and Dependabot
├── deploy/
│   ├── oci_crear_vm.py         Creates the VM on Oracle Cloud (OCI SDK)
│   ├── preparar-servidor.sh    Node, Caddy, systemd units, firewall and hardening (run once)
│   ├── instalar.sh             Installs a release on the server, with rollback
│   ├── recibir-version.sh      Forced command of the CI deploy key: receives and installs a release
│   ├── autorizar-ci.sh         Authorizes the CI deploy key on the server
│   └── desplegar.ps1           Build + upload + install by hand, from Windows
└── library/                Early migration script (Supabase client)
```

## Running it locally

Requires Node.js 22.12+ and access to an ArgStats database (built by
[arg-football-scrapper](https://github.com/smalirat/arg-football-scrapper)).

```bash
# API: http://localhost:3000
cd app-arg-stats/backend
npm install
# .env with SUPABASE_URL and SUPABASE_PUBLISHABLE_KEY (public key: the tables only allow reads)
npm run dev
npm test                    # doesn't need the database

# Site: http://localhost:4321
cd ../frontend
npm install
cp .env.example .env        # API_URL=http://localhost:3000
npm run dev
```
