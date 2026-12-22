# SignalIQ Live Backend (FastAPI + Optional Prometheus)

A beginner-friendly, **strictly read-only** backend that connects real live metrics, logs, and optional Prometheus to the SignalIQ frontend.

## Quick Start (No Docker Required)

1. Install **Python 3.10+** (if not already installed).
2. Double-click `start-backend.bat` (or run manually):
   ```bash
   cd backend
   python -m venv .venv
   .venv\Scripts\activate   # macOS/Linux: source .venv/bin/activate
   pip install -r requirements.txt
   uvicorn main:app --reload --port 8000
   ```
3. Open SignalIQ → **Signal Analyzer** → **Connect Live Read-Only Backend** (`http://127.0.0.1:8000`) → click **Check Connection**.
4. Click a **Demo Target Fault** button (e.g., `DB Pool`), then click **Run Read-Only Agent** — the real Python agent detects the spike, queries logs + DB stats + topology, calculates confidence, and opens the full 4-stage investigation in SignalIQ!

## Optional: Plug In Real Prometheus (Docker)

With the FastAPI backend already running:
```bash
cd backend
docker compose up -d
```
- Prometheus UI: `http://localhost:9090`
- Scrapes `http://host.docker.internal:8000/metrics` every 5 seconds.
- The backend automatically detects Prometheus and switches the agent's metric source from `Target App /metrics/history` to **real Prometheus `GET /api/v1/query_range`**!

## Read-Only Guarantee

- **AI Agent endpoints (`/api/agent/*`, `/api/health`)** only execute HTTP **`GET`** read-only queries.
- **`POST /demo/inject/{mode}`** belongs solely to the simulated target application so judges can reproduce live spikes during a demo — the agent never calls it.
