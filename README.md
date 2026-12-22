# SignalIQ RCA — Read-Only AI Agentic Incident Detection & Root Cause Diagnosis

Built for **IIT Madras–FedEx SMART Centre (Shaastra FedEx Hackathon) — Level 1: Detection and Root Cause Diagnosis**.

## Problem Statement

Modern microservices platforms emit high-volume metrics, logs, and dependency telemetry, yet on-call engineers still spend critical minutes manually correlating spikes across dashboards to determine *what* broke, *where* it originated, and *why* it happened. **SignalIQ RCA** solves this with a strictly **read-only** AI agentic workflow that continuously monitors live telemetry, detects statistical anomalies, executes read-only `GET` investigations across metrics, logs, database stats, and service topology, and outputs a structured root cause diagnosis with a transparent confidence score and verifiable evidence—without ever mutating production systems.

## Architecture

```mermaid
flowchart LR
    T["Live Target / Prometheus (:9090)<br/>Metrics · Logs · pg_stat · Topology"] -->|"Read-only GET tools<br/>(READ_ONLY_TOOLS)"| A["Agent Orchestrator<br/>1. Observe & Detect<br/>2. Investigate<br/>3. Diagnose<br/>4. Evidence & Verify"]
    A -->|"Append SHA-256 hash"| L["backend/audit_log.jsonl<br/>(GET /api/audit)"]
    A -->|"Structured JSON"| D["Diagnosis Output<br/>what · where · why<br/>confidence [0..1] · evidence · causal_chain"]
    D -->|"React + TypeScript UI"| UI["SignalIQ Console<br/>AI Investigation · Evidence Vault · Audit Log"]
    H["Demo Control Plane<br/>POST /demo/inject/{mode}<br/>(DEMO_MODE=true)"] -.->|"Local demo harness only<br/>NEVER called by agent"| T
```

## Read-Only Guarantee

SignalIQ is **strictly read-only** against every system it investigates:
- Every agent tool is registered in `READ_ONLY_TOOLS` (`backend/agent.py`) with `method="GET"` and `read_only=True`.
- A runtime guardrail (`validate_readonly_tool`) raises `ValueError` if any mutating HTTP method (`POST`, `PUT`, `PATCH`, `DELETE`) or `/demo/inject` endpoint is registered.
- Every tool call is recorded in `backend/audit_log.jsonl` with `{ts, incident_id, tool, method, args, result_hash_sha256, ok}` and exposed via `GET /api/audit`.
- See [READ_ONLY_POLICY.md](READ_ONLY_POLICY.md) for the full policy and automated test guarantees.

> **Important:** `POST /demo/inject/{mode}` is a **local demo control plane** used only by presenters/judges to trigger simulated faults. It is gated by `DEMO_MODE` (default `true`; returns `403` when `DEMO_MODE=false`) and is **never** in the agent's tool registry.

## Confidence Methodology

Diagnosis confidence is computed explicitly in `[0.0, 1.0]` (not hardcoded) using a weighted linear combination:

$$\text{confidence} = \text{clamp}_{[0,1]}\left(w_1 \cdot \text{anomaly\_strength} + w_2 \cdot \text{evidence\_coverage} + w_3 \cdot \text{causal\_consistency} + w_4 \cdot \text{agent\_certainty}\right)$$

Default weights:
- `anomaly_strength` ($w_1 = 0.30$): normalized peak z-score / deviation magnitude relative to threshold $\sigma$
- `evidence_coverage` ($w_2 = 0.30$): fraction of diagnostic hypotheses/pillars backed by $\ge 1$ supporting artifact
- `causal_consistency` ($w_3 = 0.25$): temporal alignment of cause preceding effect and availability of dependency telemetry
- `agent_certainty` ($w_4 = 0.15$): deterministic rule-match certainty score

Confidence bands in the UI: `< 0.50` (amber / uncertain), `0.50–0.74` (blue / moderate), `>= 0.75` (green / high).

## API Endpoints

| Method | Path | Read-Only? | Purpose |
| --- | --- | --- | --- |
| `GET` | `/metrics` | Yes | Prometheus text exposition scrape endpoint |
| `GET` | `/api/health` | Yes | Backend & Prometheus reachability + current fault mode |
| `GET` | `/api/target/metrics/history` | Yes | Rolling time-series telemetry arrays |
| `GET` | `/api/target/logs` | Yes | Recent structured application log buffer |
| `GET` | `/api/target/topology` | Yes | Service dependency graph (nodes & edges) |
| `GET` | `/api/agent/investigate` | Yes | Run 4-stage read-only AI RCA workflow & return `diagnosis` JSON |
| `GET` | `/api/audit` | Yes | Read recent agent tool-call audit log entries |
| `POST` | `/demo/inject/{mode}` | No (Demo Control Plane) | Inject/reset demo faults on target app (gated by `DEMO_MODE`; never called by agent) |

## Quickstart

See [docs/SETUP.md](docs/SETUP.md) for full fresh-clone instructions.

### Windows
- **Frontend**: Double-click `start.bat` (or run `npm install && npm run dev`)
- **Backend**: Double-click `backend\start-backend.bat` (or activate `backend\.venv` and run `uvicorn main:app --reload --port 8000`)

### macOS / Linux
```bash
chmod +x start.sh backend/start-backend.sh
make install
./start.sh
```

### Optional: Real Prometheus (Docker)
```bash
cd backend
docker compose up -d
```
Prometheus runs at `http://localhost:9090` and scrapes `http://host.docker.internal:8000/metrics`. The agent automatically switches from the target fallback to Prometheus `GET /api/v1/query_range`.

## Demo Script: PostgreSQL Pool Spike

1. Start the backend (`http://127.0.0.1:8000`) and frontend (`http://localhost:5173`).
2. Open **Signal Analyzer** (`#ingest`) and click **Check Connection** to confirm the FastAPI backend is reachable.
3. Under **Demo target fault injection** (*Demo control plane (not used by agent)*), click **DB Pool**.
4. Click **Run Read-Only Agent (GET)** — the backend detects the `orders_p95_latency_ms` spike, queries logs, `pg_stat_activity`, and topology, computes confidence, and creates the incident.
5. Click **Open Investigation** to walk through the 4 stages:
   - **Observe & Detect**: z-score breach and baseline comparison
   - **Investigate**: expandable read-only `GET` queries and raw JSON responses
   - **Diagnose Root Cause**: `what` / `where` / `why`, confidence badge, 4-component breakdown bars, and causal chain timeline
   - **Evidence & Verify**: structured evidence items (`metric`, `db_stat`, `log`, `topology`) with expandable `raw_ref`
6. Open **Audit Log** (`#audit`) to verify all tool calls are `GET` with `0 writes` and SHA-256 hashes.

## Testing

```bash
# macOS / Linux
make test

# Windows
backend\.venv\Scripts\pytest.exe -q
```

## Level 2 Readiness

SignalIQ's structured `Diagnosis` schema (`docs/diagnosis.schema.json`) and read-only audit trail are designed to extend cleanly to **Level 2: Remediation Recommendation + Human Approval**, where a separate advisory stage proposes reversible runbook actions that require explicit human-in-the-loop sign-off before execution.
