"""SIMULATED security / cloud / OT event sources.

Origins (every event carries `origin`):
  * "simulated"                  – generated here (auth logs, config events, cloud metrics, OT writes)
  * "dataset_replay:kddcup99"    – real labelled connection records from the held-out KDD Cup 99 test split, attached to a simulated asset
Ground-truth labels (`sim_label`) exist only for evaluating detectors; detectors never read them.
"""
from __future__ import annotations

from dataclasses import dataclass, field
from typing import Any

import numpy as np
import pandas as pd

USERS = {
    "op.martinez": {"role": "operator", "hours": (6, 14), "home": ["10.20.1.11", "10.20.1.12"]},
    "op.lindqvist": {"role": "operator", "hours": (14, 22), "home": ["10.20.1.13"]},
    "eng.chen": {"role": "engineer", "hours": (8, 18), "home": ["10.20.2.21", "10.20.2.22"]},
    "tech.okafor": {"role": "technician", "hours": (7, 16), "home": ["10.20.3.31"]},
    "admin.rossi": {"role": "admin", "hours": (8, 17), "home": ["10.20.9.5"]},
}
LOGIN_TARGETS = {"operator": ["HMI-01"], "engineer": ["HMI-01", "HIST-01", "GW-EDGE-01"], "technician": ["HMI-01", "HIST-01"],
                 "admin": ["HMI-01", "HIST-01", "GW-EDGE-01", "FW-OT-01", "SW-CORE-01", "CLOUD-IOT-01"]}
ATTACKER_IPS = ["203.0.113.45", "198.51.100.77", "192.0.2.201"]  # RFC 5737 documentation ranges (never real hosts)
USER_LOGIN_RATE = 0.012   # per on-shift user per second (about one session every 80 s of platform time)
USER_DWELL_S = 20.0       # a user does not start another session within 20 s of the previous one
SIM_HOUR_SECONDS = 60.0  # 1 simulated hour == 60 real seconds (a 24-minute "day") so shift patterns are visible in a demo


def sim_hour(ts: float) -> float:
    return (ts / SIM_HOUR_SECONDS) % 24.0


@dataclass
class RawEvent:
    ts: float
    asset_id: str
    source: str          # auth | config | network | cloud | ot
    event_type: str
    attrs: dict[str, Any] = field(default_factory=dict)
    origin: str = "simulated"
    scenario_id: str | None = None


def _in_shift(user: str, hour: float) -> bool:
    a, b = USERS[user]["hours"]
    return a <= hour < b


# =====================================================================================================
# Auth log generator (also used offline to train the auth anomaly model)
# =====================================================================================================
class AuthLogSimulator:
    def __init__(self, seed: int = 3):
        self.rng = np.random.default_rng(seed)
        self._last_login: dict[str, float] = {}

    def baseline(self, ts: float) -> list[RawEvent]:
        """Normal behaviour: each on-shift user starts a session now and then (per-user rate, human pace: never more often than every
        USER_DWELL_S) from a home IP, with rare typo-failures.

        History: the first version drew ONE login per tick for a random user (a plant-wide 16 %/s regardless of how many people are on shift) -
        a lone operator logged in every ~6 s and an admin touched 4 hosts within seconds. Measuring the healthy fleet showed this made the
        lateral-movement and success-after-failures rules fire on benign traffic, so the generator was made per-user and paced."""
        h = sim_hour(ts)
        out: list[RawEvent] = []
        for u in USERS:
            if not _in_shift(u, h) or ts - self._last_login.get(u, -1e18) < USER_DWELL_S or self.rng.random() > USER_LOGIN_RATE:
                continue
            self._last_login[u] = ts
            role = USERS[u]["role"]
            tgt = str(self.rng.choice(LOGIN_TARGETS[role]))
            ip = str(self.rng.choice(USERS[u]["home"]))
            if self.rng.random() < 0.06:  # typo then success
                out.append(RawEvent(ts, tgt, "auth", "auth.login_failure", {"user": u, "src_ip": ip, "method": "hmi", "sim_hour": h, "sim_label": 0}))
            out.append(RawEvent(ts + 0.01, tgt, "auth", "auth.login_success", {"user": u, "src_ip": ip, "method": "hmi", "sim_hour": h, "sim_label": 0}))
        return out

    def brute_force(self, ts: float, target: str = "HMI-01", user: str = "admin.rossi", attempts: int = 14, succeed: bool = True,
                    ip: str | None = None, hour: float | None = None, scenario_id: str | None = None) -> list[RawEvent]:
        ip = ip or ATTACKER_IPS[0]
        h = sim_hour(ts) if hour is None else hour
        ev = [RawEvent(ts + i * 0.4, target, "auth", "auth.login_failure", {"user": user, "src_ip": ip, "method": "rdp", "sim_hour": h, "sim_label": 1}, scenario_id=scenario_id)
              for i in range(attempts)]
        if succeed:
            ev.append(RawEvent(ts + attempts * 0.4 + 0.5, target, "auth", "auth.login_success", {"user": user, "src_ip": ip, "method": "rdp", "sim_hour": h, "sim_label": 1}, scenario_id=scenario_id))
        return ev

    def off_hours_new_ip(self, ts: float, target: str = "HMI-01", user: str = "eng.chen", scenario_id: str | None = None) -> list[RawEvent]:
        return [RawEvent(ts, target, "auth", "auth.login_success", {"user": user, "src_ip": ATTACKER_IPS[1], "method": "rdp", "sim_hour": 3.0, "sim_label": 1}, scenario_id=scenario_id)]

    def lateral_movement(self, ts: float, user: str = "admin.rossi", scenario_id: str | None = None) -> list[RawEvent]:
        tg = ["HMI-01", "HIST-01", "GW-EDGE-01", "SW-CORE-01", "FW-OT-01"]
        return [RawEvent(ts + i * 3.0, t, "auth", "auth.login_success", {"user": user, "src_ip": "10.20.1.13", "method": "ssh", "sim_hour": 2.5, "sim_label": 1}, scenario_id=scenario_id)
                for i, t in enumerate(tg)]


