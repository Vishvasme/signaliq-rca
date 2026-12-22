#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
cd "$ROOT_DIR"

if [ ! -d "node_modules" ]; then
  echo "Installing frontend dependencies (first time only)..."
  npm install
fi

echo "Starting SignalIQ Backend (http://127.0.0.1:8000)..."
(cd "$ROOT_DIR/backend" && bash start-backend.sh) &
BACKEND_PID=$!

cleanup() {
  echo ""
  echo "Stopping SignalIQ Backend (PID $BACKEND_PID)..."
  kill "$BACKEND_PID" 2>/dev/null || true
}
trap cleanup EXIT INT TERM

echo "Starting SignalIQ Frontend at http://localhost:5173 ..."
npm run dev
