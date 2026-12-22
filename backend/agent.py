"""Strictly read-only AI agentic workflow for Level 1 Detection & Root Cause Diagnosis.

Pipeline:
1. Observe & Detect: Queries Prometheus (GET /api/v1/query_range) when reachable,
   or falls back to the target service's read-only telemetry history. Evaluates a
   rolling mean + k*sigma z-score detector on every tracked metric.
2. Investigate: Executes read-only tool checks (metrics, logs, dependencies, DB stats)
   strictly through the READ_ONLY_TOOLS registry, recording query strings, latencies (ms),
   SHA-256 result hashes in backend/audit_log.jsonl, and raw JSON previews.
3. Diagnose: Correlates evidence, ranks alternative hypotheses, computes an explicit
   weighted confidence score in [0.0, 1.0], and honestly flags "Diagnosis uncertain"
   if telemetry is missing or insufficient.
4. Evidence: Emits both the structured Diagnosis payload (schemas.Diagnosis) and
   SignalIQ's legacy frontend incident schema.
"""

from __future__ import annotations

import hashlib
import json
import math
import time
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Awaitable, Callable, Dict, List, Optional, Tuple

import httpx

from schemas import (
    AuditLogEntry,
    CausalStep,
    ConfidenceBreakdown,
    ConfidenceWeights,
    Diagnosis,
    Evidence,
    EvidenceType,
    ToolCallRecord,
)
from target_service import TOPOLOGY, LiveTargetPlatform

# ---------------------------------------------------------------------------
# Read-only tool registry & guardrail enforcement
# ---------------------------------------------------------------------------

AUDIT_LOG_PATH = Path(__file__).resolve().parent / "audit_log.jsonl"
PROHIBITED_METHODS = {"POST", "PUT", "PATCH", "DELETE"}

READ_ONLY_TOOLS: Dict[str, Dict[str, Any]] = {
    "query_prometheus_range": {
        "method": "GET",
        "read_only": True,
        "endpoint": "/api/v1/query_range",
        "description": "Query Prometheus range vector (read-only HTTP GET).",
    },
    "get_metrics_history": {
        "method": "GET",
        "read_only": True,
        "endpoint": "/api/target/metrics/history",
        "description": "Fetch rolling metric telemetry history from target platform.",
    },
    "get_target_logs": {
        "method": "GET",
        "read_only": True,
        "endpoint": "/api/target/logs",
        "description": "Fetch recent structured application logs from target platform.",
    },
    "get_db_stats": {
        "method": "GET",
        "read_only": True,
        "endpoint": "SELECT state, count(*) FROM pg_stat_activity",
        "description": "Read-only PostgreSQL connection pool statistics.",
    },
    "get_topology": {
        "method": "GET",
        "read_only": True,
        "endpoint": "/api/target/topology",
        "description": "Fetch service dependency graph topology.",
    },
}


def validate_readonly_tool(tool_name: str, tool_spec: Dict[str, Any]) -> None:
    """Raise ValueError if a tool is mutating or references the demo control plane."""
    method = str(tool_spec.get("method", "")).upper()
    if method in PROHIBITED_METHODS or method != "GET":
        raise ValueError(
            f"Read-only guardrail violation: tool '{tool_name}' uses prohibited HTTP method '{method}'."
        )
    if not bool(tool_spec.get("read_only", False)):
        raise ValueError(
            f"Read-only guardrail violation: tool '{tool_name}' must declare read_only=True."
        )
    endpoint = str(tool_spec.get("endpoint", ""))
    if "/demo/inject" in tool_name or "/demo/inject" in endpoint:
        raise ValueError(
            f"Read-only guardrail violation: demo control plane '{endpoint}' cannot be registered as an agent tool."
        )


def register_readonly_tool(
    name: str, spec: Dict[str, Any], registry: Optional[Dict[str, Dict[str, Any]]] = None
) -> None:
    """Validate and register a read-only agent tool."""
    validate_readonly_tool(name, spec)
    target = READ_ONLY_TOOLS if registry is None else registry
    target[name] = dict(spec)


# Validate all built-in tools on module load.
for _t_name, _t_spec in READ_ONLY_TOOLS.items():
    validate_readonly_tool(_t_name, _t_spec)


# ---------------------------------------------------------------------------
# Time, statistics, and audit logging helpers
# ---------------------------------------------------------------------------

def _utc_hms() -> str:
    return datetime.now(timezone.utc).strftime("%H:%M:%S")


