#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
export PATH="$HOME/.cargo/bin:$PATH"

if ! command -v cargo >/dev/null 2>&1; then
  echo "Error: cargo not found. Install Rust via https://rustup.rs" >&2
  exit 1
fi

if ! command -v cargo-watch >/dev/null 2>&1; then
  echo "Error: cargo-watch not found. Install it once with:" >&2
  echo "  cargo install cargo-watch" >&2
  exit 1
fi

if ! command -v npm >/dev/null 2>&1; then
  echo "Error: npm not found. Install Node.js 20+ first." >&2
  exit 1
fi

# Local development defaults (override any value from your shell, e.g. DATABASE_URL=... ./dev.sh).
export BIND_ADDR="${BIND_ADDR:-127.0.0.1:8080}"
export DATABASE_URL="${DATABASE_URL:-mysql://replay:replay_secret@127.0.0.1:3306/session_replay}"
export DATA_DIR="${DATA_DIR:-$ROOT_DIR/data/replays}"
export SDK_DIST_DIR="${SDK_DIST_DIR:-$ROOT_DIR/sdk/dist}"
export DASHBOARD_ORIGIN="${DASHBOARD_ORIGIN:-http://localhost:5173,http://127.0.0.1:5173}"
export RUST_LOG="${RUST_LOG:-replay_backend=info,tower_http=warn}"

DASHBOARD_HOST="${DASHBOARD_HOST:-127.0.0.1}"
DASHBOARD_PORT="${DASHBOARD_PORT:-5173}"

mkdir -p "$DATA_DIR"

if [[ ! -f "$SDK_DIST_DIR/replay.umd.js" ]]; then
  echo "[sdk] Building SDK bundle (first run)..."
  (
    cd "$ROOT_DIR/sdk"
    [[ -d node_modules ]] || npm install
    npm run build
  )
fi

if [[ ! -d "$ROOT_DIR/dashboard/node_modules" ]]; then
  echo "[react] Installing dashboard dependencies (first run)..."
  (cd "$ROOT_DIR/dashboard" && npm install)
fi

BACKEND_PID=""
FRONTEND_PID=""

cleanup() {
  trap - INT TERM EXIT
  echo ""
  echo "Stopping Rust backend and React dev server..."
  for pid in "$BACKEND_PID" "$FRONTEND_PID"; do
    if [[ -n "$pid" ]] && kill -0 "$pid" 2>/dev/null; then
      pkill -TERM -P "$pid" 2>/dev/null || true
      kill -TERM "$pid" 2>/dev/null || true
    fi
  done
  wait 2>/dev/null || true
}
trap cleanup INT TERM EXIT

echo "Starting SessionReplay dev servers (Ctrl+C to stop)..."
echo "  Rust API  (watch): http://$BIND_ADDR"
echo "  React UI  (Vite) : http://$DASHBOARD_HOST:$DASHBOARD_PORT"

(
  cd "$ROOT_DIR/backend"
  exec cargo watch -w src -w migrations -w Cargo.toml -x run
) &
BACKEND_PID=$!

(
  cd "$ROOT_DIR/dashboard"
  exec npm run dev -- --host "$DASHBOARD_HOST" --port "$DASHBOARD_PORT" --strictPort
) &
FRONTEND_PID=$!

wait "$BACKEND_PID" "$FRONTEND_PID"
