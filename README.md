# CANBus Processor Web

Browser-based tool that turns Vector ASC CAN logs and a DBC file into an EV efficiency report, interactive charts, and Excel/PNG/CSV exports. All processing runs on the user's device; the server only hosts static files.

Personal portfolio project. Web port of an internal desktop tool.

## Features

- Tool-first landing: drop a DBC and ASC logs, folders, or `.zip` files anywhere on the page.
- DBC loader: UTF-8, GBK/GB18030, Windows-1252; 29-bit IDs without the extended flag; multiplexed signals; unsupported signals explained.
- Signal picker with templates, categories, search, sample-file sparklines, and a detail drawer.
- Feasibility check (memory and time estimate) with one-click suggestions.
- Report: efficiency per day (V × I and SOC), insights, energy flow, running hours, efficiency window, per-file table, synchronized signal charts with zoom and raw frames, data quality.
- Export: Excel report, PNG charts in a ZIP, time-series and raw-data CSV, saved to a folder or downloaded as a ZIP. Same file layout as the desktop app (`docs/OUTPUT_SPEC.md`).
- Local library: analyses, vehicles, saved DBC files, storage management. Works offline after the first visit.

Status per requirement: [docs/IMPLEMENTATION_STATUS.md](docs/IMPLEMENTATION_STATUS.md).

## Architecture

Event-driven and client-only (`docs/TDD.md`):

```
UI (React) --command--> engine worker (parse, decode, aggregate, efficiency) --event--> event bus --> stores (reducers)
           --command--> export worker (XLSX, CSV, PNG, ZIP)                  --event--> event bus --> toasts
Storage: IndexedDB (analyses, grids, raw frames, vehicles, templates, DBC files)
Hosting: static files only (see public/_headers)
```

## Run

```bash
npm install
npm run dev          # http://localhost:5173
npm test             # unit tests
npm run typecheck
npm run lint
```

End-to-end check in a local Chrome with synthetic data:

```bash
npm run fixtures                 # writes ./fixtures (synthetic, git-ignored)
npm run build && npm run preview # second terminal, port 4173
npm run e2e                      # screenshots and export.zip in ./.smoke
npm run bench                    # engine throughput
```

## Structure

```
src/
  core/      command and event contracts, event bus, IndexedDB, data model
  engine/    engine worker: DBC, ASC, ZIP, decode, aggregation, efficiency, estimate, run
  export/    export worker: XLSX writer, PNG charts, folder/ZIP output
  app/       engine and export clients (command bus), stores and reducers
  pages/     routes (landing, new-analysis flow, report tabs, library)
  ui/        shared UI pieces and charts
docs/        PRD, test cases, output spec, design handoff, technical design, status
design/      final Stitch design (HTML, screenshots, design system, prompts)
scripts/     fixture generator, smoke and end-to-end checks, benchmark
```

## Deploy

Static hosting that can set headers (Cloudflare Pages, Netlify, Vercel) or self-hosted with Docker. `public/_headers` and `docker/security-headers.conf` set cross-origin isolation, a strict CSP, and caching. GitHub Pages cannot set these headers.

### Docker (VPS + Traefik)

Production uses a multi-stage build (`node:24-slim` builder → `nginxinc/nginx-unprivileged:1.27-alpine` listening on port `3000` with `/healthz`) attached to external network `proxy_net`:

```bash
docker compose up -d --build
```

To update after pulling new commits:

```bash
git pull && docker compose up -d --build
```

### Docker (Local Preview & Dev)

Without Traefik / `proxy_net`:

```bash
# Production build served on http://localhost:3000
docker compose -f docker-compose.local.yml up --build

# Optional Vite dev server with HMR on http://localhost:5173
docker compose -f docker-compose.local.yml --profile dev up --build canbus-dev
```

### CI/CD (GitHub Actions + GHCR + Tailscale VPS)

`.github/workflows/deploy.yml` runs on `push` / `pull_request` to `main` (and `workflow_dispatch`):

1. **`ci`**: `typecheck`, `lint`, `test`, `build`.
2. **`build-and-verify`**: builds the `linux/amd64` production Docker image, runs `npm run smoke:docker` (health, SPA fallback, security & cache headers) and `npm run e2e` against the running container, then pushes `ghcr.io/jauzi-anything/easy-canbus-analytics:latest` and `:sha-<commit>` on non-PR runs.
3. **`deploy`** *(enabled only when Repository Variable `ENABLE_AUTO_DEPLOY=true`)*: joins Tailscale via OAuth (`tag:ci`), SSHes to the VPS (`deploy` user), runs `docker compose pull && docker compose up -d` in `VPS_APP_DIR` (default `/opt/canbus`), waits for container `healthy` status, and prunes old images.

Required GitHub **Secrets** (for `deploy`): `TS_OAUTH_CLIENT_ID`, `TS_OAUTH_SECRET`, `VPS_HOST`, `VPS_USER`, `VPS_SSH_KEY`, and optionally `VPS_PORT` (default `22`).  
Optional GitHub **Variables**: `ENABLE_AUTO_DEPLOY` (`true` once VPS migration is ready), `VPS_APP_DIR` (default `/opt/canbus`).

## Rules

- No network requests with user data; no third-party scripts, fonts, or analytics at runtime.
- Components talk through commands and events only; no polling.
- Never commit company logs, DBC files, or desktop source. Use `npm run fixtures` for test data.
