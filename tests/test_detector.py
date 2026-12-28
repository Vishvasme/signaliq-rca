"""Unit tests for SignalIQ rolling z-score anomaly detection in backend/agent.py."""

from __future__ import annotations

import asyncio
import sys
from pathlib import Path

BACKEND_DIR = Path(__file__).resolve().parent.parent / "backend"
if str(BACKEND_DIR) not in sys.path:
    sys.path.insert(0, str(BACKEND_DIR))

from agent import _mean_std, run_readonly_investigation  # noqa: E402
from target_service import LiveTargetPlatform  # noqa: E402


def test_mean_std_baseline_calculation() -> None:
    values = [200.0, 205.0, 198.0, 202.0, 204.0, 199.0, 201.0, 203.0, 200.0, 202.0]
    mu, std = _mean_std(values)
    assert abs(mu - 201.4) < 1e-6
    assert std > 0.0

    # Constant series should return a safe non-zero std floor
    c_mu, c_std = _mean_std([100.0, 100.0, 100.0])
    assert c_mu == 100.0
    assert c_std > 0.0


def test_detector_flags_injected_db_pool_spike() -> None:
    platform = LiveTargetPlatform(history_len=60)
    platform.inject_fault("db-pool")

    result = asyncio.run(
        run_readonly_investigation(
            platform=platform,
            prometheus_url="http://127.0.0.1:59999",
            sigma=4.0,
            incident_seq=1,
        )
    )

    assert result["detected"] is True
    assert result["peak_z_score"] > 4.0
    incident = result["incident"]
    assert incident is not None
    assert "pool" in incident["rootCause"]["title"].lower()


def test_detector_stays_silent_on_healthy_baseline() -> None:
    platform = LiveTargetPlatform(history_len=60)

    result = asyncio.run(
        run_readonly_investigation(
            platform=platform,
            prometheus_url="http://127.0.0.1:59999",
            sigma=4.0,
            incident_seq=2,
        )
    )

    assert result["detected"] is False
    assert result["peak_z_score"] < 4.0
    assert result["incident"] is None
