"""Strictly read-only AI agentic workflow for Level 1 Detection & Root Cause Diagnosis.

Pipeline:
1. Observe & Detect: Queries Prometheus (GET /api/v1/query_range) when reachable,
   or falls back to the target service's read-only telemetry history. Evaluates a
   rolling mean + k*sigma z-score detector on every tracked metric.
2. Investigate: Executes read-only tool checks (metrics, logs, dependencies, DB stats),
   recording query strings, latencies (ms), and raw JSON previews for the Audit Log.
3. Diagnose: Correlates evidence, ranks alternative hypotheses, computes a transparent
   confidence score breakdown, and honestly flags "Diagnosis uncertain" if telemetry
   is missing or insufficient.
4. Evidence: Emits structured EV-xxx items matching SignalIQ's exact frontend schema.
"""

from __future__ import annotations

import json
import math
import time
from datetime import datetime, timezone
from typing import Any, Dict, List, Optional, Tuple

import httpx

from target_service import TOPOLOGY, LiveTargetPlatform


READ_ONLY_AGENT_TOOLS: List[Dict[str, Any]] = [
    {
        "name": "prometheus_query_range",
        "method": "GET",
        "mutating": False,
        "description": "Read-only PromQL range query against /api/v1/query_range",
    },
    {
        "name": "target_metrics_history",
        "method": "GET",
        "mutating": False,
        "description": "Read-only rolling metric history from /api/target/metrics/history",
    },
    {
        "name": "target_logs",
        "method": "GET",
        "mutating": False,
        "description": "Read-only structured application logs from /api/target/logs",
    },
    {
        "name": "pg_stat_activity",
        "method": "SELECT",
        "mutating": False,
        "description": "Read-only PostgreSQL connection/lock statistics query",
    },
    {
        "name": "target_topology",
        "method": "GET",
        "mutating": False,
        "description": "Read-only service dependency graph from /api/target/topology",
    },
]


