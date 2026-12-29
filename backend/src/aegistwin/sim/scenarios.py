"""Predefined, SAFE simulation-lab scenarios. They only inject simulated telemetry/events inside AEGISTWIN's own isolated environment:
no network scans, exploitation or external traffic of any kind is performed."""
from __future__ import annotations

from collections.abc import Callable
from dataclasses import dataclass
from typing import Any

from .events import RawEvent
from .topology import ASSET_BY_ID, LINKS, MACHINES


def controller_of(asset_id: str) -> str | None:
    return next((s for s, t, r in LINKS if t == asset_id and r == "controls"), None)


@dataclass
class Ctx:
    factory: Any
    events: Any
    emit: Callable[[list[RawEvent]], None]
    scenario_id: str


Action = tuple[float, Callable[[Ctx, float], None]]   # (offset seconds, fn(ctx, abs_ts))


@dataclass(frozen=True)
class ScenarioDef:
    key: str
    name: str
    category: str            # operational | security | cross_domain | inconclusive
    summary: str
    needs_machine: bool
    duration_s: int
    expected_verdict: str    # what a correct system should conclude (used by tests & shown in the lab as "expected")
    build: Callable[[str | None], list[Action]]


def _fault(kind: str, asset: str, ramp: float, hold: float, sev: float) -> Action:
    return 0.0, lambda c, t: c.factory.inject(kind, asset, t, ramp, hold, sev, c.scenario_id)


def _at(off: float, fn: Callable[[Ctx, float], list[RawEvent] | RawEvent]) -> Action:
    def run(c: Ctx, t: float) -> None:
        r = fn(c, t)
        c.emit(r if isinstance(r, list) else [r])
    return off, run


def _bearing(asset: str | None) -> list[Action]:
    a = asset or "CNC-01"
    return [_fault("bearing_wear", a, 35, 70, 0.9),
            _at(6, lambda c, t: RawEvent(t, "HMI-01", "auth", "auth.login_failure", {"user": "op.martinez", "src_ip": "10.20.1.11", "method": "hmi", "sim_hour": 9.0, "sim_label": 0}, scenario_id=c.scenario_id))]


def _cooling(asset: str | None) -> list[Action]:
    return [_fault("overheating", asset or "OVEN-01", 30, 70, 1.0)]


def _leak(asset: str | None) -> list[Action]:
    return [_fault("pressure_leak", asset or "COMP-01", 30, 70, 0.9)]


def _plc(asset: str | None) -> list[Action]:
    m = asset or "CNC-01"
    plc = controller_of(m) or "PLC-01"
    return [
        _at(0, lambda c, t: c.events.auth.off_hours_new_ip(t, "HMI-01", "eng.chen", c.scenario_id)),
        _at(8, lambda c, t: c.events.config_change(t, plc, "plc_program_change", authorized=False, scenario_id=c.scenario_id)),
        _at(10, lambda c, t: c.events.network_burst(t, "probe", 8, "SW-CORE-01", c.scenario_id, spacing=1.0)),
        _at(14, lambda c, t: c.events.ot_write(t, plc, scenario_id=c.scenario_id)),
        (16.0, lambda c, t: c.factory.inject("overload", m, t, 20, 70, 0.85, c.scenario_id)),
    ]


def _brute(asset: str | None) -> list[Action]:
    return [
        _at(0, lambda c, t: c.events.auth.brute_force(t, "HMI-01", "admin.rossi", 14, True, hour=3.0, scenario_id=c.scenario_id)),
        _at(14, lambda c, t: c.events.auth.lateral_movement(t, "admin.rossi", c.scenario_id)),
    ]


def _cloud(asset: str | None) -> list[Action]:
    return [
        _at(0, lambda c, t: c.events.network_burst(t, "probe", 7, "GW-EDGE-01", c.scenario_id, spacing=0.8)),
        (6.0, lambda c, t: c.events.cloud_spike(t, "CLOUD-IOT-01", 70.0, 9.0, 35.0)),
    ]


def _noise(asset: str | None) -> list[Action]:
    a = asset or "CONV-02"
    return [
        _fault("bearing_wear", a, 40, 60, 0.28),
        _at(45, lambda c, t: RawEvent(t, "HMI-01", "auth", "auth.login_failure", {"user": "tech.okafor", "src_ip": "10.20.3.31", "method": "hmi", "sim_hour": 10.0, "sim_label": 0}, scenario_id=c.scenario_id)),
        _at(70, lambda c, t: c.events.network_burst(t, "probe", 1, "FW-OT-01", c.scenario_id)),
    ]


SCENARIOS: dict[str, ScenarioDef] = {s.key: s for s in [
    ScenarioDef("bearing_degradation", "Bearing degradation", "operational", "Vibration, temperature and energy drift upward on one machine (mechanical wear). No security events beyond routine noise.", True, 110, "operational_issue", _bearing),
    ScenarioDef("cooling_failure", "Cooling failure / overheating", "operational", "Process temperature climbs well above rated rise on one machine.", True, 100, "operational_issue", _cooling),
    ScenarioDef("pressure_leak", "Pressure loss", "operational", "Line pressure drops while energy draw rises on one machine.", True, 100, "operational_issue", _leak),
    ScenarioDef("unauthorized_plc_change", "Unauthorised PLC change + abnormal machine behaviour", "cross_domain",
                "Off-hours login from a new IP, an unapproved PLC program change, scan-like traffic at the OT core switch, then abnormal behaviour on the machine that PLC controls.", True, 130, "possible_security_incident", _plc),
    ScenarioDef("credential_bruteforce", "Credential brute force and lateral movement", "security", "Burst of failed logins then a success on the HMI, followed by rapid multi-host logins. No machine impact.", False, 60, "possible_security_incident", _brute),
    ScenarioDef("cloud_exfiltration", "Cloud egress spike", "security", "Scan-like gateway traffic followed by a sharp cloud egress increase. No machine impact.", False, 110, "possible_security_incident", _cloud),
    ScenarioDef("coincidental_noise", "Coincidental weak signals", "inconclusive", "A mild sensor drift plus unrelated low-severity events spread over time. The platform should NOT jump to conclusions.", True, 140, "inconclusive", _noise),
]}


def machine_ids() -> list[str]:
    return [m.id for m in MACHINES]


def validate_target(key: str, asset_id: str | None) -> str | None:
    s = SCENARIOS[key]
    if s.needs_machine:
        if asset_id is None:
            return "this scenario needs a target machine"
        if asset_id not in ASSET_BY_ID or not ASSET_BY_ID[asset_id].is_machine:
            return f"{asset_id} is not a machine"
    return None
