#!/usr/bin/env bash
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
cd "$SCRIPT_DIR"

VENV_DIR=".venv"
if [ ! -d "$VENV_DIR" ] && [ -d "venv" ]; then
  VENV_DIR="venv"
fi

if [ ! -d "$VENV_DIR" ]; then
  echo "Creating Python virtual environment (first time only)..."
  python3 -m venv "$VENV_DIR"
fi

# shellcheck disable=SC1091
source "$VENV_DIR/bin/activate"

if [ ! -f "$VENV_DIR/.deps_installed" ]; then
  echo "Installing FastAPI dependencies (first time only)..."
  pip install -r requirements.txt
  echo "ok" > "$VENV_DIR/.deps_installed"
fi

echo ""
echo "Starting SignalIQ Read-Only Agent Backend at http://127.0.0.1:8000 ..."
echo "Prometheus scrape endpoint: http://127.0.0.1:8000/metrics"
echo "Swagger API docs:           http://127.0.0.1:8000/docs"
echo ""
exec uvicorn main:app --reload --host 127.0.0.1 --port 8000
