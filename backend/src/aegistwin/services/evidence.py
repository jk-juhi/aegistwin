"""Builds correlation evidence nodes from persisted predictions and security events, and the telemetry context for reports."""
from __future__ import annotations

import math
from collections import defaultdict
from collections.abc import Iterable
from typing import Any

from sqlalchemy import and_, func, select
from sqlalchemy.ext.asyncio import AsyncSession

from ..core.config import get_settings
from ..correlation.engine import EvidenceNode
from ..db.models import ModelPrediction, SecurityEvent, SensorReading
from ..detection.pipeline import SEV_VALUE
from .common import dt, epoch

EPISODE_GAP_S = 30.0
# Anomaly severity from deviation magnitude (scripts/calibrate_anomaly_severity.py, data/reports/anomaly_severity_calibration.md): the OCSVM score saturates at 1.0 for
# any persistent fault so it cannot say "how bad". D = largest |robust z| over the features (median over the episode's strong readings): healthy false-alarm episodes
# sit at D 8-10, mild injected faults 8-10, moderate 15, severe 27-29.
SEV_D_FLOOR, SEV_D_FULL, SEV_MIN = 8.0, 30.0, 0.30
DUP_GAP_S = 60.0          # same asset + source + event type within this gap = one burst, not independent evidence
DUP_BOOST = 0.2           # repeated events raise the burst's severity logarithmically: sev × (1 + 0.2·log2(n)), capped at 1


