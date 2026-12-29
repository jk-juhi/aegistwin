"""Correlation run -> incidents: upserts Incident + CorrelationResult rows and links events."""
from __future__ import annotations

import time
from typing import Any

from sqlalchemy import and_, func, select, update
from sqlalchemy.ext.asyncio import AsyncSession

from ..correlation.engine import (
    AssetGraph,
    ClusterResult,
    build_narrative,
    correlate,
    graph_payload,
    incident_title,
    incident_worthy,
)
from ..db.models import CorrelationResult, Incident, SecurityEvent
from .common import dt, notify
from .evidence import load_evidence, telemetry_context

OPEN = ("open", "investigating", "contained")
_VERDICT_RANK = {"inconclusive": 0, "operational_issue": 1, "possible_security_incident": 2}
_graph = AssetGraph()


def _clip(text: str, n: int) -> str:
    """Shorten at a word boundary, with an ellipsis, instead of cutting mid-word."""
    if len(text) <= n:
        return text
    return text[: n - 1].rsplit(" ", 1)[0].rstrip(",;:.") + "…"


async def next_incident_id(session: AsyncSession) -> str:
    n = (await session.execute(select(func.count()).select_from(Incident))).scalar_one()
    return f"INC-{n + 1:06d}"


def build_report(res: ClusterResult, narrative: dict[str, Any], scenario_id: str | None) -> dict[str, Any]:
    return {
        "schema": "aegistwin.incident_report/1", "environment": "simulated (all assets and events are simulated or replayed from public datasets)", "verdict": res.verdict, "verdict_rule": res.verdict_rule,
        "verdict_strength": round(res.verdict_strength, 3), "verdict_strength_note": "heuristic evidence strength, not a calibrated probability",
        "risk_score": round(res.combined_risk, 1), "severity": res.severity, "primary_asset": res.primary_asset,
        "affected_assets": sorted({n.asset_id for n in res.nodes}),
        "scores": {"operational": round(res.operational_score, 3), "security": round(res.security_score, 3), "link_strength": round(res.link_strength, 3)},
        "score_breakdown": res.breakdown,
        "evidence": [{"id": n.id, "kind": n.subkind, "domain": n.domain, "asset_id": n.asset_id, "ts": n.ts, "label": n.label, "severity": round(n.severity, 3), "confidence": round(n.confidence, 3),
                      "details": n.details} for n in res.nodes],
        "node_ids": [n.id for n in res.nodes], "graph": graph_payload(res), **narrative,
    }


async def run_correlation(session: AsyncSession, now: float | None = None, window_s: float = 300.0) -> list[Incident]:
    now = now or time.time()
    nodes, prior = await load_evidence(session, now, window_s)
    if not nodes:
        return []
    results = correlate(nodes, _graph, prior)
    touched: list[Incident] = []
    for res in results:
        scenario_ids = [n.details.get("scenario_id") or n.details.get("sim_scenario_id") for n in res.nodes]
        scenario_id = next((s for s in scenario_ids if s), None)
        if not incident_worthy(res, bool(scenario_id)):
            continue  # a lone weak signal in one domain is an alert, not an incident
        ctx = await telemetry_context(session, res.primary_asset, res.nodes[0].ts, now)
        narrative = build_narrative(res, ctx)
        report = build_report(res, narrative, scenario_id)
        node_ids = set(report["node_ids"])
        # match an open incident that shares evidence or the same primary asset in the last 10 minutes
        cand = (await session.execute(select(Incident).where(and_(Incident.status.in_(OPEN), Incident.created_at >= dt(now - 600))).order_by(Incident.created_at.desc()))).scalars().all()
        inc = next((i for i in cand if node_ids & set((i.report or {}).get("node_ids", [])) or (i.primary_asset_id == res.primary_asset and i.scenario_id == scenario_id)), None)
        is_new = inc is None
        if is_new:
            inc = Incident(id=await next_incident_id(session), title=incident_title(res), status="open", severity=res.severity, verdict=res.verdict, risk_score=round(res.combined_risk, 1),
                           primary_asset_id=res.primary_asset, summary=narrative["summary"], report=report, scenario_id=scenario_id)
            session.add(inc)
            await session.flush()
        elif _VERDICT_RANK.get(res.verdict, 0) < _VERDICT_RANK.get(inc.verdict, 0):
            # Verdicts do not downgrade while an incident is open. The correlation window slides, so after a few minutes older evidence simply
            # ages out of it (a PLC change seen at minute 1 has left the window at minute 6); that says nothing about whether the suspected intrusion
            # or fault has ended. The incident keeps the assessment (and evidence) that earned its verdict and carries the newer, weaker reading next
            # to it. An analyst closes the incident, not the clock. Strength order: inconclusive < operational issue < possible security incident.
            inc.report = {**(inc.report or {}), "latest_assessment": {
                "ts": now, "verdict": res.verdict, "risk_score": round(res.combined_risk, 1), "severity": res.severity, "scores": report["scores"], "summary": narrative["summary"],
                "note": "Later correlation windows no longer support this verdict (older evidence has aged out of the window); the incident keeps its earlier assessment until an analyst resolves it."}}
            inc.scenario_id = inc.scenario_id or scenario_id
        else:
            inc.title, inc.severity, inc.verdict = incident_title(res), res.severity, res.verdict
            inc.risk_score, inc.summary, inc.report, inc.primary_asset_id = round(res.combined_risk, 1), narrative["summary"], report, res.primary_asset
            inc.scenario_id = inc.scenario_id or scenario_id
        session.add(CorrelationResult(window_start=dt(res.nodes[0].ts), window_end=dt(res.nodes[-1].ts), primary_asset_id=res.primary_asset, verdict=res.verdict,
                                      operational_score=res.operational_score, security_score=res.security_score, combined_risk=res.combined_risk, graph=report["graph"],
                                      explanation={"breakdown": res.breakdown, "rule": res.verdict_rule, "summary": narrative["summary"]}, incident_id=inc.id))
        sec_ids = [eid for n in res.nodes if n.domain == "security" for eid in (n.details.get("event_ids") or [n.id])]
        if sec_ids:
            await session.execute(update(SecurityEvent).where(SecurityEvent.id.in_(sec_ids)).values(incident_id=inc.id))
        if is_new:
            await notify(session, f"New incident {inc.id}: {inc.title}", _clip(inc.summary, 300), "critical" if inc.severity in ("critical", "high") else "warning", f"/app/incidents/{inc.id}")
        touched.append(inc)
    return touched
