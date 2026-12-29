# SignalIQ RCA

**Detect. Investigate. Diagnose. Recommend. Gate.**

[![Level 2: Complete Solution](https://img.shields.io/badge/Level%202-Complete%20Solution-38BDF8?style=flat-square&logo=checkmarx&logoColor=white)](https://github.com/Vishvasme/signaliq-rca)
[![Read-Only: GET/SELECT](https://img.shields.io/badge/Read--Only-GET%20%2F%20SELECT-10B981?style=flat-square)](READ_ONLY_POLICY.md)
[![Approval Gate: Hard Stop](https://img.shields.io/badge/Approval%20Gate-Hard%20Stop-F59E0B?style=flat-square)](READ_ONLY_POLICY.md)
[![Tests: 4 Pytest Suites](https://img.shields.io/badge/Tests-4%20Pytest%20Suites-10B981?style=flat-square&logo=pytest&logoColor=white)](#automated-verification)
[![React + TypeScript + Vite](https://img.shields.io/badge/Frontend-React%20%2B%20TypeScript%20%2B%20Vite-38BDF8?style=flat-square&logo=react&logoColor=white)](#architecture--module-map)
[![FastAPI + Python 3.12](https://img.shields.io/badge/Backend-FastAPI%20%2B%20Python%203.12-009688?style=flat-square&logo=fastapi&logoColor=white)](#architecture--module-map)

Built for the **IIT Madras–FedEx SMART Centre Hackathon (Shaastra FedEx Hackathon) — Level 2: Complete Solution (Final Stage)**.

---

## Overview

**SignalIQ RCA** is an agentic Root Cause Analysis platform that unifies **Level 1** and **Level 2** incident response without ever mutating production systems:

- **Level 1 — Read-Only Detection & Root Cause Diagnosis:** Continuously observes live telemetry, detects statistically abnormal spikes (`mean + k·σ`), executes strictly `GET` / `SELECT`-only investigations across metrics, logs, PostgreSQL stats, and service topology, and outputs *what* broke, *where*, and *why* with an explicit confidence score and verifiable evidence.
- **Level 2 — Remediation Package, Sealed Audit Log & Hard Human Approval Gate:** Generates a risk-assessed `remediation_package` tailored to the diagnosed fault mode (ordered actions, risks & mitigations, impact & blast radius, read-only validation steps, rollback plan, and interactive What-If simulator), appends every tool call and human decision to a sealed SHA-256 JSONL audit log, and **hard-stops** at `status: "AWAITING_HUMAN_APPROVAL"` (`actions_applied: false`, `execution_blocked: true`).

---

## Architecture & Module Map

```mermaid
flowchart LR
    T["Data Sources<br/>Prometheus (:9090) / Fallback<br/>pg_stat_activity · Logs · Topology"] -->|"GET / SELECT only<br/>(backend/guard.py)"| B["FastAPI Backend (:8000)<br/>investigate.py · agent.py<br/>packages.py · main.py"]
    B -->|"Sealed SHA-256 chain"| A["backend/audit_log.jsonl<br/>(GET /api/audit)"]
    B -->|"Diagnosis + Remediation Pkg<br/>actions_applied: false"| UI["React + Vite UI (:5173)<br/>Level2Panel · LivePackage<br/>ApprovalsPage · AuditPage"]
    H["target_service.py<br/>POST /demo/inject/{mode}"] -.->|"Isolated demo harness<br/>NEVER called by agent"| T
```

### Backend (`backend/`)

| File | Responsibility |
| --- | --- |
| `backend/guard.py` | Enforces the read-only tool registry and blocks mutating operations (`POST`/`PUT`/`PATCH`/`DELETE`). |
| `backend/investigate.py` | Investigation orchestration across metrics, logs, DB stats, and topology. |
| `backend/packages.py` | Level 2 remediation package builder (actions, risks, impact, validation, rollback). |
| `backend/agent.py` | Anomaly detection (`mean + k·σ`), root cause correlation, and deterministic confidence scoring. |
| `backend/main.py` | FastAPI server, approval decision endpoints, `/api/audit`, and lightweight `GET /health` alias. |
| `backend/target_service.py` | Isolated demo target platform and fault-injection control plane (never callable by the agent). |
| `backend/audit_log.jsonl` | Sealed append-only SHA-256 audit log recording `GET`/`SELECT` tool calls and `DECISION` entries. |

### Frontend (`src/`)

| Area | Modules |
| --- | --- |
| **Pages** | `InvestigationPage.tsx`, `ApprovalsPage.tsx`, `AuditPage.tsx`, `OverviewPage.tsx`, `SignalIngestPage.tsx`, `ReportsPage.tsx`, `ArchitecturePage.tsx`, `IncidentsPage.tsx`, `MonitoringPage.tsx`, `HistoryPage.tsx`, `PlaygroundPage.tsx`, `SettingsPage.tsx` |
| **Level 2 Components** | `Level2Panel.tsx`, `LivePackage.tsx`, `WhatIfSimulator.tsx` |
| **UI & Charts** | `AIBackground.tsx`, `ai-theme.css`, `MetricChart.tsx`, `CommandPalette.tsx`, `Badges.tsx` |
| **Utils** | `remediation.ts`, `approval.ts`, `engine.ts`, `export.ts` |

---

## Live Demo Scenario (`db-pool`)

Verified end-to-end run: `POST /demo/inject/db-pool` → `GET /api/agent/investigate?sigma=4.0`.

| Field | Verified Value |
| --- | --- |
| **Metric** | `orders_p95_latency_ms` (`2878.7 ms` vs `285.9 ms` baseline, `7.5σ`) |
| **Root Cause (`what` / `where`)** | Database connection pool exhaustion at `orders-db / PostgreSQL DB (prod)` (`100/100 max_connections`) |
| **Confidence** | `93%` (`0.9347`) via `0.30*anomaly_strength + 0.30*evidence_coverage + 0.25*causal_consistency + 0.15*agent_certainty` |
| **Evidence (4)** | Metric p95 spike · `pg_stat_activity` (`100/100` active, `58` `idle_in_transaction`, `37` waiting) · Log pool timeout · Topology blast radius |
| **Causal Chain** | `scheduler/batch-export-daily` (`63` connections) → PostgreSQL DB (`100/100`) → Order Processing blocked/timeouts → API Gateway & Frontend latency/5xx spike |
| **Alternatives Ruled Out** | Network degradation (`4%`), CPU saturation (`2%`) |
| **Level 2 Approval Gate** | `status: "AWAITING_HUMAN_APPROVAL"`, `actions_applied: false`, `execution_blocked: true` |

> **Confidence Bands:** `< 50%` Uncertain · `50–74%` Moderate · `>= 75%` High Confidence

---

## API Endpoints

| Method | Path | Mode | Purpose |
| --- | --- | --- | --- |
| `GET` | `/health` | Read-only | Lightweight liveness check (`{"status": "ok"}`) |
| `GET` | `/api/health` | Read-only | Backend & Prometheus reachability + current fault mode |
| `GET` | `/api/agent/investigate` | Read-only | Runs Level 1 RCA and returns Level 2 `remediation_package` |
| `GET` | `/api/audit` | Read-only | Returns sealed append-only tool call and approval gate audit entries |
| `POST` | `/api/approvals/{incident_id}/decision` | Log-only (No Execution) | Records human `APPROVE`/`REJECT` decision (`method: "DECISION"`) to `audit_log.jsonl` |
| `GET` | `/api/approvals/{incident_id}` | Read-only | Retrieves recorded human approval decision(s) for an incident |
| `POST` | `/demo/inject/{mode}` | Demo Control Plane | Injects/resets faults on `target_service.py` (never called by the agent) |

---

## Automated Verification

Four `pytest` suites enforce the read-only, approval gate, audit seal, and end-to-end contracts:

- `tests/test_readonly_guard.py` — verifies read-only tool enforcement via `backend/guard.py`
- `tests/test_approval_gate.py` — verifies hard stop (`AWAITING_HUMAN_APPROVAL`, `actions_applied: false`, `execution_blocked: true`)
- `tests/test_audit_seal.py` — verifies SHA-256 hash-chain integrity on `backend/audit_log.jsonl`
- `tests/test_end_to_end.py` — verifies full inject → investigate → approve (log-only) → reset flow

```bash
# Backend automated verification
python -m pytest -q

# Frontend TypeScript check
npx tsc --noEmit
```

---

## Quick Start

1. **Clone the repository:**
   ```bash
   git clone https://github.com/Vishvasme/signaliq-rca.git
   cd signaliq-rca
   ```
2. **Start the frontend & backend:**
   - **Windows:** Run `start.bat` (frontend) and `backend\start-backend.bat` (backend)
   - **macOS / Linux:** Run `./start.sh`
3. **Open in browser:**
   - **SignalIQ Console:** `http://localhost:5173`
   - **Swagger API Docs:** `http://127.0.0.1:8000/docs`

---

## Supported Fault Modes

| Mode | Description |
| --- | --- |
| `db-pool` | PostgreSQL connection pool exhaustion (`100/100` active connections) |
| `downstream-api` | External payment API latency / timeout spike |
| `cpu-spike` | Authentication service CPU saturation from abnormal login burst |
| `queue-backlog` | Consumer lag with offline `pg_exporter` (demonstrates honest low confidence) |
| `healthy` / `reset` | Restores clean baseline telemetry |

---

## Honest Scope & Limitations

- **Optional Prometheus:** Prometheus (`:9090`) is optional; when unreachable, the backend transparently falls back to live rolling target telemetry.
- **Disclosed telemetry gaps:** Unavailable streams (such as PostgreSQL slow-query logs or offline exporters) are explicitly surfaced in `unavailableSource` rather than fabricated.
- **Isolated demo harness:** `POST /demo/inject/{mode}` lives solely in `target_service.py` as a local presenter control plane and is never accessible to the agent.
- **Local audit persistence:** Sealed audit entries are stored locally in `backend/audit_log.jsonl` (no external SIEM integration yet).

---

## Team — Vibers

| # | Name | GitHub |
|---|---|---|
| 1 | Vishvas Mevada | [@Vishvasme](https://github.com/Vishvasme) |
| 2 | Purv Patel | [@purvpatel0109-rgb](https://github.com/purvpatel0109-rgb) |
| 3 | Vedant Thariyani | [@vampire010307-blip](https://github.com/vampire010307-blip) |
| 4 | Vedant Joshi | [@Vedant-Coder18](https://github.com/Vedant-Coder18) |

Repository: [github.com/Vishvasme/signaliq-rca](https://github.com/Vishvasme/signaliq-rca) · Safety Policy: [READ_ONLY_POLICY.md](READ_ONLY_POLICY.md)