def anomaly_severity(strong_rows: list[Any]) -> float:
    """0.30 (barely beyond the healthy tail) .. 1.0 (severe, D >= 30) from the episode's deviation magnitude; 0.5 when no attribution was stored."""
    zs = []
    for x in strong_rows:
        cf = (x.details or {}).get("contributing_features") or []
        if cf:
            zs.append(max(abs(float(c.get("robust_z", 0.0))) for c in cf))
    if not zs:
        return 0.5
    d = sorted(zs)[len(zs) // 2]
    return SEV_MIN + (1.0 - SEV_MIN) * min(1.0, max(0.0, (d - SEV_D_FLOOR) / (SEV_D_FULL - SEV_D_FLOOR)))


def collapse_events(evs: Iterable[Any]) -> list[EvidenceNode]:
    """Turn security events into evidence nodes, merging near-duplicates (same asset/source/type, <= DUP_GAP_S apart) into one burst node.

    Why: nine identical low-severity probe events are one observation repeated, not nine independent pieces of evidence. Feeding them to the
    noisy-OR as independent made a trivial burst look like certainty (security score 0.99). The burst keeps its first event's id (so
    incident links stay stable), lists every member id under details["event_ids"] and gets only a logarithmic severity boost for repetition."""
    groups: dict[tuple[str, str, str], list[list[Any]]] = defaultdict(list)
    for e in sorted(evs, key=lambda x: epoch(x.ts)):
        key = (e.asset_id, e.source, e.event_type)
        bursts = groups[key]
        if bursts and epoch(e.ts) - epoch(bursts[-1][-1].ts) <= DUP_GAP_S:
            bursts[-1].append(e)
        else:
            bursts.append([e])
    nodes: list[EvidenceNode] = []
    for bursts in groups.values():
        for b in bursts:
            head = max(b, key=lambda x: (SEV_VALUE.get(x.severity, 0.25), float(x.confidence)))
            n = len(b)
            sev = min(1.0, SEV_VALUE.get(head.severity, 0.25) * (1.0 + DUP_BOOST * math.log2(n)))
            first = b[0]
            sub = first.source if first.source in ("auth", "config", "ot", "network", "cloud") else "network"
            label = head.title if n == 1 else f"{head.title} (×{n})"
            nodes.append(EvidenceNode(first.id, sub, first.asset_id, epoch(first.ts), sev, max(float(x.confidence) for x in b), label,
                                      {"severity": head.severity, "detector": head.detector, "mitre": head.mitre, "classification": head.classification,
                                       "scenario_id": next((x.scenario_id for x in b if x.scenario_id), None), "event_count": n,
                                       "event_ids": [x.id for x in b], "first_ts": epoch(first.ts), "last_ts": epoch(b[-1].ts)}))
    return nodes


async def load_evidence(session: AsyncSession, now: float, window_s: float = 300.0) -> tuple[list[EvidenceNode], dict[str, int]]:
    since = dt(now - window_s)
    cfg = get_settings()
    nodes: list[EvidenceNode] = []

    # ---- sensor anomaly episodes ------------------------------------------------------------------------------
    rows = (await session.execute(select(ModelPrediction).where(and_(ModelPrediction.ts >= since, ModelPrediction.task == "anomaly", ModelPrediction.label == "anomaly"))
                                  .order_by(ModelPrediction.asset_id, ModelPrediction.ts))).scalars().all()
    by_asset: dict[str, list[ModelPrediction]] = defaultdict(list)
    for r in rows:
        by_asset[r.asset_id].append(r)
    for asset, rs in by_asset.items():
        ep: list[ModelPrediction] = []
        for r in rs + [None]:  # type: ignore[list-item]
            if r is not None and (not ep or epoch(r.ts) - epoch(ep[-1].ts) <= EPISODE_GAP_S):
                ep.append(r)
                continue
            # only episodes that meet the runtime alarm persistence rule are evidence (stray single over-threshold ticks are noise, not incidents)
            strong = [x for x in ep if x.score >= cfg.alarm_score_cut]
            if ep and len(strong) >= cfg.alarm_hits_k:
                dur = epoch(ep[-1].ts) - epoch(ep[0].ts)
                peak = max(ep, key=lambda x: x.score)
                d = peak.details or {}
                nodes.append(EvidenceNode(f"anom:{asset}:{int(epoch(ep[0].ts))}", "sensor_anomaly", asset, epoch(ep[0].ts), anomaly_severity(strong),
                                          min(0.95, 0.55 + 0.4 * min(1.0, dur / 30.0)), f"{asset} sensor anomaly (deviation severity {anomaly_severity(strong):.2f}, score {peak.score:.2f})",
                                          {"pattern_hint": d.get("pattern_hint"), "contributing_features": d.get("contributing_features", []), "duration_s": round(dur, 1),
                                           "model": peak.model_name, "model_version": peak.model_version, "sim_scenario_id": d.get("sim_scenario_id")}))
            ep = [r] if r is not None else []

    # ---- elevated failure-risk predictions -----------------------------------------------------------------------
    risk = (await session.execute(select(ModelPrediction.asset_id, func.min(ModelPrediction.ts), func.max(ModelPrediction.score))
                                  .where(and_(ModelPrediction.ts >= since, ModelPrediction.task == "failure_risk", ModelPrediction.label == "high"))
                                  .group_by(ModelPrediction.asset_id))).all()
    for asset, first_ts, peak in risk:
        nodes.append(EvidenceNode(f"risk:{asset}:{int(epoch(first_ts))}", "failure_risk", asset, epoch(first_ts), 0.5 + 0.4 * float(peak), 0.6,
                                  f"{asset} failure risk high ({float(peak):.0%})", {"peak_risk": float(peak)}))

    # ---- security events (skip info; skip base events that have a derived rule alert to avoid double counting) --------
    evs = (await session.execute(select(SecurityEvent).where(and_(SecurityEvent.ts >= since, SecurityEvent.severity != "info")).order_by(SecurityEvent.ts))).scalars().all()
    triggers = {e.attrs.get("trigger_event_id") for e in evs if e.event_type.startswith("alert.")}
    nodes.extend(collapse_events(e for e in evs if e.id not in triggers))

    # ---- historical behaviour: earlier alarm episodes per asset (30 min before the window) -----------------------------
    hist = (await session.execute(select(ModelPrediction.asset_id, ModelPrediction.ts).where(and_(ModelPrediction.ts >= dt(now - 1800 - window_s), ModelPrediction.ts < since,
                                                                                                 ModelPrediction.task == "anomaly", ModelPrediction.label == "anomaly"))
                                  .order_by(ModelPrediction.asset_id, ModelPrediction.ts))).all()
    prior: dict[str, int] = defaultdict(int)
    last: dict[str, float] = {}
    for a, ts in hist:
        t = epoch(ts)
        if a not in last or t - last[a] > EPISODE_GAP_S:
            prior[a] += 1
        last[a] = t
    return nodes, dict(prior)


SENSORS = ["temperature_c", "vibration_mms", "pressure_bar", "rpm", "energy_kw", "torque_nm", "humidity_pct"]


async def telemetry_context(session: AsyncSession, asset_id: str, t_start: float, now: float) -> dict[str, Any]:
    """Mean sensor values in the 120 s BEFORE the first evidence vs. since then (historical telemetry retrieval for the report)."""
    if not asset_id or asset_id.split("-")[0] in ("PLC", "SW", "FW", "GW", "HMI", "HIST", "CLOUD"):
        return {}
    cols = [func.avg(getattr(SensorReading, s)).label(s) for s in SENSORS]
    q = lambda a, b: select(*cols, func.count().label("n")).where(and_(SensorReading.asset_id == asset_id, SensorReading.ts >= dt(a), SensorReading.ts < dt(b), SensorReading.status == "running"))  # noqa: E731
    before = (await session.execute(q(t_start - 120, t_start))).one()
    during = (await session.execute(q(t_start, now + 1))).one()
    out: dict[str, Any] = {"asset_id": asset_id, "baseline_window_s": 120, "baseline_samples": int(before.n), "evidence_window_samples": int(during.n), "sensors": {}}
    for s in SENSORS:
        b, d = getattr(before, s), getattr(during, s)
        if b is not None and d is not None and b != 0:
            out["sensors"][s] = {"before_mean": round(float(b), 3), "during_mean": round(float(d), 3), "change_pct": round(100 * (float(d) - float(b)) / abs(float(b)), 1)}
    return out
