#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
CERT_PATH="$("$ROOT_DIR/backend/.venv/bin/python" -c "import certifi; print(certifi.where())")"
export SSL_CERT_FILE="$CERT_PATH"
export REQUESTS_CA_BUNDLE="$CERT_PATH"

# Clean up any orphaned AURA backend process still holding port 8000
for pid in $(lsof -ti tcp:8000 2>/dev/null || true); do
  cmd="$(ps -p "$pid" -o command= 2>/dev/null || true)"
  if [[ "$cmd" == *"uvicorn"* || "$cmd" == *"aura-mentor"* || "$cmd" == *"app.main:app"* ]]; then
    echo "Stopping previous AURA backend process ($pid) on port 8000..."
    kill "$pid" 2>/dev/null || true
  fi
done
sleep 0.5

echo "Starting AURA Backend on http://127.0.0.1:8000 ..."
(
  cd "$ROOT_DIR/backend"
  exec ./.venv/bin/uvicorn app.main:app --host 127.0.0.1 --port 8000 --reload
) &
BACK_PID=$!

echo "Starting AURA Frontend..."
(
  cd "$ROOT_DIR/frontend"
  exec npm run dev
) &
FRONT_PID=$!

cleanup() {
  pkill -P "$BACK_PID" 2>/dev/null || true
  pkill -P "$FRONT_PID" 2>/dev/null || true
  kill "$BACK_PID" "$FRONT_PID" 2>/dev/null || true
}

trap cleanup EXIT INT TERM
wait
