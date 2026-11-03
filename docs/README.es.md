# ArgStats · Web

[English](../README.md) · **Español**

[![CI](https://github.com/smalirat/arg-stats/actions/workflows/ci.yml/badge.svg?branch=master)](https://github.com/smalirat/arg-stats/actions/workflows/ci.yml)
[![CodeQL](https://github.com/smalirat/arg-stats/actions/workflows/codeql.yml/badge.svg?branch=master)](https://github.com/smalirat/arg-stats/actions/workflows/codeql.yml)
[![Demo](https://img.shields.io/badge/demo-arg--stats.duckdns.org-0f5231)](https://arg-stats.duckdns.org)

Sitio de estadísticas del fútbol argentino, en la línea de FBref: competiciones, clubes, jugadores y partidos de la
Liga Profesional, Primera Nacional, Primera B Metropolitana, Federal A y Copa Argentina. Astro (renderizado en el
servidor) sobre una API en Express que lee una base PostgreSQL en Supabase.

**Demo:** https://arg-stats.duckdns.org

> Prototipo sin fines de lucro. Los datos vienen de fuentes públicas (principalmente FotMob) y les pertenecen; la idea
> es pasar a una fuente con licencia cuando el proyecto tenga financiamiento.

---

## El ecosistema ArgStats

Este repositorio es la parte visible. Los datos llegan a través de otros dos proyectos que escriben en la misma base:

| Repositorio | Rol |
|---|---|
| [arg-football-scrapper](https://github.com/smalirat/arg-football-scrapper) | El repositorio central: scrapers y ETL por fuente (FotMob, Kaggle, Football-Data.co.uk), cargas históricas y chequeos de la base. |
| [argstats-n8n](https://github.com/smalirat/argstats-n8n) | Pipeline semanal orquestado con n8n que mantiene al día todas las competiciones. |
| **arg-stats** (este) | El sitio web y su API. |

```
 arg-football-scrapper ──┐
   (cargas históricas)   │ escriben ┌──────────────┐   lee    ┌──────────────┐        ┌──────────────┐
                         ├────────► │ PostgreSQL   │ ◄─────── │ API Express  │ ◄───── │ Astro (SSR)  │ ◄── navegador
 argstats-n8n ───────────┘          │ (Supabase)   │          │ :3000        │        │ :4321        │
   (actualización semanal)          └──────────────┘          └──────────────┘        └──────────────┘
```

## Qué hace

- **Competiciones:** tabla de posiciones (con zonas y playoffs), resultados por fecha y líderes de la temporada:
  goles, asistencias, xG, xA, puntaje y decenas de métricas por jugador.
- **Clubes:** resumen, partidos, plantel con minutos y goles por jugador, estadísticas del equipo e historial de
  posiciones. Las tablas de plantel y de jugador se exportan a CSV.
- **Jugadores:** resumen de carrera, estadísticas por competición y temporada, todos sus partidos, mapa de tiros con
  xG y un **informe de scouting**: percentiles por 90 minutos contra los jugadores de su misma línea, competición y
  temporada.
- **Partidos:** alineaciones, eventos, estadísticas de equipo, tiros y momentum.
- **Búsqueda** de jugadores y clubes, índice de la A a la Z y partidos por fecha.
- **Cobertura de datos:** cada competición muestra qué tiene la base de sus partidos (estadísticas de jugadores, de
  equipo, tiros, alineaciones), porque la fuente no publica el mismo detalle en todas las categorías.
- **Historial** (campeones desde 1931, tabla histórica, récords, archivo de temporadas): hecho y oculto detrás de una
  variable (`HISTORIAL_VISIBLE=1`) hasta completar los datos históricos.

## Decisiones técnicas

- **Renderizado en el servidor.** Astro arma cada página en el servidor con `@astrojs/node`. El navegador nunca habla
  con la API ni con la base: solo recibe HTML y los archivos estáticos con hash.
- **API en capas.** Express 5 con rutas → controladores → servicios. Los errores pasan por un único manejador
  (`AppError`, `catchAsync`) y los IDs se validan antes de llegar a la base.
- **Paginado contra PostgREST.** Supabase devuelve como máximo 1.000 filas por consulta. `traerTodo` recorre todas las
  páginas y `traerTodoEnParalelo` primero cuenta y después pide todas a la vez, para las tablas grandes.
- **Caché en memoria para los cálculos caros.** Los índices y los rankings por temporada se calculan una vez y se
  guardan unos minutos (`conCache`). Si llegan varios pedidos juntos, comparten el cálculo en curso en vez de repetirlo.
- **Un solo modelo de datos para todas las fuentes.** Los partidos de FotMob y los de datasets históricos están en las
  mismas tablas, así que el sitio no necesita saber de dónde vino cada uno.

## Despliegue

Corre gratis en una VM **Always Free de Oracle Cloud** (Ubuntu 24.04, 1 GB de RAM):

- **Caddy** adelante: HTTPS automático (Let's Encrypt), compresión, cabeceras de seguridad, y los archivos de
  `/_astro/*` servidos directo del disco con caché de un año. Los dominios anteriores redirigen al actual.
- **systemd** corre el backend y el frontend con un usuario sin privilegios, aislados y con límites de memoria
  pensados para la máquina.
- **Versiones en carpetas con vuelta atrás automática.** `deploy/desplegar.ps1` compila el sitio, lo empaqueta, lo sube
  por SSH y corre `instalar.sh`. Cada versión queda en su carpeta y un enlace apunta a la que está activa. Si la nueva
  no responde a los chequeos en un minuto, vuelve sola a la anterior. Se guardan las últimas 3.
- **Dominio gratis** en DuckDNS, y un timer diario que consulta la API para que Supabase no pause el proyecto gratuito
  por inactividad.
- `deploy/oci_crear_vm.py` crea la VM, la subred y las reglas de firewall con el SDK de OCI, así el servidor se puede
  rearmar desde cero.

## CI/CD

GitHub Actions, gratis para repositorios públicos:

| Workflow | Cuándo | Qué hace |
|---|---|---|
| [CI](../.github/workflows/ci.yml) | En cada push y PR | Chequeo de sintaxis y tests del backend (`node:test`), build del frontend, `npm audit` de las dependencias de producción (corta con altas o críticas) y gitleaks sobre todo el historial. |
| [Deploy](../.github/workflows/deploy.yml) | Cuando el CI pasa en `master`, o a mano | Espera la aprobación del environment `production`, compila el frontend, arma el paquete y lo entrega a la VM por SSH. El servidor lo instala con vuelta atrás automática y el workflow verifica que el sitio responda. |
| [CodeQL](../.github/workflows/codeql.yml) | En cada push, PR y una vez por semana | Análisis estático de seguridad (`security-extended`) del backend y el frontend. |
| [Monitoreo](../.github/workflows/monitoreo.yml) | Cada 30 minutos | Prueba el sitio. Si está caído abre un issue "Sitio caído" (GitHub avisa por mail) distinguiendo si falla el servidor o la base; lo cierra cuando vuelve. |

[Dependabot](../.github/dependabot.yml) abre PRs con actualizaciones de npm y de Actions (las de seguridad enseguida,
el resto agrupadas por semana), y cada una pasa por el CI.

**Llave de despliegue con comando forzado.** La llave del CI no es una consola: en el servidor está atada a
`deploy/recibir-version.sh`, que solo acepta un `.tar.gz` por stdin y lo instala con el `instalar.sh` del propio
servidor. Si la llave se filtrara, no serviría para correr comandos, y la versión corre con el usuario sin privilegios
de la app. La host key de la VM está fijada en el workflow (`StrictHostKeyChecking=yes`).

## Seguridad

- **Superficie mínima:** a internet solo escucha Caddy (80/443). La API escucha en `127.0.0.1` y no tiene CORS: el
  navegador nunca habla con ella.
- **Cabeceras:** HSTS, Content Security Policy, `X-Frame-Options`, `nosniff`, `Referrer-Policy` y
  `Permissions-Policy`; sin `Server` ni `X-Powered-By`.
- **Datos de solo lectura:** la API usa la clave pública de Supabase y las tablas solo permiten lectura (RLS).
- **Servidor:** los dos servicios aislados con systemd (sistema de solo lectura, sin privilegios nuevos ni
  capabilities), SSH solo con llave y sin root, fail2ban y parches de seguridad automáticos todos los días.
- **Errores de la API:** en producción no muestran el stack ni detalles internos, y los IDs se validan antes de llegar
  a la base.

Para reportar una vulnerabilidad, ver [SECURITY.md](../SECURITY.md).

## Estructura

```
├── app-arg-stats/
│   ├── backend/            API en Express
│   │   ├── server.js
│   │   └── src/            config · routes · controllers · services · middlewares · utils · data
│   └── frontend/           Sitio en Astro
│       └── src/            pages · components · layouts · lib (cliente de la API, URLs, columnas, formato)
├── .github/                Workflows (CI, Deploy, CodeQL, Monitoreo) y Dependabot
├── deploy/
│   ├── oci_crear_vm.py         Crea la VM en Oracle Cloud (SDK de OCI)
│   ├── preparar-servidor.sh    Node, Caddy, servicios de systemd, firewall y endurecimiento (una sola vez)
│   ├── instalar.sh             Instala una versión en el servidor, con vuelta atrás
│   ├── recibir-version.sh      Comando forzado de la llave del CI: recibe e instala una versión
│   ├── autorizar-ci.sh         Autoriza la llave de despliegue del CI en el servidor
│   └── desplegar.ps1           Compilar + subir + instalar a mano, desde Windows
└── library/                Script de migración inicial (cliente de Supabase)
```

## Correrlo en local

Requiere Node.js 22.12+ y acceso a una base de ArgStats (la arma
[arg-football-scrapper](https://github.com/smalirat/arg-football-scrapper)).

```bash
# API: http://localhost:3000
cd app-arg-stats/backend
npm install
# .env con SUPABASE_URL y SUPABASE_PUBLISHABLE_KEY (clave pública: las tablas solo permiten lectura)
npm run dev
npm test                    # no necesita la base

# Sitio: http://localhost:4321
cd ../frontend
npm install
cp .env.example .env        # API_URL=http://localhost:3000
npm run dev
```
