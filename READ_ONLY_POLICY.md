# SignalIQ Read-Only Policy

SignalIQ RCA is designed to be **strictly read-only** against every system it investigates across both Level 1 (Detection & Root Cause Diagnosis) and Level 2 (Remediation Recommendation & Human Approval Gate).

## 1. GET / SELECT-Only Agent Tool Registry (`backend/guard.py`)
Every tool available to the AI diagnostic workflow is guarded by `backend/guard.py` (and `READ_ONLY_TOOLS` in `backend/agent.py`):
- Each registered tool must declare `method="GET"` (or `SELECT`-only database query) and `read_only=True`.
- Runtime guardrails raise `ValueError` if any tool uses `POST`, `PUT`, `PATCH`, or `DELETE`, or omits `read_only=True`.
- The agent never issues mutating HTTP requests or write SQL queries against the target service or Prometheus.

## 2. Demo Control Plane Separation (`/demo/inject/*`)
- `POST /demo/inject/{mode}` belongs solely to the isolated demo harness (`backend/target_service.py` / `backend/main.py`) so presenters and judges can reproduce live faults (`db-pool`, `downstream-api`, `cpu-spike`, `queue-backlog`, `healthy`/`reset`).
- `/demo/inject/*` is **not** in the agent tool registry and is **never** called by the agent. The guardrail explicitly rejects any tool referencing `/demo/inject`.

## 3. Automated Guardrail & Seal Verification (`pytest`)
The read-only and audit-integrity contracts are enforced by automated suites in `tests/`:
- `tests/test_readonly_guard.py` — asserts every agent tool is `GET`/`SELECT`-only and rejects `POST`, `PUT`, `PATCH`, `DELETE`, and `/demo/inject`.
- `tests/test_audit_seal.py` — verifies the SHA-256 hash-chain seal on `backend/audit_log.jsonl`.
- `tests/test_approval_gate.py` — verifies the hard stop at `AWAITING_HUMAN_APPROVAL` with `actions_applied: false` and `execution_blocked: true`.
- `tests/test_end_to_end.py` — verifies the full inject → investigate → approve (log-only) → reset lifecycle.

## 4. Sealed Audit Log Location & Format
Every agent tool execution and human approval decision is appended to the sealed, hash-chained JSON Lines file `backend/audit_log.jsonl` (exposed read-only via `GET /api/audit`):

```json
{
  "ts": "2026-12-22T08:00:00Z",
  "incident_id": "INC-L101",
  "tool": "get_db_stats",
  "method": "GET",
  "args": {"query": "SELECT state, count(*) FROM pg_stat_activity"},
  "result_hash_sha256": "<64-hex-sha256>",
  "ok": true
}
```

## 5. Level 2 Human Approval Gate
SignalIQ's Level 2 remediation workflow extends the Level 1 read-only contract without introducing any automated write capability:
- All agent investigation tools remain strictly **GET-only / SELECT-only**.
- Remediation recommendations (`remediation_package`) are **advisory only** and never executed by the agent.
- `POST /api/approvals/{incident_id}/decision` only appends a `human_approval_gate` audit entry (`method: "DECISION"`) to `backend/audit_log.jsonl` and never mutates target systems.
- `actions_applied` is strictly enforced as `false` (with `execution_blocked: true`) on both remediation packages and approval decision responses.