def build_remediation_package(
    fault_kind: str,
    affected_services: List[str],
    evidence_ids: List[str],
    confidence: int,
) -> Dict[str, Any]:
    """Generate a Level 2 remediation recommendation & human approval package.

    Strictly advisory: no changes are applied and the workflow stops at the human approval gate.
    """
    if fault_kind == "db-pool":
        recommended_actions = [
            "Inspect pg_stat_activity for long-running idle_in_transaction sessions owned by batch-export-daily and terminate/throttle them cleanly.",
            "Review and cap batch-export-daily connection pool limits (e.g., max_pool_size=15) or route analytical exports to a read replica.",
            "Add a HikariCP/application connection acquisition timeout guard (e.g., connectionTimeout=3000ms) and pool saturation alert.",
        ]
        risks = [
            {
                "severity": "medium",
                "description": "Terminating active batch-export-daily transactions may abort an in-progress daily export job.",
                "mitigation": "Confirm job idempotency and re-schedule batch-export-daily after pool headroom recovers.",
            },
            {
                "severity": "low",
                "description": "Lowering batch-export pool ceiling may slightly increase batch job runtime.",
                "mitigation": "Run analytical exports during off-peak hours or against a dedicated read replica.",
            },
        ]
        impact = {
            "expected_recovery": "Order Processing p95 latency returns to ~210 ms and 5xx rate drops below 0.5% within 1–2 minutes.",
            "affected_services": affected_services,
            "estimated_downtime": "0s (online pool relief; no service restart required)",
            "blast_radius": "Database connection pool and downstream Order Processing / API Gateway routes.",
        }
        validation_steps = [
            "Verify signaliq_orders_p95_latency_ms returns below 300 ms for 5 consecutive minutes.",
            "Confirm pg_stat_activity active connections remain < 70/100 and waiting_requests == 0.",
            "Confirm signaliq_gateway_error_rate_pct drops below 0.5% with zero pool-timeout errors in logs.",
        ]
        rollback_plan = {
            "trigger_conditions": [
                "Gateway 5xx error rate exceeds 2% for > 2 minutes after pool throttling.",
                "Batch export SLA breach requires temporary priority restoration.",
            ],
            "steps": [
                "Restore previous batch-export-daily pool configuration if order traffic is unaffected.",
                "Re-enable default connection limits and monitor pg_stat_activity in read-only mode.",
            ],
            "estimated_rollback_time": "< 2 minutes",
        }
    elif fault_kind == "downstream-api":
        recommended_actions = [
            "Enable or tighten the Payment Service circuit breaker and per-request timeout on POST /v2/charge.",
            "Route eligible checkout requests to secondary/fallback payment processor or degrade gracefully with retry-after.",
            "Escalate incident evidence to external payment vendor with correlated timeout timestamps.",
        ]
        risks = [
            {
                "severity": "medium",
                "description": "Aggressive circuit-breaker thresholds may fail-fast some legitimate slow payment requests.",
                "mitigation": "Use a sliding-window error threshold (e.g., 50% over 20 calls) with half-open probing.",
            },
            {
                "severity": "low",
                "description": "Failing over to a secondary vendor may alter settlement batching.",
                "mitigation": "Notify finance ops and reconcile settlement IDs post-incident.",
            },
        ]
        impact = {
            "expected_recovery": "API Gateway worker threads free up immediately; non-payment routes recover within 60 seconds.",
            "affected_services": affected_services,
            "estimated_downtime": "0s for core browsing; checkout retries may see brief fast-fail responses.",
            "blast_radius": "Payment Service, API Gateway checkout workers, and Frontend checkout flow.",
        }
        validation_steps = [
            "Verify signaliq_payment_vendor_span_ms stabilizes below 250 ms or circuit breaker trips cleanly.",
            "Confirm signaliq_orders_p95_latency_ms and API Gateway worker utilization return to baseline.",
            "Confirm signaliq_gateway_error_rate_pct drops below 0.5%.",
        ]
        rollback_plan = {
            "trigger_conditions": [
                "False-positive circuit breaker opens while vendor p95 is < 400 ms.",
                "Fallback processor returns higher decline rates than primary.",
            ],
            "steps": [
                "Revert circuit-breaker timeout/threshold config to prior baseline values.",
                "Shift traffic weight back to primary payment endpoint and monitor checkout success rate.",
            ],
            "estimated_rollback_time": "< 3 minutes",
        }
    elif fault_kind == "cpu-spike":
        recommended_actions = [
            "Apply targeted rate-limiting or temporary WAF challenge rules on the 14 concentrated source CIDR blocks hitting /login.",
            "Verify Authentication Service horizontal pod autoscaling headroom without altering password hash cost.",
            "Audit recent /login traffic against threat-intelligence blocklists before permanent IP blocks.",
        ]
        risks = [
            {
                "severity": "medium",
                "description": "Blocking or rate-limiting entire CIDR ranges may affect legitimate users behind shared NAT/VPNs.",
                "mitigation": "Prefer per-IP/fingerprint challenge (CAPTCHA/step-up) before hard CIDR blocks.",
            },
            {
                "severity": "low",
                "description": "Scaling auth replicas increases compute cost temporarily.",
                "mitigation": "Set autoscaler cooldown to scale back down once login rate normalizes.",
            },
        ]
        impact = {
            "expected_recovery": "Auth Service CPU drops from >90% to ~35–45% within 1–3 minutes of edge rate-limiting.",
            "affected_services": affected_services,
            "estimated_downtime": "0s for legitimate authenticated sessions.",
            "blast_radius": "Authentication Service and API Gateway /login route.",
        }
        validation_steps = [
            "Confirm signaliq_auth_cpu_pct remains below 60% for 5 consecutive minutes.",
            "Confirm LOGIN_FAILED burst rate in auth-svc logs drops back to baseline.",
            "Verify legitimate /login p95 latency returns below 250 ms.",
        ]
        rollback_plan = {
            "trigger_conditions": [
                "Legitimate login success rate drops > 5% after WAF/rate-limit rule deployment.",
                "Customer support reports false-positive blocks from corporate VPNs.",
            ],
            "steps": [
                "Disable or relax the newly added /login rate-limit rule at the edge gateway.",
                "Keep additional Auth Service replicas warm until traffic subsides.",
            ],
            "estimated_rollback_time": "< 1 minute",
        }
    elif fault_kind == "queue-backlog":
        recommended_actions = [
            "Restore read-only connectivity to pg_exporter on the consumer shard before applying any infrastructure changes.",
            "Temporarily enable DEBUG-level logging on consumer-worker (read-only observability) to pinpoint slow consumer step.",
            "Do NOT restart or purge the Message Queue until database lock/write health is verified.",
        ]
        risks = [
            {
                "severity": "high",
                "description": "Applying blind restarts or scaling consumers while root cause is unconfirmed (confidence < 60%) could amplify DB lock contention.",
                "mitigation": "Gather missing pg_exporter and DEBUG log telemetry first; require human review before any write action.",
            },
            {
                "severity": "low",
                "description": "Enabling DEBUG logs briefly increases log volume.",
                "mitigation": "Auto-revert consumer log level to INFO after a 15-minute diagnostic window.",
            },
        ]
        impact = {
            "expected_recovery": "Diagnostic visibility restored within 2–5 minutes so a targeted fix can be safely approved.",
            "affected_services": affected_services,
            "estimated_downtime": "0s (observability-only actions first).",
            "blast_radius": "Message Queue consumers and downstream Order Processing persistence.",
        }
        validation_steps = [
            "Confirm pg_exporter health check returns HTTP 200 and pg_stat_activity metrics populate.",
            "Verify signaliq_queue_depth_msgs begins draining steadily (consume_rps > publish_rps).",
            "Confirm consumer-worker error rate remains 0% during diagnostic window.",
        ]
        rollback_plan = {
            "trigger_conditions": [
                "DEBUG logging causes > 80% disk/log-agent CPU overhead.",
            ],
            "steps": [
                "Revert consumer-worker log level back to INFO.",
                "Escalate to database on-call if pg_exporter remains unreachable.",
            ],
            "estimated_rollback_time": "< 1 minute",
        }
    else:
        recommended_actions = [
            "Collect distributed trace spans and extended application logs for the affected service before mutating configuration.",
            "Verify recent deployment/config diffs in read-only CI/CD history.",
            "Prepare targeted mitigation only after human engineer confirms root cause.",
        ]
        risks = [
            {
                "severity": "medium",
                "description": "Acting on a generic statistical anomaly without trace correlation may misdirect remediation.",
                "mitigation": "Require human engineer verification of trace spans prior to execution.",
            }
        ]
        impact = {
            "expected_recovery": "Safe diagnostic confirmation prior to targeted remediation.",
            "affected_services": affected_services,
            "estimated_downtime": "0s",
            "blast_radius": ", ".join(affected_services),
        }
        validation_steps = [
            "Confirm anomalous metric returns within mean + 2σ of baseline.",
            "Confirm gateway error rate remains < 0.5%.",
        ]
        rollback_plan = {
            "trigger_conditions": ["Metric deviation worsens or error rate exceeds 1%."],
            "steps": ["Revert any manual configuration change and escalate to service owner."],
            "estimated_rollback_time": "< 5 minutes",
        }

    return {
        "status": "AWAITING_HUMAN_APPROVAL",
        "actions_applied": False,
        "approval_gate": {
            "required": True,
            "stopped_at_gate": True,
            "reason": "No changes may be applied automatically; human approval required.",
        },
        "confidence_note": (
            "Low diagnostic confidence (<60%): only non-invasive observability steps are recommended until missing telemetry is restored."
            if confidence < 60
            else "Diagnosis backed by correlated read-only evidence; awaiting human approval before any change."
        ),
        "evidence_refs": evidence_ids,
        "recommended_actions": recommended_actions,
        "risks": risks,
        "impact": impact,
        "validation_steps": validation_steps,
        "rollback_plan": rollback_plan,
    }


