# SignalIQ Read-Only Policy

SignalIQ RCA (Level 1: Detection and Root Cause Diagnosis) is designed to be **strictly read-only** against every system it investigates.

## 1. GET-Only Agent Tool Registry
Every tool available to the AI diagnostic workflow is declared in `READ_ONLY_TOOLS` inside `backend/agent.py`.
- Each registered tool must declare `method="GET"` and `read_only=True`.
- A runtime guardrail (`validate_readonly_tool` / `register_readonly_tool`) raises `ValueError` if any tool uses `POST`, `PUT`, `PATCH`, or `DELETE`, or omits `read_only=True`.
- The agent never issues mutating HTTP requests or write SQL queries against the target service or Prometheus.

## 2. Demo Control Plane Separation (`/demo/inject/*`)
- `POST /demo/inject/{mode}` belongs solely to the local demo harness (`backend/main.py`) so presenters and judges can reproduce live faults (`db-pool`, `downstream-api`, `cpu-spike`, `queue-backlog`).
- `/demo/inject/*` is **not** in `READ_ONLY_TOOLS` and is **never** called by the agent. The guardrail explicitly rejects any tool referencing `/demo/inject`.
- The endpoint is gated by the `DEMO_MODE` environment variable (default `"true"` for local demos). When `DEMO_MODE=false`, `/demo/inject/*` returns HTTP `403`.

## 3. Automated Guardrail Enforcement (`pytest`)
The read-only contract is verified continuously by `tests/test_readonly_guard.py`:
- Asserts every tool in `READ_ONLY_TOOLS` has `method == "GET"` and `read_only is True`.
- Asserts `register_readonly_tool` raises `ValueError` for `POST`, `PUT`, `PATCH`, and `DELETE`.
- Asserts `/demo/inject` cannot be registered in the agent tool registry.
- Asserts one audit log entry is appended per agent tool call.

## 4. Audit Log Location & Format
Every agent tool execution is appended as a JSON Lines record to `backend/audit_log.jsonl` (and exposed read-only via `GET /api/audit`):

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
