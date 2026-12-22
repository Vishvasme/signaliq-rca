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
import os
from contextlib import asynccontextmanager
from typing import Optional

import httpx
from fastapi import FastAPI, HTTPException, Query, Response
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import PlainTextResponse

from agent import read_audit_log, run_readonly_investigation
from target_service import TOPOLOGY, FaultMode, LiveTargetPlatform

PROMETHEUS_URL = os.getenv("PROMETHEUS_URL", "http://127.0.0.1:9090")
platform = LiveTargetPlatform(history_len=60)
_seq = 0
_bg_task: Optional[asyncio.Task[None]] = None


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
    return await run_readonly_investigation(
        platform=platform,
        prometheus_url=PROMETHEUS_URL,
        sigma=sigma,
        incident_seq=_seq,
    )


@app.get("/api/audit")
def get_audit_log(limit: int = Query(default=100, ge=1, le=500)):
    """Read-only endpoint returning recent agent tool call audit entries."""
    entries = read_audit_log(limit=limit)
    return {
        "read_only": True,
        "count": len(entries),
        "entries": entries,
    }


@app.post("/demo/inject/{mode}")
def demo_inject(mode: str, response: Response):
    """Trigger a fault on the DEMO TARGET APP (used by presenter/judge, NEVER by the AI agent)."""
    demo_enabled = os.getenv("DEMO_MODE", "true").strip().lower() in ("1", "true", "yes", "on")
    if not demo_enabled:
        raise HTTPException(
            status_code=403,
            detail="Fault injection is disabled. This endpoint is a local demo harness, not used by the agent.",
        )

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
    response.headers["X-Demo-Control-Plane"] = "true"
    payload = platform.inject_fault(valid_modes[mode])
    return {
        **payload,
        "demo_control_plane": True,
    }