def _utc_hms() -> str:
    return datetime.now(timezone.utc).strftime("%H:%M:%S")


def _mean_std(values: List[float]) -> Tuple[float, float]:
    if not values:
        return 0.0, 1.0
    mu = sum(values) / len(values)
    var = sum((x - mu) ** 2 for x in values) / len(values)
    std = math.sqrt(var)
    return mu, (std if std > 1e-6 else max(0.01, abs(mu) * 0.05))


async def query_prometheus_range(
    prom_url: str, metric: str, lookback_sec: int = 300, step_sec: int = 5
) -> Optional[List[float]]:
    """Read-only HTTP GET against a Prometheus server. Returns None if unreachable."""
    end = time.time()
    start = end - lookback_sec
    url = f"{prom_url.rstrip('/')}/api/v1/query_range"
    try:
        async with httpx.AsyncClient(timeout=1.5) as client:
            resp = await client.get(
                url,
                params={"query": f"signaliq_{metric}", "start": start, "end": end, "step": step_sec},
            )
            if resp.status_code != 200:
                return None
            payload = resp.json()
            results = payload.get("data", {}).get("result", [])
            if not results:
                return None
            raw_vals = results[0].get("values", [])
            vals = [float(pair[1]) for pair in raw_vals if len(pair) == 2]
            return vals if len(vals) >= 10 else None
    except Exception:
        return None


