# SignalIQ RCA — 10-Slide Presentation Outline

## Slide 1: Problem & Goal
- **Core message**: Incident triage fails when engineers manually correlate siloed metrics, logs, and topology under pressure. SignalIQ automates Level 1 detection and root cause diagnosis with zero production write risk.
- **Speaker notes**: Introduce the IIT Madras–FedEx SMART Centre Level 1 challenge: detect an abnormal signal from a live data platform and output *what* went wrong, *where*, and *why*, backed by confidence and evidence, while remaining strictly read-only.
- **What to show on screen**: SignalIQ **Overview** page (`#overview`) showing live health score, KPI cards, and `READ-ONLY` header pill.

## Slide 2: Architecture
- **Core message**: Clean separation between the live telemetry source, the read-only `GET`-only agent orchestrator, and the demo fault-injection harness.
- **Speaker notes**: Walk through the data flow: Target App / Prometheus (`:9090`) -> `READ_ONLY_TOOLS` (`GET` only) -> 4-stage Python agent -> `Diagnosis` JSON -> React Console. Highlight that `POST /demo/inject/*` is a gated demo control plane (`DEMO_MODE`), never touched by the agent.
- **What to show on screen**: Architecture Mermaid diagram from `README.md` or **Service Architecture** page (`#architecture`).

## Slide 3: Agent 4-Stage Loop
- **Core message**: Predictable, inspectable reasoning: **Observe & Detect -> Investigate -> Diagnose -> Evidence & Verify**.
- **Speaker notes**: Explain how Stage 1 runs rolling mean + $k\sigma$ z-score detection, Stage 2 executes read-only tool queries, Stage 3 correlates hypotheses and computes weighted confidence, and Stage 4 attaches verifiable evidence artifacts.
- **What to show on screen**: **AI Investigation** page (`#investigation`) stage strip (`1` to `4`) and step replay controls.

## Slide 4: Read-Only Guardrails & Audit
- **Core message**: Read-only is enforced in code and verified by automated tests, not just a UI label.
- **Speaker notes**: Show `READ_ONLY_TOOLS` in `backend/agent.py`, the `validate_readonly_tool` guard that blocks `POST/PUT/PATCH/DELETE` and `/demo/inject`, and `backend/audit_log.jsonl` storing SHA-256 hashes of every tool response.
- **What to show on screen**: **Audit Log** page (`#audit`) + guardrail simulator buttons (`Attempt Restart Pod` -> `BLOCKED`) and `pytest -q` passing output.

## Slide 5: Live Demo — DB Pool Spike (Evidence & Confidence)
- **Core message**: End-to-end live detection and diagnosis in seconds.
- **Speaker notes**: Inject `db-pool` via the demo control plane, run `GET /api/agent/investigate`, and inspect the resulting `Diagnosis` JSON: `what` (Database connection pool exhaustion), `where` (`orders-db / PostgreSQL DB`), `confidence` badge, and 4 evidence items (`metric`, `db_stat`, `log`, `topology`).
- **What to show on screen**: **Signal Analyzer** (`#ingest`) -> click **DB Pool** -> **Run Read-Only Agent (GET)** -> **AI Investigation** (`#investigation`).

## Slide 6: Confidence Methodology
- **Core message**: Transparent, deterministic, non-hardcoded confidence in `[0.0, 1.0]`.
- **Speaker notes**: Explain the 4-component formula (`0.30 * anomaly_strength + 0.30 * evidence_coverage + 0.25 * causal_consistency + 0.15 * agent_certainty`) and how missing telemetry (e.g. `pg_exporter` offline in `queue-backlog`) lowers confidence honestly instead of fabricating a guess.
- **What to show on screen**: **Confidence score breakdown** card in Stage 3 of **AI Investigation** (`#investigation`).

## Slide 7: Second Scenario — API Timeout (or CPU Spike)
- **Core message**: Multi-fault generalization across downstream dependencies and compute saturation.
- **Speaker notes**: Trigger `downstream-api` (or `cpu-spike`), run the agent, and show how the causal chain shifts to `External Payment API -> Payment Service -> API Gateway` while ruling out DB pool exhaustion.
- **What to show on screen**: **AI Investigation** causal chain timeline & **Ranked root cause alternatives** table for the second scenario.

## Slide 8: Results & Metrics
- **Core message**: Seconds to diagnose vs. minutes of manual dashboard hopping, with 0 write operations.
- **Speaker notes**: Compare manual triage (checking Prometheus, grepping logs, querying `pg_stat_activity`, mapping dependencies) against SignalIQ's automated ~10s investigation timeline and full auditability.
- **What to show on screen**: **Investigation telemetry** card (Time to detect, Time to diagnose, Read-only sources queried, `0` write operations) and **History & Compare** (`#history`).

## Slide 9: Limitations & Deterministic vs. LLM
- **Core message**: Honest engineering boundaries—deterministic rule correlation today, ready for pluggable LLM synthesis.
- **Speaker notes**: Clarify that current anomaly detection (rolling z-score) and hypothesis scoring are deterministic and reproducible without external API keys, and note that missing telemetry streams (e.g., slow-query logs or external vendor logs) are explicitly surfaced in `unavailableSource`.
- **What to show on screen**: **Uncertain case** (`queue-backlog`) warning banner in **AI Investigation** (`#investigation`).

## Slide 10: Level 2 Solution — Remediation Recommendation & Hard Human Approval Gate
- **Core message**: Level 1 diagnosis feeds directly into a safe, risk-assessed Level 2 remediation package that **stops at a hard human approval gate** (`actions_applied: false`).
- **Speaker notes**: Demo the full Level 2 flow end-to-end: start `healthy` → inject `db-pool` → inspect Level 1 Diagnosis → review Level 2 Remediation & Human Approval Package (Recommended Actions, Risks, Impact, Validation, Rollback) → submit APPROVE/REJECT decision and show it logged in `audit_log.jsonl` with zero target-system changes executed.
- **What to show on screen**: **AI Investigation** (`#investigation`) Level 2 panel and **Audit Log** (`#audit`) showing `human_approval_gate` (`DECISION`).
- **Key bullets**:
  - **Remediation & Human Approval Package UI**: Rendered directly below the Diagnosis / Causal Chain / Evidence cards with ordered `recommended_actions[]` tailored to each fault mode (`db-pool`, `downstream-api`, `cpu-spike`, `queue-backlog`).
  - **Risks / Impact / Validation / Rollback**: Explicit risk table (severity + mitigation), expected recovery & blast radius, read-only `validation_steps[]`, and `rollback_plan` with trigger conditions.
  - **Hard Human Approval Gate**: Prominent stop banner (`AWAITING_HUMAN_APPROVAL`, `actions_applied: false`); `POST /api/approvals/{incident_id}/decision` only logs the decision to `backend/audit_log.jsonl` with `execution_blocked: true`.
  - **Level 2 Live Demo Flow**: `healthy` → `db-pool` → Diagnosis → Remediation Package → Stop at Approval Gate (approve/reject logged, zero mutations).