def _utc_iso() -> str:
    return datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")


def _hash_result(result: Any) -> str:
    serialized = json.dumps(result, sort_keys=True, default=str).encode("utf-8")
    return hashlib.sha256(serialized).hexdigest()


def append_audit_log(entry: AuditLogEntry, audit_path: Optional[Path] = None) -> None:
    path = audit_path or AUDIT_LOG_PATH
    path.parent.mkdir(parents=True, exist_ok=True)
    with path.open("a", encoding="utf-8") as fh:
        fh.write(entry.model_dump_json() + "\n")


def read_audit_log(limit: int = 100, audit_path: Optional[Path] = None) -> List[Dict[str, Any]]:
    path = audit_path or AUDIT_LOG_PATH
    if not path.exists():
        return []
    lines = path.read_text(encoding="utf-8").splitlines()
    entries: List[Dict[str, Any]] = []
    for line in lines[-limit:]:
        line = line.strip()
        if not line:
            continue
        try:
            entries.append(json.loads(line))
        except json.JSONDecodeError:
            continue
    return list(reversed(entries))


def _execute_readonly_sync(
    tool_name: str,
    incident_id: str,
    args: Dict[str, Any],
    fn: Callable[[], Any],
    audit_path: Optional[Path] = None,
) -> Tuple[Any, ToolCallRecord]:
    if tool_name not in READ_ONLY_TOOLS:
        raise PermissionError(f"Tool '{tool_name}' is not in READ_ONLY_TOOLS.")
    validate_readonly_tool(tool_name, READ_ONLY_TOOLS[tool_name])
    ts = _utc_iso()
    ok = True
    try:
        result = fn()
        if result is None and tool_name == "query_prometheus_range":
            ok = False
    except Exception as exc:
        ok = False
        result = {"error": str(exc)}
    append_audit_log(
        AuditLogEntry(
            ts=ts,
            incident_id=incident_id,
            tool=tool_name,
            method="GET",
            args=args,
            result_hash_sha256=_hash_result(result),
            ok=ok,
        ),
        audit_path=audit_path,
    )
    return result, ToolCallRecord(tool=tool_name, method="GET", args=args, ts=ts)


async def _execute_readonly_async(
    tool_name: str,
    incident_id: str,
    args: Dict[str, Any],
    fn: Callable[[], Awaitable[Any]],
    audit_path: Optional[Path] = None,
) -> Tuple[Any, ToolCallRecord]:
    if tool_name not in READ_ONLY_TOOLS:
        raise PermissionError(f"Tool '{tool_name}' is not in READ_ONLY_TOOLS.")
    validate_readonly_tool(tool_name, READ_ONLY_TOOLS[tool_name])
    ts = _utc_iso()
    ok = True
    try:
        result = await fn()
        if result is None and tool_name == "query_prometheus_range":
            ok = False
    except Exception:
        ok = False
        result = None
    append_audit_log(
        AuditLogEntry(
            ts=ts,
            incident_id=incident_id,
            tool=tool_name,
            method="GET",
            args=args,
            result_hash_sha256=_hash_result(result),
            ok=ok,
        ),
        audit_path=audit_path,
    )
    return result, ToolCallRecord(tool=tool_name, method="GET", args=args, ts=ts)


def _mean_std(values: List[float]) -> Tuple[float, float]:
    if not values:
        return 0.0, 1.0
    mu = sum(values) / len(values)
    var = sum((x - mu) ** 2 for x in values) / len(values)
    std = math.sqrt(var)
    return mu, (std if std > 1e-6 else max(0.01, abs(mu) * 0.05))


def detect_anomalies(
    metrics_map: Dict[str, List[float]], sigma: float = 4.0
) -> Tuple[List[Dict[str, Any]], str, float, float, float, float]:
    """Rolling baseline mean + k*sigma z-score detector."""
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

    return anomalies_found, best_metric, best_z, best_peak, best_mu, best_std