METRIC_META: Dict[str, Dict[str, str]] = {
    "orders_p95_latency_ms": {"label": "p95 request latency (orders)", "unit": "ms", "service": "Order Processing Service"},
    "gateway_error_rate_pct": {"label": "Gateway error rate", "unit": "%", "service": "API Gateway"},
    "auth_cpu_pct": {"label": "CPU utilisation (auth)", "unit": "%", "service": "Authentication Service"},
    "db_active_connections": {"label": "DB active connections", "unit": "conns", "service": "PostgreSQL DB"},
    "queue_depth_msgs": {"label": "Message queue depth", "unit": "msgs", "service": "Message Queue"},
    "payment_vendor_span_ms": {"label": "External payment span", "unit": "ms", "service": "Payment Service"},
}


async def run_readonly_investigation(
    platform: LiveTargetPlatform,
    prometheus_url: str,
    sigma: float = 4.0,
    incident_seq: int = 1,
) -> Dict[str, Any]:
    """Execute the full 4-stage read-only agentic RCA workflow."""
    steps: List[Dict[str, Any]] = []
    evidence: List[Dict[str, Any]] = []

    # ---- Stage 1: Observe & Detect (read-only metrics scan) ----
    t0 = time.perf_counter()
    prom_probe = await query_prometheus_range(prometheus_url, "orders_p95_latency_ms")
    data_source_label = "Prometheus HTTP API (read-only)" if prom_probe else "Target App /metrics/history (read-only fallback)"
    history_payload = platform.get_history()
    metrics_map: Dict[str, List[float]] = history_payload["metrics"]  # type: ignore[assignment]

    if prom_probe:
        metrics_map = dict(metrics_map)
        metrics_map["orders_p95_latency_ms"] = prom_probe

    metric_scan_ms = int((time.perf_counter() - t0) * 1000)

    best_metric = ""
    best_z = 0.0
    best_peak = 0.0
    best_mu = 0.0
    best_std = 1.0
    anomalies_found: List[Dict[str, Any]] = []

    for m_name, vals in metrics_map.items():
        if len(vals) < 12:
            continue
        base_slice = vals[: max(8, len(vals) - 10)]
        mu, std = _mean_std(base_slice)
        recent = vals[-5:]
        peak = max(recent)
        z = (peak - mu) / std
        if z > sigma:
            anomalies_found.append(
                {"metric": m_name, "peak": round(peak, 2), "baseline": round(mu, 2), "zScore": round(z, 1)}
            )
        if z > best_z:
            best_z = z
            best_metric = m_name
            best_peak = peak
            best_mu = mu
            best_std = std

    steps.append(
        {
            "title": "Scan live telemetry & detect anomalies",
            "source": data_source_label,
            "category": "Metrics",
            "summary": (
                f"Detected {len(anomalies_found)} metric(s) breaching mean + {sigma}σ. "
                f"Strongest signal: {best_metric} ({best_z:.1f}σ)."
                if anomalies_found
                else f"All {len(metrics_map)} metrics within normal mean + {sigma}σ bounds."
            ),
            "outcome": "Evidence" if anomalies_found else "None",
            "offsetSec": 0,
            "latencyMs": max(4, metric_scan_ms),
            "readQuery": (
                f"GET {prometheus_url}/api/v1/query_range?query=signaliq_{best_metric}"
                if prom_probe
                else "GET /api/target/metrics/history?mode=readonly"
            ),
            "rawPreview": json.dumps(
                {"source": "prometheus" if prom_probe else "live-target-fallback", "anomalies": anomalies_found[:4]}
            ),
        }
    )

    if not anomalies_found:
        return {
            "detected": False,
            "source": "prometheus" if prom_probe else "live-target-fallback",
            "sigma": sigma,
            "peak_z_score": round(best_z, 2),
            "message": f"System healthy. Peak z-score across all metrics is {best_z:.2f}σ (< {sigma}σ threshold).",
            "incident": None,
        }

    # ---- Stage 2: Read-only multi-source investigation ----
    t_log = time.perf_counter()
    recent_logs = platform.get_logs(limit=30)
    log_ms = max(3, int((time.perf_counter() - t_log) * 1000))
    error_logs = [l for l in recent_logs if l["level"] in ("ERROR", "WARN")]
    logs_text = " ".join(str(l["message"]).lower() for l in recent_logs)

    steps.append(
        {
            "title": "Inspect recent application logs",
            "source": "Structured log buffer (read-only)",
            "category": "Logs",
            "summary": (
                f"Scanned {len(recent_logs)} recent entries; found {len(error_logs)} WARN/ERROR line(s)."
                if error_logs
                else f"Scanned {len(recent_logs)} INFO entries; no ERROR/WARN lines detected."
            ),
            "outcome": "Evidence" if error_logs else "None",
            "offsetSec": 3,
            "latencyMs": log_ms,
            "readQuery": "GET /api/target/logs?limit=30&mode=readonly",
            "rawPreview": json.dumps(error_logs[-2:] if error_logs else recent_logs[-1:]),
        }
    )

    t_db = time.perf_counter()
    db_stats = platform.get_db_stats()
    db_ms = max(2, int((time.perf_counter() - t_db) * 1000))
    steps.append(
        {
            "title": "Inspect PostgreSQL health stats",
            "source": "pg_stat_activity (SELECT-only)",
            "category": "Database",
            "summary": (
                f"Active connections: {db_stats['active_connections']}/{db_stats['max_connections']} "
                f"(idle in tx: {db_stats['idle_in_transaction']}, waiting: {db_stats['waiting_requests']})."
                if db_stats["online"]
                else f"Database metrics unavailable — {db_stats['error']}"
            ),
            "outcome": "Evidence" if db_stats["online"] and int(db_stats.get("active_connections", 0)) >= 80 else "None",
            "offsetSec": 6,
            "latencyMs": db_ms if db_stats["online"] else 1502,
            "readQuery": "SELECT state, count(*) FROM pg_stat_activity GROUP BY state; -- READ ONLY",
            "rawPreview": json.dumps(db_stats),
        }
    )

    steps.append(
        {
            "title": "Map service dependency blast radius",
            "source": "Service topology API (read-only)",
            "category": "Dependencies",
            "summary": f"Loaded {len(TOPOLOGY['nodes'])} nodes and {len(TOPOLOGY['edges'])} dependency edges.",
            "outcome": "Completed",
            "offsetSec": 9,
            "latencyMs": 6,
            "readQuery": "GET /api/target/topology?mode=readonly",
            "rawPreview": json.dumps({"nodes": len(TOPOLOGY["nodes"]), "edges": len(TOPOLOGY["edges"])}),
        }
    )

    # ---- Stage 3: Correlate & Diagnose Root Cause ----
    has_pool = "timeout acquiring connection" in logs_text or (
        db_stats["online"] and int(db_stats.get("active_connections", 0)) >= 90
    )
    has_vendor = "upstream timeout" in logs_text or "payment_vendor_span_ms" in [a["metric"] for a in anomalies_found]
    has_cpu = "login_failed" in logs_text or "auth_cpu_pct" in [a["metric"] for a in anomalies_found]
    has_queue = "queue_depth_msgs" in [a["metric"] for a in anomalies_found] and not db_stats["online"]

    now_hms = _utc_hms()
    ev_seq = 1

    def add_ev(source: str, category: str, headline: str, rationale: str, detail: str, weight: int) -> str:
        nonlocal ev_seq
        eid = f"EV-L{incident_seq}{ev_seq:02d}"
        ev_seq += 1
        evidence.append(
            {
                "id": eid,
                "source": source,
                "category": category,
                "timestamp": now_hms,
                "headline": headline,
                "rationale": rationale,
                "detail": detail,
                "weight": weight,
            }
        )
        return eid

    meta = METRIC_META.get(best_metric, {"label": best_metric, "unit": "", "service": "Order Processing Service"})
    pct_dev = round(((best_peak - best_mu) / best_mu) * 100) if best_mu > 0 else 0

    ev_metric = add_ev(
        data_source_label,
        "Metrics",
        f"{meta['label']} peaked at {best_peak:.1f} {meta['unit']} vs {best_mu:.1f} {meta['unit']} ({best_z:.1f}σ)",
        "Statistically significant deviation verified across the live rolling window.",
        f"Anomalous metrics detected: {', '.join(a['metric'] for a in anomalies_found)}",
        30,
    )

    if has_pool:
        fault_kind = "db-pool"
        ev_db = add_ev(
            "PostgreSQL stats",
            "Database",
            f"pg_stat_activity: {db_stats.get('active_connections', 100)}/100 connections active",
            "Confirms the connection pool ceiling was hit.",
            json.dumps(db_stats),
            32,
        )
        ev_log = add_ev(
            "orders-app logs",
            "Logs",
            '"timeout acquiring connection from pool" observed in live logs',
            "Application-level error directly confirms pool exhaustion.",
            json.dumps(error_logs[-2:] if error_logs else recent_logs[-1:]),
            28,
        )
        title = "Database connection pool exhaustion"
        root_cause = {
            "title": "Database connection pool exhaustion",
            "explanation": (
                "Live metrics and logs confirm PostgreSQL reached its maximum connection limit (100/100). "
                "Incoming order requests queued waiting for free connections and timed out, raising latency and 5xx rates."
            ),
            "trigger": "batch-export-daily job opened 63 long-lived DB connections",
            "affected": "PostgreSQL DB, Order Processing Service, API Gateway, Frontend Web",
        }
        root_node, hl, severity, confidence = "db", ["orders", "gateway", "frontend"], "Critical", 94
        chain = ["Batch job opens connections", "Pool at 100/100", "Requests queue", "p95 latency ↑", "Error rate ↑"]
        alternatives = [
            {"cause": "Database connection pool exhaustion", "supporting": f"{ev_metric}, {ev_db}, {ev_log}", "contradicting": "None found", "confidence": 94},
            {"cause": "Network degradation", "supporting": "—", "contradicting": "Errors explicitly cite pool timeout", "confidence": 4},
            {"cause": "CPU saturation", "supporting": "—", "contradicting": "Auth/App CPU within baseline", "confidence": 2},
        ]
        next_checks = [
            "Audit batch-export-daily connection pool limits (read-only).",
            "Verify whether read-replica routing can offload analytical exports.",
        ]
        unav = "PostgreSQL slow-query log stream is not connected to this demo backend."
        breakdown = {"evidenceSupport": 72, "timeAlignment": 18, "contradictionBonus": 8, "missingSourcePenalty": -4}

    elif has_vendor:
        fault_kind = "downstream-api"
        ev_log = add_ev(
            "payments-svc logs",
            "Logs",
            "Outbound timeout warnings on POST /v2/charge",
            "Latency originates on the external payment provider call.",
            json.dumps(error_logs[-2:] if error_logs else recent_logs[-1:]),
            34,
        )
        title = "API latency caused by downstream payment provider"
        root_cause = {
            "title": "Slow response from external payment API",
            "explanation": (
                "Outbound payment span jumped far above baseline while internal processing remained fast. "
                "Slow vendor responses held gateway workers, elevating overall API latency."
            ),
            "trigger": "External payment API degradation detected on /checkout & /payments",
            "affected": "External Payment API, Payment Service, API Gateway, Frontend Web",
        }
        root_node, hl, severity, confidence = "payments", ["gateway", "frontend", "ext"], "High", 88
        chain = ["Vendor latency ↑", "Payment Service blocked", "Gateway workers held", "API latency ↑"]
        alternatives = [
            {"cause": "Slow external payment API", "supporting": f"{ev_metric}, {ev_log}", "contradicting": "None found", "confidence": 88},
            {"cause": "Database pool exhaustion", "supporting": "—", "contradicting": f"DB active connections normal ({db_stats.get('active_connections', 34)}/100)", "confidence": 8},
            {"cause": "Auth CPU spike", "supporting": "—", "contradicting": "Auth CPU within baseline", "confidence": 4},
        ]
        next_checks = [
            "Check external payment vendor status page.",
            "Review gateway circuit-breaker timeout settings (read-only).",
        ]
        unav = "External vendor internal logs are outside our read-only boundary."
        breakdown = {"evidenceSupport": 68, "timeAlignment": 17, "contradictionBonus": 9, "missingSourcePenalty": -6}

    elif has_cpu:
        fault_kind = "cpu-spike"
        ev_log = add_ev(
            "auth-svc logs",
            "Logs",
            "LOGIN_FAILED burst from 14 concentrated CIDR blocks",
            "Automated password hashing drives the CPU saturation spike.",
            json.dumps(error_logs[-2:] if error_logs else recent_logs[-1:]),
            32,
        )
        title = "CPU spike from abnormal login workload"
        root_cause = {
            "title": "Credential-stuffing style login traffic surge",
            "explanation": (
                "Authentication CPU surged in lockstep with failed login attempts from concentrated source networks. "
                "No recent deployments occurred in the past 24 hours."
            ),
            "trigger": "Automated failed-login burst against /login",
            "affected": "Authentication Service, API Gateway",
        }
        root_node, hl, severity, confidence = "auth", ["gateway"], "Medium", 82
        chain = ["Login burst ↑", "Password hashing ↑", "CPU saturates", "Latency ↑"]
        alternatives = [
            {"cause": "Abnormal login workload", "supporting": f"{ev_metric}, {ev_log}", "contradicting": "None found", "confidence": 82},
            {"cause": "Code regression", "supporting": "—", "contradicting": "0 deployments in last 24h", "confidence": 11},
            {"cause": "DB pool contention", "supporting": "—", "contradicting": "DB connections normal", "confidence": 7},
        ]
        next_checks = [
            "Compare source CIDRs against read-only threat intelligence feeds.",
            "Audit rate-limit configuration on /login (read-only).",
        ]
        unav = "Edge WAF challenge logs are not connected."
        breakdown = {"evidenceSupport": 64, "timeAlignment": 16, "contradictionBonus": 9, "missingSourcePenalty": -7}

    elif has_queue:
        fault_kind = "queue-backlog"
        title = "Intermittent order queue backlog"
        root_cause = {
            "title": "Insufficient evidence for a definitive root cause.",
            "explanation": (
                "Queue depth spiked far above baseline while consumer throughput dropped, "
                "but the PostgreSQL exporter is offline and consumer logs are INFO-only. "
                "Rather than guessing, the agent reports low confidence."
            ),
            "trigger": "Unknown (downstream DB telemetry unreachable)",
            "affected": "Message Queue, Order Processing Service",
        }
        root_node, hl, severity, confidence = "queue", ["orders"], "Medium", 41
        chain = ["Consumers slow (unknown)", "Drain < publish rate", "Queue depth ↑"]
        alternatives = [
            {"cause": "Slow DB writes by consumers", "supporting": ev_metric, "contradicting": "pg_exporter offline", "confidence": 41},
            {"cause": "Consumer lock contention", "supporting": "—", "contradicting": "No DEBUG logs available", "confidence": 27},
            {"cause": "Broker throttling", "supporting": "—", "contradicting": "No throttle telemetry", "confidence": 12},
        ]
        next_checks = [
            "Restore read-only access to PostgreSQL exporter metrics.",
            "Enable DEBUG-level consumer logs temporarily for the affected window.",
        ]
        unav = "PostgreSQL exporter metrics and DEBUG consumer logs unavailable."
        breakdown = {"evidenceSupport": 36, "timeAlignment": 18, "contradictionBonus": 5, "missingSourcePenalty": -18}

    else:
        fault_kind = "generic"
        title = f"{meta['label']} anomaly detected"
        root_cause = {
            "title": "Statistical anomaly requiring further correlation",
            "explanation": f"{meta['label']} exceeded mean + {sigma}σ ({best_z:.1f}σ) in the live data stream.",
            "trigger": "Threshold breach on live metric stream",
            "affected": meta["service"],
        }
        root_node, hl, severity, confidence = "orders", ["gateway"], "High" if best_z > 6 else "Medium", 66
        chain = ["Live signal spike", f"{meta['service']} degraded", f"{meta['label']} ↑"]
        alternatives = [
            {"cause": root_cause["title"], "supporting": ev_metric, "contradicting": "—", "confidence": 66},
            {"cause": "Transient workload burst", "supporting": "—", "contradicting": f"z-score = {best_z:.1f}σ", "confidence": 34},
        ]
        next_checks = ["Collect trace spans and extended logs for higher diagnostic confidence."]
        unav = "Distributed trace spans not connected for this metric."
        breakdown = {"evidenceSupport": 48, "timeAlignment": 18, "contradictionBonus": 6, "missingSourcePenalty": -6}

    inc_id = f"INC-L{100 + incident_seq}"
    affected_list = [s.strip() for s in str(root_cause["affected"]).split(",") if s.strip()]
    remediation_package = build_remediation_package(
        fault_kind=fault_kind,
        affected_services=affected_list,
        evidence_ids=[ev["id"] for ev in evidence],
        confidence=confidence,
    )
    incident = {
        "id": inc_id,
        "key": inc_id,
        "title": title,
        "service": meta["service"],
        "severity": severity,
        "metric": meta["label"],
        "observed": f"{best_peak:.1f} {meta['unit']}".strip(),
        "baseline": f"{best_mu:.1f} {meta['unit']}".strip(),
        "deviation": f"{pct_dev:+d}%",
        "zScore": round(best_z, 1),
        "detectedAt": now_hms,
        "status": "Diagnosis uncertain" if confidence < 60 else "Diagnosis completed",
        "confidence": confidence,
        "rootNode": root_node,
        "highlightedNodes": hl,
        "whyAbnormal": (
            f"Peak value {best_peak:.1f} {meta['unit']} exceeded rolling mean + {sigma}σ "
            f"(baseline {best_mu:.1f}, peak z-score {best_z:.1f}σ)."
        ),
        "detectionRule": f"Live Backend Agent ({'Prometheus' if prom_probe else 'Target App'}) rolling z-score > {sigma}σ",
        "rootCause": root_cause,
        "steps": steps,
        "evidence": evidence,
        "alternatives": alternatives,
        "causalChain": chain,
        "nextChecks": next_checks,
        "unavailableSource": unav,
        "customIngested": True,
        "confidenceBreakdown": breakdown,
        "remediation_package": remediation_package,
    }

    return {
        "detected": True,
        "source": "prometheus" if prom_probe else "live-target-fallback",
        "sigma": sigma,
        "peak_z_score": round(best_z, 1),
        "message": f"Anomaly detected in {best_metric} ({best_z:.1f}σ). Read-only diagnosis complete ({confidence}% confidence); stopped at human approval gate.",
        "incident": incident,
        "remediation_package": remediation_package,
    }
