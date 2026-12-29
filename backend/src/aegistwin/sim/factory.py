"""SIMULATED industrial telemetry generator.

Physics-inspired (not field-calibrated) time-series for 12 machines. Every reading is labelled `simulated=True`.
The generator is deterministic for a given seed and exposes a fault-injection API used by the simulation lab and by
the offline training-data generator for the anomaly detector.
"""
from __future__ import annotations

import math
from dataclasses import dataclass
from typing import Any

import numpy as np

from .topology import EFFICIENCY, MACHINES, PROFILES, AssetSpec, rated_values

FAULT_KINDS = ("bearing_wear", "overheating", "pressure_leak", "overload")


@dataclass
class Fault:
    kind: str
    asset_id: str
    start: float          # epoch seconds
    ramp_s: float
    hold_s: float         # seconds at full severity before the fault ends (inf = until cleared)
    severity: float       # 0..1+
    scenario_id: str | None = None
    cleared_at: float | None = None

    def envelope(self, t: float) -> float:
        if t < self.start:
            return 0.0
        if self.cleared_at is not None and t >= self.cleared_at:
            decay = max(0.0, 1.0 - (t - self.cleared_at) / 20.0)  # 20 s recovery
            return self.severity * decay * min(1.0, (self.cleared_at - self.start) / max(self.ramp_s, 1e-9))
        up = min(1.0, (t - self.start) / max(self.ramp_s, 1e-9))
        if t - self.start > self.ramp_s + self.hold_s:
            down = max(0.0, 1.0 - (t - self.start - self.ramp_s - self.hold_s) / 20.0)
            return self.severity * down
        return self.severity * up

    def finished(self, t: float) -> bool:
        end = self.cleared_at if self.cleared_at is not None else self.start + self.ramp_s + self.hold_s
        return t > end + 21.0


class _Machine:
    def __init__(self, spec: AssetSpec, rng: np.random.Generator, index: int, wear_speed: float):
        self.spec = spec
        self.p = PROFILES[spec.profile]  # type: ignore[index]
        self.rated = rated_values(spec)
        self.wear = float(spec.initial_wear_min)
        self.temp_state: float | None = None
        self.status = "running"
        self.status_until = 0.0
        self.index = index
        self.rng = rng
        self.wear_speed = wear_speed
        self.phase = rng.uniform(0, 2 * math.pi)

    def maintenance_status(self) -> str:
        if self.status == "maintenance":
            return "in_service"
        return "ok" if self.wear < 150 else ("due" if self.wear < 200 else "overdue")


