"""Simulated live microservices target platform for SignalIQ Level 1 demo.

Exposes:
- Real-time rolling metric history (latency, error rate, CPU, DB connections, queue depth)
- Prometheus text exposition format (/metrics)
- Structured JSON application log ring buffer
- Service dependency graph snapshot
- Triggerable fault-injection modes (db-pool, downstream-api, cpu-spike, queue-backlog)
"""

from __future__ import annotations

import math
import random
import threading
import time
from collections import deque
from dataclasses import dataclass, field
from datetime import datetime, timezone
from typing import Deque, Dict, List, Literal, Optional

FaultMode = Literal["healthy", "db-pool", "downstream-api", "cpu-spike", "queue-backlog"]


def _utc_hms() -> str:
    return datetime.now(timezone.utc).strftime("%H:%M:%S")


def _utc_iso() -> str:
    return datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")


@dataclass
class LogEntry:
    timestamp: str
    service: str
    level: str
    message: str
    meta: Dict[str, object] = field(default_factory=dict)

    def to_dict(self) -> Dict[str, object]:
        return {
            "timestamp": self.timestamp,
            "service": self.service,
            "level": self.level,
            "message": self.message,
            "meta": self.meta,
        }


TOPOLOGY = {
    "nodes": [
        {"key": "frontend", "label": "Frontend Web", "tier": "Edge"},
        {"key": "gateway", "label": "API Gateway", "tier": "Ingress"},
        {"key": "auth", "label": "Auth Service", "tier": "Core"},
        {"key": "orders", "label": "Order Processing", "tier": "Core"},
        {"key": "payments", "label": "Payment Service", "tier": "Core"},
        {"key": "cache", "label": "Redis Cache", "tier": "Data"},
        {"key": "db", "label": "PostgreSQL DB", "tier": "Data"},
        {"key": "queue", "label": "Message Queue", "tier": "Async"},
        {"key": "ext", "label": "External Payment API", "tier": "3rd Party"},
    ],
    "edges": [
        ["frontend", "gateway"],
        ["gateway", "auth"],
        ["gateway", "orders"],
        ["gateway", "payments"],
        ["orders", "cache"],
        ["orders", "db"],
        ["orders", "queue"],
        ["payments", "ext"],
    ],
}


