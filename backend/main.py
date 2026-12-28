"""FastAPI entrypoint for the SignalIQ Beginner Live Backend (Prometheus-compatible).

Run with:
    pip install -r requirements.txt
    uvicorn main:app --reload --port 8000

Endpoints:
- GET  /metrics                  -> Prometheus scrape endpoint
- GET  /api/health               -> Check backend + Prometheus reachability (read-only)
- GET  /api/target/metrics/history -> Live rolling metric arrays (read-only)
- GET  /api/target/logs          -> Structured application log buffer (read-only)
- GET  /api/target/topology      -> Service dependency map (read-only)
- GET  /api/agent/investigate    -> Run strictly READ-ONLY AI RCA workflow
- POST /demo/inject/{mode}       -> Trigger a fault on the DEMO TARGET APP (not called by agent)
"""

from __future__ import annotations

import asyncio
import hashlib
import json
import os
import threading
from contextlib import asynccontextmanager
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Dict, List, Literal, Optional

import httpx
from fastapi import FastAPI, HTTPException, Query
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import PlainTextResponse
from pydantic import BaseModel, Field

from agent import run_readonly_investigation
from target_service import TOPOLOGY, FaultMode, LiveTargetPlatform

PROMETHEUS_URL = os.getenv("PROMETHEUS_URL", "http://127.0.0.1:9090")
AUDIT_LOG_PATH = Path(__file__).resolve().parent / "audit_log.jsonl"
_audit_lock = threading.Lock()
platform = LiveTargetPlatform(history_len=60)
_seq = 0
_bg_task: Optional[asyncio.Task[None]] = None


class ApprovalDecisionRequest(BaseModel):
    decision: Literal["APPROVE", "REJECT"]
    reviewer: str = Field(default="On-Call SRE", min_length=1, max_length=120)
    comment: Optional[str] = Field(default=None, max_length=1000)


def _append_audit_entry(
    incident_id: str,
    tool: str,
    method: str,
    args: Dict[str, Any],
    result_payload: Any,
    ok: bool = True,
) -> Dict[str, Any]:
    serialized = json.dumps(result_payload, sort_keys=True, default=str)
    digest = hashlib.sha256(serialized.encode("utf-8")).hexdigest()
    entry: Dict[str, Any] = {
        "ts": datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ"),
        "incident_id": incident_id,
        "tool": tool,
        "method": method,
        "args": args,
        "result_hash_sha256": digest,
        "ok": ok,
    }
    line = json.dumps(entry, default=str)
    with _audit_lock:
        with AUDIT_LOG_PATH.open("a", encoding="utf-8") as fh:
            fh.write(line + "\n")
    return entry


def _read_audit_entries(incident_id: Optional[str] = None, tool: Optional[str] = None) -> List[Dict[str, Any]]:
    if not AUDIT_LOG_PATH.exists():
        return []
    entries: List[Dict[str, Any]] = []
    with _audit_lock:
        raw_lines = AUDIT_LOG_PATH.read_text(encoding="utf-8").splitlines()
    for raw in raw_lines:
        raw = raw.strip()
        if not raw:
            continue
        try:
            item = json.loads(raw)
        except json.JSONDecodeError:
            continue
        if incident_id and item.get("incident_id") != incident_id:
            continue
        if tool and item.get("tool") != tool:
            continue
        entries.append(item)
    return entries


async def _telemetry_loop() -> None:
    while True:
        platform.tick()
        await asyncio.sleep(2.0)


@asynccontextmanager
async def lifespan(_app: FastAPI):
    global _bg_task
    _bg_task = asyncio.create_task(_telemetry_loop())
    yield
    if _bg_task:
        _bg_task.cancel()


app = FastAPI(
    title="SignalIQ Live Backend (Read-Only Agent)",
    version="1.0.0",
    lifespan=lifespan,
)

# Allow local Vite frontend to connect smoothly.
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=False,
    allow_methods=["GET", "POST", "OPTIONS"],
    allow_headers=["*"],
)


@app.get("/metrics", response_class=PlainTextResponse)
def prometheus_metrics() -> str:
    return platform.render_prometheus_text()


@app.get("/health")
def health_alias():
    return {"status": "ok"}