class FactorySimulator:
    def __init__(self, seed: int = 7, wear_speed: float = 1.0):
        self.rng = np.random.default_rng(seed)
        self.machines = {a.id: _Machine(a, self.rng, i, wear_speed) for i, a in enumerate(MACHINES)}
        self.faults: list[Fault] = []
        self._last_t: float | None = None

    # ---- fault injection API ----------------------------------------------------------------
    def inject(self, kind: str, asset_id: str, start: float, ramp_s: float = 25, hold_s: float = 1e9,
               severity: float = 1.0, scenario_id: str | None = None) -> Fault:
        if kind not in FAULT_KINDS:
            raise ValueError(f"unknown fault kind {kind}")
        if asset_id not in self.machines:
            raise ValueError(f"unknown machine {asset_id}")
        f = Fault(kind, asset_id, start, ramp_s, hold_s, severity, scenario_id)
        self.faults.append(f)
        return f

    def clear(self, scenario_id: str | None = None, asset_id: str | None = None, t: float | None = None) -> int:
        n = 0
        for f in self.faults:
            if f.cleared_at is None and (scenario_id is None or f.scenario_id == scenario_id) and (asset_id is None or f.asset_id == asset_id):
                f.cleared_at = t if t is not None else (self._last_t or f.start)
                n += 1
        return n

    def perform_maintenance(self, asset_id: str, t: float, duration_s: float = 15.0) -> None:
        m = self.machines[asset_id]
        m.status, m.status_until = "maintenance", t + duration_s
        m.wear = 3.0
        self.clear(asset_id=asset_id, t=t)

    def active_faults(self, t: float, asset_id: str | None = None) -> list[Fault]:
        return [f for f in self.faults if (asset_id is None or f.asset_id == asset_id) and f.envelope(t) > 0.0]

    # ---- simulation step ---------------------------------------------------------------------
    def step(self, t: float) -> list[dict[str, Any]]:
        """Advance to epoch-second `t` and return one reading per machine."""
        dt = 1.0 if self._last_t is None else max(0.0, min(t - self._last_t, 10.0))
        self._last_t = t
        self.faults = [f for f in self.faults if not f.finished(t)]
        out = []
        for m in self.machines.values():
            out.append(self._reading(m, t, dt))
        return out

    def _env(self, asset_id: str, t: float) -> dict[str, float]:
        e = dict.fromkeys(FAULT_KINDS, 0.0)
        for f in self.faults:
            if f.asset_id == asset_id:
                e[f.kind] = max(e[f.kind], f.envelope(t))
        return e

    def _reading(self, m: _Machine, t: float, dt: float) -> dict[str, Any]:
        rng, p, rt = self.rng, m.p, m.rated
        spec = m.spec
        e = self._env(spec.id, t)
        any_fault = max(e.values())

        # status machine: random short changeovers (idle), scheduled maintenance, auto-maintenance when badly worn
        if m.status in ("idle", "maintenance") and t >= m.status_until:
            m.status = "running"
        if m.status == "running":
            if m.wear > 238 and any_fault < 0.05:
                m.status, m.status_until, m.wear = "maintenance", t + 20.0, 3.0
            elif any_fault < 0.05 and rng.random() < 0.0012 * dt and spec.profile in ("conveyor", "packaging", "robot"):
                m.status, m.status_until = "idle", t + float(rng.uniform(15, 40))
        running = m.status == "running"
        if running:
            m.wear += p["wear"] * m.wear_speed * dt * (1.0 + 0.8 * e["overload"])

        ambient = 24.0 + 1.2 * math.sin(2 * math.pi * t / 900.0) + (1.2 if spec.zone == "Utilities" else 0.0) + rng.normal(0, 0.08)
        load = 1.0 + 0.06 * math.sin(2 * math.pi * t / (45 + 7 * m.index) + m.phase) + rng.normal(0, 0.025)
        wear_over = max(m.wear - 60.0, 0.0)

        if running:
            rpm = rt["rated_rpm"] * (1 - 0.04 * (load - 1)) * (1 - 0.12 * e["overload"] - 0.03 * e["pressure_leak"]) + rng.normal(0, 0.008 * rt["rated_rpm"])
            torque = rt["rated_torque_nm"] * load * (1 + 0.0006 * wear_over) * (1 + 0.60 * e["overload"] + 0.10 * e["bearing_wear"]) + rng.normal(0, 0.02 * rt["rated_torque_nm"])
        else:
            rpm = abs(rng.normal(0, 6.0)) if m.status == "idle" else 0.0
            torque = abs(rng.normal(0, 0.4))
        mech_kw = max(torque, 0.0) * max(rpm, 0.0) * 2 * math.pi / 60 / 1000
        aux = p["aux"] * (1 if running else 0.35)
        energy = (mech_kw / EFFICIENCY + aux) * (1 + 0.12 * e["bearing_wear"] + 0.15 * e["pressure_leak"] + 0.05 * e["overheating"])
        energy += rng.normal(0, 0.02 * rt["rated_energy_kw"])

        rise_target = rt["rated_temp_rise_c"] * (0.82 + 0.18 * load) + 0.02 * wear_over * (rt["rated_temp_rise_c"] / 10)
        rise_target += 8 * e["bearing_wear"] + 22 * e["overheating"] + 10 * e["overload"]
        if not running:
            rise_target = 1.5 if m.status == "idle" else 0.5
        target = ambient + rise_target
        m.temp_state = target if m.temp_state is None else m.temp_state + 0.25 * min(dt, 4) * (target - m.temp_state)
        temperature = m.temp_state + rng.normal(0, 0.12)

        vib_noise = 0.06 * (1 + 2 * e["bearing_wear"])
        vib = rt["rated_vibration_mms"] * (0.88 + 0.12 * (rpm / rt["rated_rpm"])) * (1 + 0.0012 * wear_over)
        vib *= (1 + 2.6 * e["bearing_wear"]) * (1 + 0.8 * e["overload"])
        vib = vib * math.exp(rng.normal(0, vib_noise)) if running else abs(rng.normal(0.05, 0.02))

        pressure = rt["rated_pressure_bar"] * (1 - 0.35 * e["pressure_leak"] - 0.04 * e["overheating"]) * (1 + rng.normal(0, 0.012))
        if not running:
            pressure *= 0.15 if m.status == "maintenance" else 0.85
        humidity = float(np.clip(55 - 1.6 * (ambient - 24) + rng.normal(0, 1.0), 15, 90))

        return {
            "ts": t, "asset_id": spec.id, "status": m.status, "maintenance_status": m.maintenance_status(),
            "temperature_c": round(float(temperature), 3), "ambient_temp_c": round(float(ambient), 3),
            "humidity_pct": round(humidity, 2), "vibration_mms": round(float(vib), 4), "pressure_bar": round(float(pressure), 3),
            "rpm": round(float(max(rpm, 0.0)), 2), "energy_kw": round(float(max(energy, 0.0)), 4),
            "torque_nm": round(float(max(torque, 0.0)), 3), "tool_wear_min": round(float(m.wear), 2),
            "simulated": True,
            # ground truth for evaluation of the detectors (only meaningful inside the simulation)
            "sim_fault_level": round(float(any_fault), 3),
        }


def generate_frame(n_ticks: int, seed: int, faults: list[dict] | None = None, t0: float = 1_700_000_000.0):
    """Offline helper used for model training/evaluation. Returns a DataFrame with rated_* columns attached."""
    import pandas as pd

    sim = FactorySimulator(seed=seed, wear_speed=0.35)
    for f in faults or []:
        sim.inject(f["kind"], f["asset_id"], t0 + f["start"], f.get("ramp_s", 25), f.get("hold_s", 60), f.get("severity", 1.0), f.get("scenario_id"))
    rows = []
    for i in range(n_ticks):
        rows.extend(sim.step(t0 + i))
    df = pd.DataFrame(rows)
    rated = pd.DataFrame({a: rated_values(sim.machines[a].spec) for a in sim.machines}).T
    return df.join(rated, on="asset_id")
