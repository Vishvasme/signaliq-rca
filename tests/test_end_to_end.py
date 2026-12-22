"""End-to-end API tests for SignalIQ FastAPI backend."""

from __future__ import annotations

import os
import sys
from pathlib import Path

from fastapi.testclient import TestClient

BACKEND_DIR = Path(__file__).resolve().parent.parent / "backend"
if str(BACKEND_DIR) not in sys.path:
    sys.path.insert(0, str(BACKEND_DIR))

import main  # noqa: E402


def test_end_to_end_inject_and_investigate() -> None:
    with TestClient(main.app) as client:
        os.environ["DEMO_MODE"] = "true"
        inject_resp = client.post("/demo/inject/db-pool")
        assert inject_resp.status_code == 200
        inject_body = inject_resp.json()
        assert inject_body["mode"] == "db-pool"
        assert inject_body["demo_control_plane"] is True
        assert inject_resp.headers.get("X-Demo-Control-Plane") == "true"

        inv_resp = client.get("/api/agent/investigate?sigma=4.0")
        assert inv_resp.status_code == 200
        body = inv_resp.json()

        assert body["detected"] is True
        diag = body["diagnosis"]
        assert 0.0 <= diag["confidence"] <= 1.0
        assert len(diag["evidence"]) >= 1
        assert len(diag["causal_chain"]) >= 1
        assert diag["read_only"] is True
        assert all(tc["method"] == "GET" for tc in diag["tool_calls"])

        # Verify /api/audit returns recent entries
        audit_resp = client.get("/api/audit?limit=10")
        assert audit_resp.status_code == 200
        audit_body = audit_resp.json()
        assert audit_body["read_only"] is True
        assert audit_body["count"] >= 1

        # Reset target platform back to healthy
        reset_resp = client.post("/demo/inject/healthy")
        assert reset_resp.status_code == 200


def test_demo_inject_gated_when_disabled() -> None:
    with TestClient(main.app) as client:
        prev = os.environ.get("DEMO_MODE")
        os.environ["DEMO_MODE"] = "false"
        try:
            resp = client.post("/demo/inject/db-pool")
            assert resp.status_code == 403
            assert "Fault injection is disabled" in resp.json()["detail"]
        finally:
            if prev is None:
                os.environ.pop("DEMO_MODE", None)
            else:
                os.environ["DEMO_MODE"] = prev
