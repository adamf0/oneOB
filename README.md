# SessionReplay: Self-Hosted Session Replay and UX Friction Analytics

Self-hosted DOM session replay, DevTools telemetry (console, network headers/payloads, localStorage/sessionStorage), and automated UX friction detection designed for a single 8 vCPU / 8 GB RAM / 200 GB SSD Linux VPS.

## Workspace Layout

- `backend/`: Rust API and ingestion service (`axum`, `tokio`, `sqlx` MariaDB/MySQL driver, `zstd` frame-chunked storage, Argon2 + JWT RBAC, 30-day rolling retention worker).
- `sdk/`: TypeScript browser tracker (`@replay/sdk`) built into ESM, CJS, and standalone UMD `<script>` bundles with `rrweb`, console/error, fetch/XHR, storage, rage/dead-click detection, `CompressionStream('gzip')`, and `sendBeacon` transport.
- `dashboard/`: React 19 + TypeScript + Tailwind CSS console (`ProblemFinder`, real-time WebSocket `SessionsList` grouped by date and visitor, `SessionPlayer` with native `rrweb` `Replayer`, 6-lane timeline, 60fps cursor overlay, slow request/render indicators, and time-synced DevTools Inspector, `Projects`, interactive `Docs`, `TeamUsers`, `Login`).
- `deploy/`: Production `Caddyfile` and multi-stage static web image.
- `dev.sh`: One-command local development script that runs Rust (`cargo watch`) and React (`vite`) together.
- `scripts/publish-sdk-git.sh`: Builds `sdk/` and publishes a prebuilt, zero-dependency package to the `sdk-dist` Git branch and `sdk-v<version>` tag for direct `npm install` from Git.
- `docker-compose.yml`: Single-VPS production stack (MariaDB 11.4 + Rust backend + Caddy) capped under 1.3 GB total RAM.

## Storage Architecture

Each session writes to `<DATA_DIR>/<YYYY-MM-DD>/<project_id>/<session_id>.rrz`. Every incoming ingest batch appends one frame:

```text
[4-byte u32 little-endian compressed_len][Zstandard-compressed NDJSON frame]
```

- Ingestion appends in O(1) without reading or recompressing earlier chunks.
- Playback streams frame-by-frame with a fixed read buffer so memory stays flat even on long sessions.
- Background cleanup deletes expired MariaDB records and `.rrz` files past each project's retention window (capped at 30 days) and prunes empty date directories.

## Quick Production Deploy (Ubuntu VPS + Docker Compose)

1. Copy `.env.example` to `.env` and set strong secrets (`MARIADB_ROOT_PASSWORD`, `MARIADB_PASSWORD`, `JWT_SECRET`, `ADMIN_PASSWORD`, `SITE_ADDRESS`, `DASHBOARD_ORIGIN`).
2. Start the stack:

```bash
docker compose up -d --build
```

3. Sign in at `http://<SITE_ADDRESS>/login` using `ADMIN_EMAIL` / `ADMIN_PASSWORD`, create a project under **Projects**, and paste the generated snippet into your app.
4. *(Optional)* Enable the hybrid OpenTelemetry Collector (`deploy/otel-collector-config.yaml`) to fan out backend traces to both SessionReplay (`POST /v1/traces`) and Tempo/Jaeger:

```bash
REPLAY_PROJECT_KEY=pk_live_... docker compose --profile otel up -d
```

## Universal SDK Integration

Full installation, framework guides (**HTML**, **Laravel**, **React**, **Next.js**, **Svelte / SvelteKit**, **Qwik**, **Astro**, **Vue / Nuxt**, and others), SDK API reference, privacy controls, and **Session UUID v4** backend forwarding (`X-Session-Replay-Id`) are available in:

- In-app interactive guide: **Docs** (`/docs`) or **Projects** (`/projects`) with your live `pk_live_...` key pre-filled.
- Repository guide (Indonesian): [docs/INTEGRATION.md](docs/INTEGRATION.md).
- **OpenTelemetry Hybrid Tracing:** See [docs/INTEGRATION.md](docs/INTEGRATION.md) or `/docs#opentelemetry` for setup.

