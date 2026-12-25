import sys
from pathlib import Path

from fastapi.testclient import TestClient

BACKEND_DIR = Path(__file__).resolve().parents[1] / "backend"
if str(BACKEND_DIR) not in sys.path:
    sys.path.insert(0, str(BACKEND_DIR))

import main  # noqa: E402

client = TestClient(main.app)


def test_level2_end_to_end_remediation_and_approval_gate():
    # 1. Inject db-pool fault
    inject_resp = client.post("/demo/inject/db-pool")
    assert inject_resp.status_code == 200
    assert inject_resp.json()["mode"] == "db-pool"

    # 2. Run read-only investigation
    inv_resp = client.get("/api/agent/investigate", params={"sigma": 3.5})
    assert inv_resp.status_code == 200
    inv_body = inv_resp.json()
    assert inv_body["detected"] is True
    incident = inv_body["incident"]
    incident_id = incident["id"]

    # Verify remediation_package fields
    pkg = inv_body["remediation_package"]
    assert pkg["status"] == "AWAITING_HUMAN_APPROVAL"
    assert pkg["actions_applied"] is False
    assert len(pkg["recommended_actions"]) >= 1
    assert len(pkg["risks"]) >= 1
    assert "expected_recovery" in pkg["impact"]
    assert isinstance(pkg["impact"]["affected_services"], list)
    assert len(pkg["validation_steps"]) >= 1
    assert len(pkg["rollback_plan"]["trigger_conditions"]) >= 1
    assert len(pkg["rollback_plan"]["steps"]) >= 1
    assert pkg["approval_gate"]["required"] is True
    assert pkg["approval_gate"]["stopped_at_gate"] is True

    # 3. Record human approval decision (must NOT apply any changes)
    decision_resp = client.post(
        f"/api/approvals/{incident_id}/decision",
        json={"decision": "APPROVE", "reviewer": "Test SRE", "comment": "Verified pool limits"},
    )
    assert decision_resp.status_code == 200
    decision_body = decision_resp.json()
    assert decision_body["incident_id"] == incident_id
    assert decision_body["decision"] == "APPROVE"
    assert decision_body["actions_applied"] is False
    assert decision_body["execution_blocked"] is True

    # 4. Verify decision via GET /api/approvals/{incident_id} and GET /api/audit
    get_dec_resp = client.get(f"/api/approvals/{incident_id}")
    assert get_dec_resp.status_code == 200
    decisions = get_dec_resp.json()["decisions"]
    assert any(
        d["incident_id"] == incident_id
        and d["tool"] == "human_approval_gate"
        and d["method"] == "DECISION"
        and d["args"]["decision"] == "APPROVE"
        for d in decisions
    )

    audit_resp = client.get("/api/audit", params={"incident_id": incident_id})
    assert audit_resp.status_code == 200
    audit_entries = audit_resp.json()["entries"]
    assert any(e["tool"] == "human_approval_gate" and e["method"] == "DECISION" for e in audit_entries)

    # 5. Reset to healthy state
    reset_resp = client.post("/demo/inject/reset")
    assert reset_resp.status_code == 200
    assert reset_resp.json()["mode"] == "healthy"
    healthy_resp = client.get("/api/agent/investigate", params={"sigma": 4.0})
    assert healthy_resp.status_code == 200
    assert healthy_resp.json()["detected"] is False
