"""Tests for SignalIQ read-only tool registry, guardrails, and audit logging."""

from __future__ import annotations

import asyncio
import json
import sys
from pathlib import Path

import pytest

BACKEND_DIR = Path(__file__).resolve().parent.parent / "backend"
if str(BACKEND_DIR) not in sys.path:
    sys.path.insert(0, str(BACKEND_DIR))

import agent  # noqa: E402
from target_service import LiveTargetPlatform  # noqa: E402


def test_all_registered_tools_are_get_and_readonly() -> None:
    assert len(agent.READ_ONLY_TOOLS) >= 4
    for name, spec in agent.READ_ONLY_TOOLS.items():
        assert spec.get("method") == "GET", f"Tool {name} must use GET"
        assert spec.get("read_only") is True, f"Tool {name} must have read_only=True"
        assert "/demo/inject" not in name
        assert "/demo/inject" not in str(spec.get("endpoint", ""))


@pytest.mark.parametrize("bad_method", ["POST", "PUT", "PATCH", "DELETE"])
def test_guard_rejects_mutating_methods(bad_method: str) -> None:
    temp_registry: dict = {}
    with pytest.raises(ValueError, match="Read-only guardrail violation"):
        agent.register_readonly_tool(
            "bad_tool",
            {"method": bad_method, "read_only": True, "endpoint": "/api/something"},
            registry=temp_registry,
        )


def test_guard_rejects_demo_inject_in_registry() -> None:
    temp_registry: dict = {}
    with pytest.raises(ValueError, match="demo control plane"):
        agent.register_readonly_tool(
            "inject_fault",
            {"method": "GET", "read_only": True, "endpoint": "/demo/inject/db-pool"},
            registry=temp_registry,
        )


def test_audit_log_entry_created_per_tool_call(tmp_path: Path) -> None:
    audit_file = tmp_path / "audit_log.jsonl"
    platform = LiveTargetPlatform(history_len=40)
    platform.inject_fault("db-pool")

    result = asyncio.run(
        agent.run_readonly_investigation(
            platform=platform,
            prometheus_url="http://127.0.0.1:59999",
            sigma=4.0,
            incident_seq=1,
            audit_path=audit_file,
        )
    )

    assert result["detected"] is True
    assert audit_file.exists()
    lines = [json.loads(line) for line in audit_file.read_text(encoding="utf-8").splitlines() if line.strip()]
    tool_calls = result["diagnosis"]["tool_calls"]
    assert len(lines) == len(tool_calls)
    for entry in lines:
        assert entry["method"] == "GET"
        assert entry["incident_id"] == result["diagnosis"]["incident_id"]
        assert len(entry["result_hash_sha256"]) == 64
        assert "ts" in entry
        assert "tool" in entry