@app.get("/api/health")
async def health_check():
    prom_ok = False
    try:
        async with httpx.AsyncClient(timeout=1.0) as client:
            resp = await client.get(f"{PROMETHEUS_URL.rstrip('/')}/-/ready")
            prom_ok = resp.status_code == 200
    except Exception:
        prom_ok = False

    history = platform.get_history()
    return {
        "status": "ok",
        "mode": "read-only-agent",
        "prometheus_url": PROMETHEUS_URL,
        "prometheus_connected": prom_ok,
        "fault_mode": history["fault_mode"],
        "samples_buffered": len(history["timestamps"]),  # type: ignore[arg-type]
    }


@app.get("/api/target/metrics/history")
def target_metrics_history(metric: Optional[str] = Query(default=None)):
    return platform.get_history(metric=metric)


@app.get("/api/target/logs")
def target_logs(limit: int = Query(default=40, ge=1, le=150), service: Optional[str] = Query(default=None)):
    return {"logs": platform.get_logs(limit=limit, service=service)}


@app.get("/api/target/topology")
def target_topology():
    return TOPOLOGY


@app.get("/api/agent/investigate")
async def agent_investigate(sigma: float = Query(default=4.0, ge=1.5, le=8.0)):
    """Strictly READ-ONLY AI agentic workflow endpoint."""
    global _seq
    _seq += 1
    result = await run_readonly_investigation(
        platform=platform,
        prometheus_url=PROMETHEUS_URL,
        sigma=sigma,
        incident_seq=_seq,
    )
    inc = result.get("incident")
    if isinstance(inc, dict):
        inc_id = str(inc.get("id", f"INC-L{100 + _seq}"))
        for step in inc.get("steps", []):
            read_q = str(step.get("readQuery", ""))
            method = "SELECT" if read_q.strip().upper().startswith("SELECT") else "GET"
            _append_audit_entry(
                incident_id=inc_id,
                tool=str(step.get("category", "telemetry")).lower(),
                method=method,
                args={"query": read_q, "source": step.get("source", "")},
                result_payload=step.get("rawPreview", ""),
                ok=True,
            )
    return result


@app.post("/api/approvals/{incident_id}/decision")
def record_approval_decision(incident_id: str, payload: ApprovalDecisionRequest):
    """Record a human approval/rejection decision at the Level 2 approval gate.

    NEVER executes remediation or mutates target systems.
    """
    reviewer = payload.reviewer.strip() or "On-Call SRE"
    args = {
        "decision": payload.decision,
        "reviewer": reviewer,
        "comment": (payload.comment or "").strip(),
    }
    response_body = {
        "incident_id": incident_id,
        "decision": payload.decision,
        "reviewer": reviewer,
        "comment": args["comment"],
        "actions_applied": False,
        "execution_blocked": True,
        "message": "Decision logged to audit trail. No changes were applied to target systems.",
    }
    entry = _append_audit_entry(
        incident_id=incident_id,
        tool="human_approval_gate",
        method="DECISION",
        args=args,
        result_payload=response_body,
        ok=True,
    )
    return {**response_body, "audit_ts": entry["ts"], "result_hash_sha256": entry["result_hash_sha256"]}


@app.get("/api/approvals/{incident_id}")
def get_approval_decisions(incident_id: str):
    """Retrieve recorded human approval gate decisions for an incident."""
    entries = _read_audit_entries(incident_id=incident_id, tool="human_approval_gate")
    return {"incident_id": incident_id, "decisions": entries}


@app.get("/api/audit")
def get_audit_log(incident_id: Optional[str] = Query(default=None)):
    """Retrieve persistent read-only tool and human approval gate audit entries."""
    entries = _read_audit_entries(incident_id=incident_id)
    return {"entries": entries, "total": len(entries)}


@app.post("/demo/inject/{mode}")
def demo_inject(mode: str):
    """Trigger a fault on the DEMO TARGET APP (used by presenter/judge, NEVER by the AI agent)."""
    valid_modes: dict[str, FaultMode] = {
        "healthy": "healthy",
        "reset": "healthy",
        "db-pool": "db-pool",
        "downstream-api": "downstream-api",
        "cpu-spike": "cpu-spike",
        "queue-backlog": "queue-backlog",
    }
    if mode not in valid_modes:
        raise HTTPException(status_code=400, detail=f"Unknown mode '{mode}'. Choose from: {list(valid_modes.keys())}")
    return platform.inject_fault(valid_modes[mode])
