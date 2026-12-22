# SignalIQ RCA — Submission Checklist

Mapping of IIT Madras–FedEx SMART Centre Level 1 requirements to repository evidence.

| Requirement | Implementation / Evidence |
| --- | --- |
| **Observe & Detect abnormal signal** | Rolling mean + $k\sigma$ z-score detector in `backend/agent.py` (`detect_anomalies`) and `src/utils/engine.ts` (`analyzeCustomSignal`). |
| **Investigate across live telemetry** | `GET /api/agent/investigate` queries Prometheus (`GET /api/v1/query_range`) with fallback to `/api/target/metrics/history`, `/api/target/logs`, `pg_stat_activity`, and `/api/target/topology`. |
| **Output root cause (what, where, why)** | `Diagnosis` Pydantic model in `backend/schemas.py`, returned at top-level `diagnosis` key of `/api/agent/investigate`, validated against `docs/diagnosis.schema.json`. |
| **Explicit confidence level [0, 1]** | `compute_confidence()` in `backend/agent.py` combining `anomaly_strength`, `evidence_coverage`, `causal_consistency`, and `agent_certainty` with weights `(0.30, 0.30, 0.25, 0.15)`. |
| **Supporting evidence & causal chain** | `diagnosis.evidence[]` (`id`, `type`, `source`, `query`, `timestamp`, `summary`, `raw_ref`) and `diagnosis.causal_chain[]` (`step`, `actor`, `effect`) rendered in `src/pages/InvestigationPage.tsx`. |
| **Strictly read-only against investigated systems** | `READ_ONLY_TOOLS` registry + `validate_readonly_tool` guardrail in `backend/agent.py`; documented in `READ_ONLY_POLICY.md`; verified by `tests/test_readonly_guard.py`. |
| **Audit trail of agent tool calls** | Appended per tool call to `backend/audit_log.jsonl` with SHA-256 result hashes; exposed via `GET /api/audit` and `src/pages/AuditPage.tsx`. |
| **Demo fault harness isolated from agent** | `POST /demo/inject/{mode}` gated by `DEMO_MODE` env var (`403` when `false`), returns `demo_control_plane: true`, labeled in `src/pages/SignalIngestPage.tsx`. |
| **Automated test suite** | `tests/test_readonly_guard.py`, `tests/test_detector.py`, `tests/test_end_to_end.py` (`pytest -q` / `make test`). |
| **Cross-platform setup & presentation** | `start.bat`, `start.sh`, `backend/start-backend.bat`, `backend/start-backend.sh`, `Makefile`, `docs/SETUP.md`, `docs/presentation_outline.md`. |
