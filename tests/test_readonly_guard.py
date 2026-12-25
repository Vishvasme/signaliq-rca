import sys
from pathlib import Path

from fastapi.testclient import TestClient

BACKEND_DIR = Path(__file__).resolve().parents[1] / "backend"
if str(BACKEND_DIR) not in sys.path:
    sys.path.insert(0, str(BACKEND_DIR))

import agent  # noqa: E402
import main  # noqa: E402

client = TestClient(main.app)


def test_agent_tool_registry_is_strictly_readonly():
    assert len(agent.READ_ONLY_AGENT_TOOLS) >= 4
    for tool in agent.READ_ONLY_AGENT_TOOLS:
        assert tool["mutating"] is False
        assert tool["method"] in {"GET", "SELECT"}


def test_investigate_always_stops_at_human_approval_gate():
    for mode in ("db-pool", "downstream-api", "cpu-spike", "queue-backlog"):
        client.post("/demo/inject/reset")
        inject_resp = client.post(f"/demo/inject/{mode}")
        assert inject_resp.status_code == 200

        resp = client.get("/api/agent/investigate", params={"sigma": 3.0})
        assert resp.status_code == 200
        body = resp.json()
        assert body["detected"] is True
        assert body["incident"] is not None

        pkg = body["remediation_package"]
        assert pkg["status"] == "AWAITING_HUMAN_APPROVAL"
        assert pkg["actions_applied"] is False
        assert pkg["approval_gate"]["required"] is True
        assert pkg["approval_gate"]["stopped_at_gate"] is True

        inc_pkg = body["incident"]["remediation_package"]
        assert inc_pkg["status"] == "AWAITING_HUMAN_APPROVAL"
        assert inc_pkg["actions_applied"] is False

    reset_resp = client.post("/demo/inject/reset")
    assert reset_resp.status_code == 200
