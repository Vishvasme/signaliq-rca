# Fresh-Clone Setup Guide

This guide covers setting up and running **SignalIQ RCA** on **Windows**, **macOS**, and **Linux**.

## Prerequisites
- **Node.js 18+** and `npm`
- **Python 3.10+** (tested on Python 3.12)
- *(Optional)* **Docker Desktop** if you want to run a real Prometheus container alongside the backend

---

## Windows (PowerShell / CMD)

1. **Install frontend dependencies & start UI:**
   ```bat
   npm install
   npm run dev
   ```
   Or double-click `start.bat`.

2. **Install backend dependencies & start FastAPI:**
   ```bat
   cd backend
   python -m venv .venv
   .venv\Scripts\activate
   pip install -r requirements.txt
   uvicorn main:app --reload --host 127.0.0.1 --port 8000
   ```
   Or double-click `backend\start-backend.bat`.

3. **Run backend tests:**
   ```bat
   backend\.venv\Scripts\pytest.exe -q
   ```

---

## macOS / Linux

1. **Make scripts executable (first time only):**
   ```bash
   chmod +x start.sh backend/start-backend.sh
   ```

2. **Install dependencies:**
   ```bash
   make install
   ```

3. **Start both backend and frontend:**
   ```bash
   ./start.sh
   # or: make dev
   ```

4. **Or run separately:**
   ```bash
   make backend
   make frontend
   ```

5. **Run backend tests:**
   ```bash
   make test
   ```

---

## Optional: Real Prometheus (Docker)

With the FastAPI backend running on port `8000`:
```bash
cd backend
docker compose up -d
```
Prometheus will scrape `http://host.docker.internal:8000/metrics` every 5 seconds and be available at `http://localhost:9090`.

## Environment Variables
| Variable | Default | Description |
| --- | --- | --- |
| `PROMETHEUS_URL` | `http://127.0.0.1:9090` | Prometheus base URL (falls back to target app if unreachable). |
| `DEMO_MODE` | `true` | Gates `POST /demo/inject/{mode}`. Set to `false` to disable fault injection (`403`). |
