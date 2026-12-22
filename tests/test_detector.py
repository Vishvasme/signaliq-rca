"""Unit tests for the SignalIQ rolling z-score anomaly detector."""

from __future__ import annotations

import sys
from pathlib import Path

BACKEND_DIR = Path(__file__).resolve().parent.parent / "backend"
if str(BACKEND_DIR) not in sys.path:
    sys.path.insert(0, str(BACKEND_DIR))

from agent import detect_anomalies  # noqa: E402


def test_detector_flags_injected_spike() -> None:
    baseline = [200.0, 205.0, 198.0, 202.0, 204.0, 199.0, 201.0, 203.0, 200.0, 202.0]
    spiked = baseline + [210.0, 215.0, 890.0, 1640.0, 2480.0]

    anomalies, best_metric, best_z, best_peak, _best_mu, _best_std = detect_anomalies(
        {"orders_p95_latency_ms": spiked},
        sigma=4.0,
    )

    assert len(anomalies) == 1
    assert best_metric == "orders_p95_latency_ms"
    assert best_z > 4.0
    assert best_peak == 2480.0


def test_detector_stays_silent_on_healthy_series() -> None:
    healthy = [100.0, 102.0, 98.0, 101.0, 99.0, 100.0, 101.0, 99.0, 100.0, 102.0, 99.0, 101.0, 100.0, 98.0, 101.0]
    anomalies, _best_metric, best_z, _best_peak, _best_mu, _best_std = detect_anomalies(
        {"auth_cpu_pct": healthy},
        sigma=4.0,
    )

    assert anomalies == []
    assert best_z < 4.0