# =====================================================================================================
# Runtime security-event simulator
# =====================================================================================================
class SecurityEventSimulator:
    def __init__(self, seed: int = 5, kdd_pool: pd.DataFrame | None = None):
        self.rng = np.random.default_rng(seed)
        self.auth = AuthLogSimulator(seed + 1)
        self.kdd = kdd_pool
        self._cloud_state = {a: {"cpu": 35.0, "mem": 52.0, "egress": 4.0, "ingest": 120.0, "err": 0.4} for a in ("CLOUD-IOT-01", "CLOUD-DB-01", "CLOUD-ML-01")}
        self._cloud_boost: dict[str, tuple[float, float, float]] = {}  # asset -> (until_ts, egress_mult, cpu_add)

    def set_kdd_pool(self, pool: pd.DataFrame) -> None:
        self.kdd = pool

    # ---- baseline ----------------------------------------------------------------------------------
    def baseline(self, ts: float) -> list[RawEvent]:
        out = self.auth.baseline(ts)
        if self.kdd is not None and self.rng.random() < 0.5:
            out.append(self._network_event(ts, "normal"))
        return out

    def _network_event(self, ts: float, category: str, scenario_id: str | None = None, asset: str | None = None) -> RawEvent:
        pool = self.kdd[self.kdd.category == category]
        row = pool.iloc[int(self.rng.integers(len(pool)))]
        feats = {k: (v.item() if hasattr(v, "item") else v) for k, v in row.drop(["category", "attack_type"]).to_dict().items()}
        tgt = asset or str(self.rng.choice(["SW-CORE-01", "FW-OT-01", "GW-EDGE-01", "HIST-01"]))
        return RawEvent(ts, tgt, "network", "network.connection", {"features": feats, "dataset_label": row["category"], "dataset_attack_type": row["attack_type"]},
                        origin="dataset_replay:kddcup99", scenario_id=scenario_id)

    def network_burst(self, ts: float, category: str, n: int, asset: str, scenario_id: str | None = None, spacing: float = 0.5) -> list[RawEvent]:
        if self.kdd is None:
            return []
        return [self._network_event(ts + i * spacing, category, scenario_id, asset) for i in range(n)]

    # ---- OT / config -------------------------------------------------------------------------------
    def config_change(self, ts: float, asset_id: str, change: str = "plc_program_change", authorized: bool = False, user: str | None = None,
                      scenario_id: str | None = None) -> RawEvent:
        return RawEvent(ts, asset_id, "config", f"config.{change}", {
            "user": user or ("eng.chen" if authorized else "unknown"), "change_ticket": "CHG-1042" if authorized else None,
            "authorized_window": authorized, "src_ip": "10.20.2.21" if authorized else ATTACKER_IPS[0],
            "blocks_modified": 2 if authorized else 7, "sim_label": 0 if authorized else 1}, scenario_id=scenario_id)

    def ot_write(self, ts: float, asset_id: str, src_ip: str = ATTACKER_IPS[0], scenario_id: str | None = None) -> RawEvent:
        return RawEvent(ts, asset_id, "ot", "ot.unauthorized_write", {"protocol": "modbus_tcp", "function_code": 16, "src_ip": src_ip, "src_known": False,
                                                                     "registers": 12, "sim_label": 1}, scenario_id=scenario_id)

    # ---- cloud ---------------------------------------------------------------------------------------
    def cloud_metrics(self, ts: float) -> list[dict[str, Any]]:
        out = []
        for a, s in self._cloud_state.items():
            until, egress_mult, cpu_add = self._cloud_boost.get(a, (0, 1.0, 0.0))
            active = ts < until
            cpu = float(np.clip(s["cpu"] + self.rng.normal(0, 2.0) + (cpu_add if active else 0), 1, 100))
            egress = float(max(0.1, s["egress"] * (egress_mult if active else 1.0) * (1 + self.rng.normal(0, 0.06))))
            out.append({"ts": ts, "asset_id": a, "cpu_pct": cpu, "mem_pct": float(np.clip(s["mem"] + self.rng.normal(0, 1.0), 1, 100)),
                        "egress_mbps": egress, "ingest_msgs_s": float(max(0, s["ingest"] * (1 + self.rng.normal(0, 0.05)))),
                        "api_error_rate": float(max(0, s["err"] + self.rng.normal(0, 0.08) + (3.0 if active and cpu_add else 0))), "simulated": True})
        return out

    def cloud_spike(self, ts: float, asset_id: str = "CLOUD-IOT-01", duration: float = 60.0, egress_mult: float = 9.0, cpu_add: float = 35.0) -> None:
        self._cloud_boost[asset_id] = (ts + duration, egress_mult, cpu_add)