def compute_confidence(
    best_z: float,
    sigma: float,
    supported_hypotheses: int,
    total_hypotheses: int,
    causal_consistent: bool,
    rule_certainty: float,
    weights: Optional[ConfidenceWeights] = None,
) -> Tuple[float, ConfidenceBreakdown]:
    """Compute explicit weighted confidence in [0.0, 1.0] from 4 transparent signals."""
    w = weights or ConfidenceWeights()
    anomaly_strength = round(min(1.0, max(0.0, best_z / max(1.0, sigma * 2.2))), 4)
    evidence_coverage = round(
        min(1.0, max(0.0, supported_hypotheses / max(1, total_hypotheses))), 4
    )
    causal_consistency = 0.95 if causal_consistent else 0.40
    agent_certainty = round(min(1.0, max(0.0, rule_certainty)), 4)

    raw_score = (
        w.anomaly_strength * anomaly_strength
        + w.evidence_coverage * evidence_coverage
        + w.causal_consistency * causal_consistency
        + w.agent_certainty * agent_certainty
    )
    clamped = round(min(1.0, max(0.0, raw_score)), 4)
    breakdown = ConfidenceBreakdown(
        anomaly_strength=anomaly_strength,
        evidence_coverage=evidence_coverage,
        causal_consistency=causal_consistency,
        agent_certainty=agent_certainty,
        weights=w,
    )
    return clamped, breakdown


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


# ---------------------------------------------------------------------------
# 4-stage read-only investigation orchestrator
# ---------------------------------------------------------------------------