```text
Browser SDK (POST /api/orders)
  ├── Header: X-Session-Replay-Id: <uuid-sesi>
  └── Header: traceparent: 00-<trace_id>-<span_id>-01   (per request)
        │
        ▼
Backend App (Laravel / Node / Go / Rust / Python) + OpenTelemetry SDK
  ├── Root span (HTTP POST /api/orders) -> attribute session.replay.id
  ├── Child span (SQL query: SELECT/INSERT ...) -> duration ms
  ├── Child span (business logic / service / Redis) -> duration ms
  └── Span event (debug.dump / error) -> redacted key-value / JSON
        │
        ▼  (OTLP gRPC :4317 / HTTP :4318)
OpenTelemetry Collector (deploy/otel-collector-config.yaml)
  ├──► SessionReplay POST /v1/traces (OTLP/HTTP JSON + gzip -> MariaDB trace_spans)
  └──► Grafana Tempo / Jaeger (optional fan-out via otlp/secondary)
        ▲
        │  GET /api/sessions/{id}/traces
SessionPlayer -> DevTools -> Network -> POST /api/orders card
  └── TRACE badge + span waterfall (SQL query, logic, redacted variable dump)
```

### Plain HTML, Laravel Blade, or Inertia

```html
<script
  src="https://replay.yourdomain.com/sdk/replay.umd.js"
  data-project-key="pk_live_..."
  data-endpoint="https://replay.yourdomain.com/v1/ingest"
  defer
></script>
```

Call `window.SessionReplay?.identify(userId, email)` after authentication if you want sessions tagged with your user ID. Every session generates an RFC 4122 UUID v4 (read via `window.SessionReplay?.getSessionId()` and forwarded automatically as `X-Session-Replay-Id` on same-origin `fetch` and `XHR` requests; use `data-propagate-origins` for cross-origin APIs you own).

### React, Next.js, or Vue (ESM via Git)

Publish the prebuilt SDK to branch `sdk-dist` + tag `sdk-v0.1.0` (automatically via `.github/workflows/publish-sdk.yml` when bumping `sdk/package.json` on `main`, or manually):

```bash
./scripts/publish-sdk-git.sh git@github.com:USER/SessionReplay.git
```

Install directly from Git in any JS/TS app (`npm`, `pnpm`, `yarn`, or `bun`):

```bash
npm install github:USER/SessionReplay#sdk-v0.1.0
```

```ts
import { initReplay, identify } from '@replay/sdk';

initReplay({
  projectKey: 'pk_live_...',
  endpoint: 'https://replay.yourdomain.com/v1/ingest',
});

identify(user.id, user.email);
```

## Local Development

### Prerequisites

- **Rust** (with `cargo-watch` for auto-reload):
  ```bash
  cargo install cargo-watch
  ```
- **Node.js 20+** and **npm**.
- **MariaDB / MySQL** running locally (default `mysql://replay:replay_secret@127.0.0.1:3306/session_replay`).

### Quick Start (Rust Watch + React Vite)

Run both the Rust backend (`cargo watch -w src -w migrations -w Cargo.toml -x run`) and the React dashboard (`vite` with HMR on port `5173`) from one terminal:

```bash
./dev.sh
```

- **Dashboard Console:** http://127.0.0.1:5173/problems (default local login: `admin@replay.local` / `ChangeMeNow!123`; change `ADMIN_PASSWORD` in production; proxies `/api`, `/api/ws/*`, `/v1`, `/health`, and `/sdk` to `127.0.0.1:8080`).
- **Rust Backend API:** http://127.0.0.1:8080/health (automatically rebuilds/restarts on changes in `backend/src`, `backend/migrations`, or `backend/Cargo.toml`).
- On the first run, `./dev.sh` automatically builds `sdk/dist/replay.umd.js` if missing and runs `npm install` in `dashboard/` if `node_modules/` is absent.
- Press `Ctrl+C` to stop both processes cleanly.
- To override connection settings (note: `.env` is configured for Docker Compose, while `./dev.sh` uses `backend/src/config.rs` local defaults):

```bash
DATABASE_URL="mysql://root@127.0.0.1:3306/session_replay" ./dev.sh
```

### Manual Steps (Separate Terminals)

```bash
# 1. Build SDK
cd sdk && npm install && npm test && npm run build

# 2. Start Rust backend with auto-reload (requires MariaDB/MySQL DATABASE_URL)
cd ../backend
DATABASE_URL="mysql://replay:replay_secret@127.0.0.1:3306/session_replay" \
SDK_DIST_DIR="../sdk/dist" \
cargo watch -w src -w migrations -w Cargo.toml -x run

# 3. Start Dashboard dev server
cd ../dashboard && npm install && npm run dev
```
