# SignalIQ — Read-Only AI Agentic Incident Detection & Root Cause Diagnosis

Built for **Shaastra FedEx Hackathon 2027 — Level 1: Detection and Root Cause Diagnosis**.

> "Build an AI agentic workflow that takes an abnormal signal from a live data platform and works out what went wrong, where and why. Your agent should observe and detect, investigate, and diagnose the root cause with a confidence level and supporting evidence. It must be read-only against every system it investigates."

## Key Features

- **Operations Overview**: Dynamic system health score, 8 KPI cards, service status breakdown, multi-range telemetry charts (`15m`–`7d`) with interactive crosshair tooltips, and recent incidents table.
- **Live Monitoring & Anomaly Detection**: Real-time streaming telemetry with configurable rolling **mean + k·σ** (`2.5σ`–`5σ`) statistical detection rule, fault injection triggers, pause/resume/speed controls, shaded abnormal regions, and auto-incident creation.
- **Custom Signal Analyzer (Live Data Intake)**: Paste or load any metric time-series and optional application log snippet (JSON/CSV/plain numbers) to run live client-side z-score anomaly detection, log correlation, confidence scoring, and generate a full 4-stage investigation incident.
- **4-Stage Read-Only AI Investigation**:
  1. **Observe & Detect**: Observed vs baseline, deviation %, z-score, detection rule, and why flagged.
  2. **Investigate**: Step-by-step replay timeline (`Play / Pause / Back / Next / Restart / 0.5×–4×`) with expandable **read-only query & raw JSON response inspector** on every step.
  3. **Diagnose Root Cause**: Explicit What/Where/Why/Trigger/Affected summary, animated confidence score with transparent breakdown, clickable **Evidence Correlation Causal Chain SVG**, ranked alternative hypotheses, and honest handling of uncertain/insufficient-evidence incidents.
  4. **Evidence Vault**: Searchable & category-filterable evidence cards (`EV-xxx`), clipboard copy, analyst notes (persisted to `localStorage`), and challenge scorecard.
- **Service Architecture & Blast Radius**: Interactive SVG dependency topology map with animated fault propagation paths, clickable node inspector, and blast radius classification.
- **History & Side-by-Side Comparison**: Similar historical incidents plus dynamic side-by-side comparison of any two incidents.
- **Investigation Playground & Blind Challenge**: Inject scenarios or test yourself against a hidden anomaly with live accuracy scoring.
- **Diagnosis Reports & Exports**: Print-ready report with working **Export PDF** (via `jspdf`), **Export JSON**, **Export Markdown**, **Export Audit CSV**, and copy-to-clipboard actions.
- **Strictly Read-Only Audit Log & Guardrail Simulator**: Complete log of read-only operations (`0 writes`), interactive guardrail test buttons (`RESTART_SERVICE`, `ALTER_CONFIG`, `DELETE_ROWS`) that prove mutations are blocked and logged, and full permission matrix.
- **UX Polish**: Command Palette (`Ctrl/Cmd + K`), keyboard shortcuts (`?`, `Esc`), notifications popover, toast alerts, Light/Dark/System theme, 5 accent palettes, Comfortable/Compact density, Reduced Motion toggle, mobile responsive drawer, and full `localStorage` persistence.

## Running Locally

### Frontend (One-Click on Windows)
Double-click `start.bat` (or run manually):
```bash
npm install
npm run dev
```

### Live Backend (FastAPI + Optional Prometheus)
Double-click `backend/start-backend.bat` (requires Python 3.10+, no Docker needed):
- Backend API & Read-Only Agent: `http://127.0.0.1:8000`
- Prometheus scrape endpoint: `http://127.0.0.1:8000/metrics`
- Interactive API docs: `http://127.0.0.1:8000/docs`

Optional real Prometheus via Docker:
```bash
cd backend
docker compose up -d
```
See [backend/README.md](backend/README.md) for full details.

Build for production:

```bash
npm run build
npm run preview
```

## Notes

- Works **100% standalone** in your browser with simulated streams and custom payload analysis.
- When `backend/start-backend.bat` is running, use **Signal Analyzer → Connect Live Read-Only Backend** to query live telemetry, trigger faults on the demo target app, and run the strictly read-only Python RCA agent (auto-upgrading to real Prometheus when Docker is running).