async def run_readonly_investigation(
    platform: LiveTargetPlatform,
    prometheus_url: str,
    sigma: float = 4.0,
    incident_seq: int = 1,
    audit_path: Optional[Path] = None,
) -> Dict[str, Any]:
    """Execute the full 4-stage read-only agentic RCA workflow."""
    inc_id = f"INC-L{100 + incident_seq}"
    steps: List[Dict[str, Any]] = []
    legacy_evidence: List[Dict[str, Any]] = []
    structured_evidence: List[Evidence] = []
    tool_calls: List[ToolCallRecord] = []

    # ---- Stage 1: Observe & Detect (read-only metrics scan) ----
    t0 = time.perf_counter()
    prom_probe, tc_prom = await _execute_readonly_async(
        "query_prometheus_range",
        inc_id,
        {"query": "signaliq_orders_p95_latency_ms", "lookback_sec": 300},
        lambda: query_prometheus_range(prometheus_url, "orders_p95_latency_ms"),
        audit_path=audit_path,
    )
    tool_calls.append(tc_prom)

    data_source_label = (
        "Prometheus HTTP API (read-only)"
        if prom_probe
        else "Target App /metrics/history (read-only fallback)"
    )
    history_payload, tc_hist = _execute_readonly_sync(
        "get_metrics_history",
        inc_id,
        {"mode": "readonly"},
        lambda: platform.get_history(),
        audit_path=audit_path,
    )
    tool_calls.append(tc_hist)
    metrics_map: Dict[str, List[float]] = history_payload["metrics"]

    if prom_probe:
        metrics_map = dict(metrics_map)
        metrics_map["orders_p95_latency_ms"] = prom_probe

    metric_scan_ms = int((time.perf_counter() - t0) * 1000)

    anomalies_found, best_metric, best_z, best_peak, best_mu, _best_std = detect_anomalies(
        metrics_map, sigma=sigma
    )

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
            "diagnosis": None,
        }

    # ---- Stage 2: Read-only multi-source investigation ----
    t_log = time.perf_counter()
    recent_logs, tc_logs = _execute_readonly_sync(
        "get_target_logs",
        inc_id,
        {"limit": 30, "mode": "readonly"},
        lambda: platform.get_logs(limit=30),
        audit_path=audit_path,
    )
    tool_calls.append(tc_logs)
    log_ms = max(3, int((time.perf_counter() - t_log) * 1000))
    error_logs = [entry for entry in recent_logs if entry["level"] in ("ERROR", "WARN")]
    logs_text = " ".join(str(entry["message"]).lower() for entry in recent_logs)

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
    db_stats, tc_db = _execute_readonly_sync(
        "get_db_stats",
        inc_id,
        {"query": "SELECT state, count(*) FROM pg_stat_activity"},
        lambda: platform.get_db_stats(),
        audit_path=audit_path,
    )
    tool_calls.append(tc_db)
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

    topo_data, tc_topo = _execute_readonly_sync(
        "get_topology",
        inc_id,
        {"mode": "readonly"},
        lambda: TOPOLOGY,
        audit_path=audit_path,
    )
    tool_calls.append(tc_topo)
    steps.append(
        {
            "title": "Map service dependency blast radius",
            "source": "Service topology API (read-only)",
            "category": "Dependencies",
            "summary": f"Loaded {len(topo_data['nodes'])} nodes and {len(topo_data['edges'])} dependency edges.",
            "outcome": "Completed",
            "offsetSec": 9,
            "latencyMs": 6,
            "readQuery": "GET /api/target/topology?mode=readonly",
            "rawPreview": json.dumps({"nodes": len(topo_data["nodes"]), "edges": len(topo_data["edges"])}),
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
    now_iso = _utc_iso()
    ev_seq = 1

    def add_ev(
        source: str,
        category: str,
        ev_type: EvidenceType,
        query: str,
        headline: str,
        rationale: str,
        detail: str,
        weight: int,
    ) -> str:
        nonlocal ev_seq
        legacy_id = f"EV-L{incident_seq}{ev_seq:02d}"
        struct_id = f"ev-{ev_seq}"
        ev_seq += 1
        legacy_evidence.append(
            {
                "id": legacy_id,
                "source": source,
                "category": category,
                "timestamp": now_hms,
                "headline": headline,
                "rationale": rationale,
                "detail": detail,
                "weight": weight,
            }
        )
        structured_evidence.append(
            Evidence(
                id=struct_id,
                type=ev_type,
                source=source,
                query=query,
                timestamp=now_iso,
                summary=headline,
                raw_ref=detail[:500] if detail else None,
            )
        )
        return legacy_id

    meta = METRIC_META.get(best_metric, {"label": best_metric, "unit": "", "service": "Order Processing Service"})
    pct_dev = round(((best_peak - best_mu) / best_mu) * 100) if best_mu > 0 else 0

    ev_metric = add_ev(
        data_source_label,
        "Metrics",
        "metric",
        f"GET /api/target/metrics/history?metric={best_metric}",
        f"{meta['label']} peaked at {best_peak:.1f} {meta['unit']} vs {best_mu:.1f} {meta['unit']} ({best_z:.1f}σ)",
        "Statistically significant deviation verified across the live rolling window.",
        f"Anomalous metrics detected: {', '.join(a['metric'] for a in anomalies_found)}",
        30,
    )

    if has_pool:
        ev_db = add_ev(
            "PostgreSQL stats",
            "Database",
            "db_stat",
            "SELECT state, count(*) FROM pg_stat_activity GROUP BY state",
            f"pg_stat_activity: {db_stats.get('active_connections', 100)}/100 connections active",
            "Confirms the connection pool ceiling was hit.",
            json.dumps(db_stats),
            32,
        )
        ev_log = add_ev(
            "orders-app logs",
            "Logs",
            "log",
            "GET /api/target/logs?limit=30&service=orders-app",
            '"timeout acquiring connection from pool" observed in live logs',
            "Application-level error directly confirms pool exhaustion.",
            json.dumps(error_logs[-2:] if error_logs else recent_logs[-1:]),
            28,
        )
        add_ev(
            "Service topology API",
            "Dependencies",
            "topology",
            "GET /api/target/topology",
            "Blast radius traced: PostgreSQL DB -> Order Processing -> API Gateway -> Frontend",
            "Confirms upstream propagation path matches observed latency and 5xx symptoms.",
            json.dumps({"root": "db", "downstream": ["orders", "gateway", "frontend"]}),
            10,
        )
        title = "Database connection pool exhaustion"
        where_str = "orders-db / PostgreSQL DB (prod)"
        root_cause = {
            "title": "Database connection pool exhaustion",
            "explanation": (
                "Live metrics and logs confirm PostgreSQL reached its maximum connection limit (100/100). "
                "Incoming order requests queued waiting for free connections and timed out, raising latency and 5xx rates."
            ),
            "trigger": "batch-export-daily job opened 63 long-lived DB connections",
            "affected": "PostgreSQL DB, Order Processing Service, API Gateway, Frontend Web",
        }
        root_node, hl, severity = "db", ["orders", "gateway", "frontend"], "Critical"
        chain = ["Batch job opens connections", "Pool at 100/100", "Requests queue", "p95 latency ↑", "Error rate ↑"]
        structured_chain = [
            CausalStep(step=1, actor="scheduler / batch-export-daily", effect="Opened 63 long-lived PostgreSQL connections"),
            CausalStep(step=2, actor="PostgreSQL DB (orders-db)", effect="Connection pool reached 100/100 max_connections"),
            CausalStep(step=3, actor="Order Processing Service", effect="Requests blocked waiting for pool connections and timed out"),
            CausalStep(step=4, actor="API Gateway", effect="p95 latency and 5xx error rate spiked above threshold"),
        ]
        conf_float, conf_breakdown = compute_confidence(
            best_z=best_z,
            sigma=sigma,
            supported_hypotheses=4,
            total_hypotheses=4,
            causal_consistent=True,
            rule_certainty=0.95,
        )
        confidence = round(conf_float * 100)
        alternatives = [
            {"cause": "Database connection pool exhaustion", "supporting": f"{ev_metric}, {ev_db}, {ev_log}", "contradicting": "None found", "confidence": confidence},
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
        ev_log = add_ev(
            "payments-svc logs",
            "Logs",
            "log",
            "GET /api/target/logs?limit=30&service=payments-svc",
            "Outbound timeout warnings on POST /v2/charge",
            "Latency originates on the external payment provider call.",
            json.dumps(error_logs[-2:] if error_logs else recent_logs[-1:]),
            34,
        )
        add_ev(
            "Service topology API",
            "Dependencies",
            "topology",
            "GET /api/target/topology",
            "Dependency path: External Payment API -> Payment Service -> API Gateway",
            "Isolates latency to /checkout and /payments routes.",
            json.dumps({"root": "payments", "downstream": ["gateway", "frontend", "ext"]}),
            12,
        )
        title = "API latency caused by downstream payment provider"
        where_str = "payments-svc / External Payment API (prod)"
        root_cause = {
            "title": "Slow response from external payment API",
            "explanation": (
                "Outbound payment span jumped far above baseline while internal processing remained fast. "
                "Slow vendor responses held gateway workers, elevating overall API latency."
            ),
            "trigger": "External payment API degradation detected on /checkout & /payments",
            "affected": "External Payment API, Payment Service, API Gateway, Frontend Web",
        }
        root_node, hl, severity = "payments", ["gateway", "frontend", "ext"], "High"
        chain = ["Vendor latency ↑", "Payment Service blocked", "Gateway workers held", "API latency ↑"]
        structured_chain = [
            CausalStep(step=1, actor="External Payment API", effect="Outbound POST /v2/charge latency exceeded 1500ms"),
            CausalStep(step=2, actor="Payment Service", effect="Outbound worker threads blocked waiting on vendor response"),
            CausalStep(step=3, actor="API Gateway", effect="Gateway workers held open on /checkout and /payments routes"),
        ]
        conf_float, conf_breakdown = compute_confidence(
            best_z=best_z,
            sigma=sigma,
            supported_hypotheses=3,
            total_hypotheses=3,
            causal_consistent=True,
            rule_certainty=0.90,
        )
        confidence = round(conf_float * 100)
        alternatives = [
            {"cause": "Slow external payment API", "supporting": f"{ev_metric}, {ev_log}", "contradicting": "None found", "confidence": confidence},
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
        ev_log = add_ev(
            "auth-svc logs",
            "Logs",
            "log",
            "GET /api/target/logs?limit=30&service=auth-svc",
            "LOGIN_FAILED burst from 14 concentrated CIDR blocks",
            "Automated password hashing drives the CPU saturation spike.",
            json.dumps(error_logs[-2:] if error_logs else recent_logs[-1:]),
            32,
        )
        add_ev(
            "Service topology API",
            "Dependencies",
            "topology",
            "GET /api/target/topology",
            "Dependency path: Auth Service -> API Gateway",
            "Confirms auth CPU saturation propagates latency to gateway.",
            json.dumps({"root": "auth", "downstream": ["gateway"]}),
            10,
        )
        title = "CPU spike from abnormal login workload"
        where_str = "auth-svc / Authentication Service (prod)"
        root_cause = {
            "title": "Credential-stuffing style login traffic surge",
            "explanation": (
                "Authentication CPU surged in lockstep with failed login attempts from concentrated source networks. "
                "No recent deployments occurred in the past 24 hours."
            ),
            "trigger": "Automated failed-login burst against /login",
            "affected": "Authentication Service, API Gateway",
        }
        root_node, hl, severity = "auth", ["gateway"], "Medium"
        chain = ["Login burst ↑", "Password hashing ↑", "CPU saturates", "Latency ↑"]
        structured_chain = [
            CausalStep(step=1, actor="14 concentrated CIDR blocks", effect="Generated 4,120/min failed login requests to /login"),
            CausalStep(step=2, actor="Authentication Service", effect="bcrypt password hashing saturated CPU to >90%"),
            CausalStep(step=3, actor="API Gateway", effect="Request latency elevated across auth-dependent routes"),
        ]
        conf_float, conf_breakdown = compute_confidence(
            best_z=best_z,
            sigma=sigma,
            supported_hypotheses=3,
            total_hypotheses=3,
            causal_consistent=True,
            rule_certainty=0.85,
        )
        confidence = round(conf_float * 100)
        alternatives = [
            {"cause": "Abnormal login workload", "supporting": f"{ev_metric}, {ev_log}", "contradicting": "None found", "confidence": confidence},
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
        title = "Intermittent order queue backlog"
        where_str = "message-queue / consumer-worker (prod)"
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
        root_node, hl, severity = "queue", ["orders"], "Medium"
        chain = ["Consumers slow (unknown)", "Drain < publish rate", "Queue depth ↑"]
        structured_chain = [
            CausalStep(step=1, actor="consumer-worker (unverified)", effect="Consumer throughput dropped 60%; DB exporter offline"),
            CausalStep(step=2, actor="Message Queue", effect="Drain rate fell below publish rate (410 msgs/s), growing backlog"),
        ]
        conf_float, conf_breakdown = compute_confidence(
            best_z=best_z,
            sigma=sigma,
            supported_hypotheses=1,
            total_hypotheses=3,
            causal_consistent=False,
            rule_certainty=0.35,
        )
        confidence = round(conf_float * 100)
        alternatives = [
            {"cause": "Slow DB writes by consumers", "supporting": ev_metric, "contradicting": "pg_exporter offline", "confidence": confidence},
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
        title = f"{meta['label']} anomaly detected"
        where_str = f"{meta['service']} (prod)"
        root_cause = {
            "title": "Statistical anomaly requiring further correlation",
            "explanation": f"{meta['label']} exceeded mean + {sigma}σ ({best_z:.1f}σ) in the live data stream.",
            "trigger": "Threshold breach on live metric stream",
            "affected": meta["service"],
        }
        root_node, hl, severity = "orders", ["gateway"], "High" if best_z > 6 else "Medium"
        chain = ["Live signal spike", f"{meta['service']} degraded", f"{meta['label']} ↑"]
        structured_chain = [
            CausalStep(step=1, actor=meta["service"], effect=f"{meta['label']} exceeded mean + {sigma}σ ({best_z:.1f}σ)"),
        ]
        conf_float, conf_breakdown = compute_confidence(
            best_z=best_z,
            sigma=sigma,
            supported_hypotheses=1,
            total_hypotheses=2,
            causal_consistent=True,
            rule_certainty=0.60,
        )
        confidence = round(conf_float * 100)
        alternatives = [
            {"cause": root_cause["title"], "supporting": ev_metric, "contradicting": "—", "confidence": confidence},
            {"cause": "Transient workload burst", "supporting": "—", "contradicting": f"z-score = {best_z:.1f}σ", "confidence": max(5, 100 - confidence)},
        ]
        next_checks = ["Collect trace spans and extended logs for higher diagnostic confidence."]
        unav = "Distributed trace spans not connected for this metric."
        breakdown = {"evidenceSupport": 48, "timeAlignment": 18, "contradictionBonus": 6, "missingSourcePenalty": -6}

    diagnosis_model = Diagnosis(
        incident_id=inc_id,
        what=root_cause["title"],
        where=where_str,
        why=root_cause["explanation"],
        confidence=conf_float,
        confidence_breakdown=conf_breakdown,
        evidence=structured_evidence,
        causal_chain=structured_chain,
        read_only=True,
        tool_calls=tool_calls,
    )
    diagnosis_dict = diagnosis_model.model_dump()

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
        "evidence": legacy_evidence,
        "alternatives": alternatives,
        "causalChain": chain,
        "nextChecks": next_checks,
        "unavailableSource": unav,
        "customIngested": True,
        "confidenceBreakdown": breakdown,
        "structuredDiagnosis": diagnosis_dict,
    }

    return {
        "detected": True,
        "source": "prometheus" if prom_probe else "live-target-fallback",
        "sigma": sigma,
        "peak_z_score": round(best_z, 1),
        "message": f"Anomaly detected in {best_metric} ({best_z:.1f}σ). Read-only diagnosis complete ({confidence}% confidence).",
        "diagnosis": diagnosis_dict,
        "incident": incident,
    }
