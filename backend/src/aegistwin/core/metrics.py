"""Prometheus metrics + lightweight in-process rolling stats used by the Analytics page (real measurements only)."""
from __future__ import annotations

import time
from collections import deque

import numpy as np
from prometheus_client import Counter, Gauge, Histogram

PROCESS_START = time.time()

HTTP_LAT = Histogram("aegis_http_request_seconds", "HTTP request latency", ["method", "route", "status"], buckets=(.005, .01, .025, .05, .1, .25, .5, 1, 2.5, 5))
TICKS = Counter("aegis_engine_ticks_total", "Engine ticks executed")
TICK_SEC = Histogram("aegis_engine_tick_seconds", "Engine tick duration", buckets=(.01, .025, .05, .1, .25, .5, 1, 2))
EVENTS = Counter("aegis_security_events_total", "Security events persisted", ["source", "severity"])
INFER_SEC = Histogram("aegis_inference_seconds", "Model inference latency per call", ["model"], buckets=(.001, .0025, .005, .01, .025, .05, .1, .25, .5))
WS_CLIENTS = Gauge("aegis_ws_clients", "Connected WebSocket clients")
INCIDENTS = Counter("aegis_incidents_created_total", "Incidents created", ["verdict"])


class Rolling:
    """Rolling window of (timestamp, value) used for p50/p95 and rates."""

    def __init__(self, maxlen: int = 5000):
        self.d: deque[tuple[float, float]] = deque(maxlen=maxlen)

    def add(self, v: float, t: float | None = None) -> None:
        self.d.append((t or time.time(), v))

    def values(self, window_s: float | None = None) -> np.ndarray:
        now = time.time()
        return np.array([v for t, v in self.d if window_s is None or now - t <= window_s])

    def summary(self, window_s: float | None = 600) -> dict[str, float | int | None]:
        a = self.values(window_s)
        if a.size == 0:
            return {"n": 0, "p50": None, "p95": None, "mean": None, "max": None}
        return {"n": int(a.size), "p50": float(np.percentile(a, 50)), "p95": float(np.percentile(a, 95)), "mean": float(a.mean()), "max": float(a.max())}

    def rate_per_s(self, window_s: float = 60) -> float:
        now = time.time()
        return sum(1 for t, _ in self.d if now - t <= window_s) / window_s


API_LATENCY_MS = Rolling(20000)
EVENT_PROC_MS = Rolling(20000)
TICK_MS = Rolling(5000)
EVENT_COUNT = Rolling(50000)