class LiveTargetPlatform:
    """Thread-safe rolling telemetry + logs generator that behaves like a real live service."""

    def __init__(self, history_len: int = 60) -> None:
        self._lock = threading.Lock()
        self._history_len = history_len
        self._fault_mode: FaultMode = "healthy"
        self._fault_ticks: int = 0
        self._db_exporter_online: bool = True
        self._rng = random.Random(42)

        self.metrics: Dict[str, Deque[float]] = {
            "orders_p95_latency_ms": deque(maxlen=history_len),
            "gateway_error_rate_pct": deque(maxlen=history_len),
            "auth_cpu_pct": deque(maxlen=history_len),
            "db_active_connections": deque(maxlen=history_len),
            "queue_depth_msgs": deque(maxlen=history_len),
            "payment_vendor_span_ms": deque(maxlen=history_len),
        }
        self.timestamps: Deque[str] = deque(maxlen=history_len)
        self.logs: Deque[LogEntry] = deque(maxlen=150)

        # Pre-seed a clean healthy baseline so anomaly detection works immediately on startup.
        for i in range(history_len):
            self._append_sample(seed_offset=i)

    def _append_sample(self, seed_offset: Optional[int] = None) -> None:
        r = self._rng.random()
        phase = seed_offset if seed_offset is not None else int(time.time())
        wave = math.sin(phase / 5.0)

        lat = 205.0 + (r - 0.5) * 32.0 + wave * 8.0
        err = max(0.08, 0.35 + (r - 0.5) * 0.16)
        cpu = 35.0 + (r - 0.5) * 7.0 + wave * 2.5
        db_conn = 34.0 + (r - 0.5) * 6.0
        queue = 1200.0 + (r - 0.5) * 140.0
        vendor_ms = 120.0 + (r - 0.5) * 18.0

        mode = self._fault_mode
        if mode != "healthy":
            self._fault_ticks += 1
            ramp = min(1.0, self._fault_ticks / 4.0)
            if mode == "db-pool":
                lat = 210.0 + ramp * 2630.0 + (r - 0.5) * 90.0
                err = 0.4 + ramp * 7.8 + (r - 0.5) * 0.4
                db_conn = min(100.0, 36.0 + ramp * 64.0)
            elif mode == "downstream-api":
                lat = 280.0 + ramp * 1640.0 + (r - 0.5) * 70.0
                err = 0.3 + ramp * 4.2 + (r - 0.5) * 0.3
                vendor_ms = 120.0 + ramp * 1500.0 + (r - 0.5) * 60.0
            elif mode == "cpu-spike":
                cpu = min(98.5, 35.0 + ramp * 59.0 + (r - 0.5) * 2.5)
                lat = 215.0 + ramp * 680.0 + (r - 0.5) * 40.0
                err = 0.35 + ramp * 1.4
            elif mode == "queue-backlog":
                queue = 1200.0 + ramp * 17200.0 + (r - 0.5) * 350.0
                lat = 215.0 + ramp * 420.0 + (r - 0.5) * 30.0

        self.metrics["orders_p95_latency_ms"].append(round(lat, 2))
        self.metrics["gateway_error_rate_pct"].append(round(err, 2))
        self.metrics["auth_cpu_pct"].append(round(cpu, 2))
        self.metrics["db_active_connections"].append(round(db_conn, 0))
        self.metrics["queue_depth_msgs"].append(round(queue, 0))
        self.metrics["payment_vendor_span_ms"].append(round(vendor_ms, 2))
        self.timestamps.append(_utc_hms())

    def tick(self) -> None:
        with self._lock:
            self._append_sample()
            self._emit_periodic_logs()

    def _emit_periodic_logs(self) -> None:
        now = _utc_iso()
        mode = self._fault_mode
        if mode == "db-pool":
            self.logs.append(
                LogEntry(
                    timestamp=now,
                    service="orders-app",
                    level="ERROR",
                    message='timeout acquiring connection from pool (active=100/100, waiting=37)',
                    meta={"pool_size": 100, "waiting": 37},
                )
            )
        elif mode == "downstream-api":
            self.logs.append(
                LogEntry(
                    timestamp=now,
                    service="payments-svc",
                    level="WARN",
                    message="upstream timeout after 1500ms on POST /v2/charge (external vendor)",
                    meta={"route": "/checkout", "vendor_span_ms": self.metrics["payment_vendor_span_ms"][-1]},
                )
            )
        elif mode == "cpu-spike":
            self.logs.append(
                LogEntry(
                    timestamp=now,
                    service="auth-svc",
                    level="WARN",
                    message="LOGIN_FAILED burst 4120/min from 14 source CIDR blocks (bcrypt CPU saturation)",
                    meta={"failed_per_min": 4120, "top_cidrs": 14},
                )
            )
        elif mode == "queue-backlog":
            self.logs.append(
                LogEntry(
                    timestamp=now,
                    service="consumer-worker",
                    level="INFO",
                    message="consumer throughput dropped 60% (publish rate steady at 410 msgs/s); log_level=INFO",
                    meta={"publish_rps": 410, "consume_rps": 163},
                )
            )

    def inject_fault(self, mode: FaultMode) -> Dict[str, object]:
        with self._lock:
            self._fault_mode = mode
            self._fault_ticks = 0
            self._db_exporter_online = mode != "queue-backlog"
            now = _utc_iso()

            if mode == "healthy":
                self.logs.append(LogEntry(now, "platform", "INFO", "All demo faults cleared; baseline restored"))
                # Refill full healthy window so baseline resets cleanly between faults/tests.
                for _ in range(self._history_len):
                    self._append_sample()
            elif mode == "db-pool":
                self.logs.append(
                    LogEntry(now, "scheduler", "INFO", "batch-export-daily job started holding 63 DB connections")
                )
            elif mode == "downstream-api":
                self.logs.append(
                    LogEntry(now, "gateway", "WARN", "Elevated p99 latency isolated to /checkout and /payments routes")
                )
            elif mode == "cpu-spike":
                self.logs.append(
                    LogEntry(now, "ci-cd", "INFO", "No deployments or config changes in last 24 hours")
                )
            elif mode == "queue-backlog":
                self.logs.append(
                    LogEntry(now, "pg-exporter", "ERROR", "ECONNREFUSED: PostgreSQL exporter unreachable on consumer shard")
                )

            # Advance 6 samples so judges can immediately see and diagnose the spike!
            if mode != "healthy":
                for _ in range(6):
                    self._append_sample()
                    self._emit_periodic_logs()

            return {
                "mode": self._fault_mode,
                "db_exporter_online": self._db_exporter_online,
                "latest": self._snapshot_locked(),
            }

    def _snapshot_locked(self) -> Dict[str, float]:
        return {k: list(v)[-1] for k, v in self.metrics.items() if v}

    def get_history(self, metric: Optional[str] = None) -> Dict[str, object]:
        with self._lock:
            if metric and metric in self.metrics:
                return {
                    "metric": metric,
                    "timestamps": list(self.timestamps),
                    "values": list(self.metrics[metric]),
                }
            return {
                "fault_mode": self._fault_mode,
                "timestamps": list(self.timestamps),
                "metrics": {k: list(v) for k, v in self.metrics.items()},
            }

    def get_logs(self, limit: int = 40, service: Optional[str] = None) -> List[Dict[str, object]]:
        with self._lock:
            entries = list(self.logs)
            if service:
                entries = [e for e in entries if e.service == service]
            return [e.to_dict() for e in entries[-limit:]]

    def get_db_stats(self) -> Dict[str, object]:
        with self._lock:
            if not self._db_exporter_online:
                return {"online": False, "error": "ECONNREFUSED: pg_exporter unreachable"}
            active = int(self.metrics["db_active_connections"][-1])
            return {
                "online": True,
                "max_connections": 100,
                "active_connections": active,
                "idle_in_transaction": max(0, active - 42) if active >= 80 else 4,
                "waiting_requests": 37 if active >= 95 else 0,
            }

    def render_prometheus_text(self) -> str:
        """Render standard Prometheus exposition format so Prometheus can scrape /metrics."""
        with self._lock:
            snap = self._snapshot_locked()
            lines = [
                "# HELP signaliq_orders_p95_latency_ms Simulated Order Processing p95 latency in ms",
                "# TYPE signaliq_orders_p95_latency_ms gauge",
                f'signaliq_orders_p95_latency_ms{{service="orders"}} {snap["orders_p95_latency_ms"]}',
                "# HELP signaliq_gateway_error_rate_pct Simulated API Gateway HTTP error rate %",
                "# TYPE signaliq_gateway_error_rate_pct gauge",
                f'signaliq_gateway_error_rate_pct{{service="gateway"}} {snap["gateway_error_rate_pct"]}',
                "# HELP signaliq_auth_cpu_pct Simulated Auth Service CPU utilisation %",
                "# TYPE signaliq_auth_cpu_pct gauge",
                f'signaliq_auth_cpu_pct{{service="auth"}} {snap["auth_cpu_pct"]}',
                "# HELP signaliq_db_active_connections Active PostgreSQL connections (max 100)",
                "# TYPE signaliq_db_active_connections gauge",
                f'signaliq_db_active_connections{{service="db"}} {snap["db_active_connections"]}',
                "# HELP signaliq_queue_depth_msgs Pending messages in RabbitMQ queue",
                "# TYPE signaliq_queue_depth_msgs gauge",
                f'signaliq_queue_depth_msgs{{service="queue"}} {snap["queue_depth_msgs"]}',
                "# HELP signaliq_payment_vendor_span_ms External payment provider span duration in ms",
                "# TYPE signaliq_payment_vendor_span_ms gauge",
                f'signaliq_payment_vendor_span_ms{{service="payments"}} {snap["payment_vendor_span_ms"]}',
            ]
            return "\n".join(lines) + "\n"
