from __future__ import annotations

from typing import Any

from fastapi import APIRouter, Depends, HTTPException, Query, Request
from fastapi.responses import PlainTextResponse
from pydantic import BaseModel, Field
from sqlalchemy import desc, or_, select
from sqlalchemy.ext.asyncio import AsyncSession

from ..core.permissions import can
from ..db.models import Incident, IncidentAction, SecurityEvent
from ..db.session import get_session
from ..services.common import audit, epoch, notify
from ..services.engine import Engine
from .deps import Principal, client_ip, csrf_guard, require
from .state import get_engine

router = APIRouter(prefix="/api/incidents", tags=["incidents"])
STATUSES = ("open", "investigating", "contained", "resolved", "false_positive")


def inc_summary(i: Incident) -> dict[str, Any]:
    return {"id": i.id, "title": i.title, "status": i.status, "severity": i.severity, "verdict": i.verdict, "risk_score": i.risk_score, "primary_asset_id": i.primary_asset_id,
            "summary": i.summary, "scenario_id": i.scenario_id, "created_at": i.created_at, "updated_at": i.updated_at, "simulated": i.simulated, "n_evidence": len((i.report or {}).get("evidence", []))}


@router.get("")
async def list_incidents(status: str | None = None, severity: str | None = None, verdict: str | None = None, asset_id: str | None = None, q: str | None = None,
                         limit: int = Query(50, le=200), offset: int = Query(0, ge=0), user: Principal = Depends(require("read:incident_summary")), session: AsyncSession = Depends(get_session)):
    qs = select(Incident)
    if status:
        qs = qs.where(Incident.status == status)
    if severity:
        qs = qs.where(Incident.severity == severity)
    if verdict:
        qs = qs.where(Incident.verdict == verdict)
    if asset_id:
        qs = qs.where(Incident.primary_asset_id == asset_id)
    if q:
        qs = qs.where(or_(Incident.title.ilike(f"%{q}%"), Incident.id.ilike(f"%{q}%"), Incident.summary.ilike(f"%{q}%")))
    rows = (await session.execute(qs.order_by(desc(Incident.created_at)).limit(limit).offset(offset))).scalars().all()
    return {"incidents": [inc_summary(i) for i in rows], "detail_access": can(user.role, "read:incidents")}


@router.get("/{incident_id}")
async def get_incident(incident_id: str, user: Principal = Depends(require("read:incidents")), session: AsyncSession = Depends(get_session)):
    i = (await session.execute(select(Incident).where(Incident.id == incident_id))).scalar_one_or_none()
    if not i:
        raise HTTPException(404, "Incident not found")
    acts = (await session.execute(select(IncidentAction).where(IncidentAction.incident_id == incident_id).order_by(IncidentAction.ts))).scalars().all()
    evs = (await session.execute(select(SecurityEvent).where(SecurityEvent.incident_id == incident_id).order_by(SecurityEvent.ts))).scalars().all()
    out = inc_summary(i)
    report = dict(i.report or {})
    if not can(user.role, "read:security"):  # engineers see operational evidence + security evidence *labels*, not raw event attributes
        report["evidence"] = [{**e, "details": {k: v for k, v in e["details"].items() if k in ("pattern_hint", "contributing_features", "duration_s")}} if e["domain"] == "security" else e for e in report.get("evidence", [])]
    return {**out, "report": report, "actions": [{"id": a.id, "ts": a.ts, "user": a.user_name, "action": a.action, "detail": a.detail, "simulated": a.simulated} for a in acts],
            "events": [{"id": e.id, "ts": epoch(e.ts), "asset_id": e.asset_id, "severity": e.severity, "title": e.title, "detector": e.detector} for e in evs] if can(user.role, "read:security") else []}


class StatusIn(BaseModel):
    status: str
    note: str = Field("", max_length=1000)


@router.post("/{incident_id}/status", dependencies=[Depends(csrf_guard)])
async def set_status(incident_id: str, body: StatusIn, request: Request, user: Principal = Depends(require("write:incidents")), session: AsyncSession = Depends(get_session)):
    if body.status not in STATUSES:
        raise HTTPException(422, f"status must be one of {STATUSES}")
    i = (await session.execute(select(Incident).where(Incident.id == incident_id))).scalar_one_or_none()
    if not i:
        raise HTTPException(404, "Incident not found")
    old, i.status = i.status, body.status
    session.add(IncidentAction(incident_id=incident_id, user_id=user.id, user_name=user.name, action="status_change", detail=f"{old} → {body.status}. {body.note}".strip()))
    await audit(session, "incident_status", user=user, resource_type="incident", resource_id=incident_id, ip=client_ip(request), detail={"from": old, "to": body.status})
    await session.commit()
    return {"ok": True, "status": i.status}


class CommentIn(BaseModel):
    text: str = Field(min_length=1, max_length=2000)


@router.post("/{incident_id}/comment", dependencies=[Depends(csrf_guard)])
async def comment(incident_id: str, body: CommentIn, request: Request, user: Principal = Depends(require("write:incidents")), session: AsyncSession = Depends(get_session)):
    if not (await session.execute(select(Incident.id).where(Incident.id == incident_id))).scalar_one_or_none():
        raise HTTPException(404, "Incident not found")
    session.add(IncidentAction(incident_id=incident_id, user_id=user.id, user_name=user.name, action="comment", detail=body.text))
    await audit(session, "incident_comment", user=user, resource_type="incident", resource_id=incident_id, ip=client_ip(request))
    await session.commit()
    return {"ok": True}


CONTAINMENT = {"isolate_segment": "Isolate OT network segment", "disable_account": "Disable the affected account", "block_source_ip": "Block the source IP at the firewall",
               "switch_machine_safe_mode": "Switch the affected machine to a safe state"}


class ContainmentIn(BaseModel):
    action: str
    authorization_ack: bool = Field(False, description="The user confirms they understand this is SIMULATED and that real containment requires site authorisation")


@router.post("/{incident_id}/containment", dependencies=[Depends(csrf_guard)])
async def containment(incident_id: str, body: ContainmentIn, request: Request, user: Principal = Depends(require("write:incidents")), session: AsyncSession = Depends(get_session),
                      eng: Engine = Depends(get_engine)):
    """SIMULATED containment only. Nothing outside this application is touched; the action is recorded and (if the incident came from a simulation) stops the scenario."""
    if body.action not in CONTAINMENT:
        raise HTTPException(422, f"action must be one of {list(CONTAINMENT)}")
    if not body.authorization_ack:
        raise HTTPException(400, "Acknowledge that this is a simulated action (authorization_ack=true)")
    i = (await session.execute(select(Incident).where(Incident.id == incident_id))).scalar_one_or_none()
    if not i:
        raise HTTPException(404, "Incident not found")
    effect = "recorded only"
    if i.scenario_id and eng.stop_scenario(i.scenario_id):
        effect = f"simulation {i.scenario_id} stopped (injected faults/events cleared)"
    if i.status in ("open", "investigating"):
        i.status = "contained"
    session.add(IncidentAction(incident_id=incident_id, user_id=user.id, user_name=user.name, action="simulated_containment", detail=f"{CONTAINMENT[body.action]} – SIMULATED; {effect}", simulated=True))
    await audit(session, "simulated_containment", user=user, resource_type="incident", resource_id=incident_id, ip=client_ip(request), detail={"action": body.action, "simulated": True})
    await notify(session, f"Simulated containment on {incident_id}", CONTAINMENT[body.action], "info", f"/app/incidents/{incident_id}")
    await session.commit()
    return {"ok": True, "simulated": True, "effect": effect, "status": i.status}


def render_markdown(i: Incident) -> str:
    r = i.report or {}
    L = [f"# {i.id} – {i.title}", "", f"**Status:** {i.status} · **Severity:** {i.severity} · **Risk score:** {i.risk_score:.0f}/100 · **Verdict:** {i.verdict.replace('_', ' ')}  ",
         f"**Primary asset:** {i.primary_asset_id} · **Created:** {i.created_at:%Y-%m-%d %H:%M:%S %Z}  ", f"**Environment:** {r.get('environment', 'simulated')}", "", "## Summary", "", i.summary, "",
         "## Scores", "", f"- Operational evidence: {r.get('scores', {}).get('operational')}", f"- Security evidence: {r.get('scores', {}).get('security')}", f"- Cross-domain link strength: {r.get('scores', {}).get('link_strength')}",
         f"- Verdict rule: {r.get('verdict_rule')}", f"- Formula: `{r.get('score_breakdown', {}).get('formula')}`", "", "## Timeline", ""]
    L += [f"- T+{t['t_plus_s']:>6}s  [{t['kind']}] {t['asset']}: {t['label']} (severity {t['severity']})" for t in r.get("timeline", [])]
    L += ["", "## Hypotheses (not facts)", ""]
    for h in r.get("hypotheses", []):
        L += [f"### {h['statement']} – plausibility: {h['plausibility']}", "", "Supporting: " + "; ".join(h["supporting_evidence"]), "", "Against / limits: " + "; ".join(h["evidence_against"]), ""]
    L += ["## Recommended safe investigation steps", ""] + [f"1. {a}" for a in r.get("recommended_actions", [])]
    L += ["", "## Caveats", ""] + [f"- {c}" for c in r.get("caveats", [])]
    return "\n".join(L) + "\n"


@router.get("/{incident_id}/report.md", response_class=PlainTextResponse)
async def report_md(incident_id: str, user: Principal = Depends(require("read:incidents")), session: AsyncSession = Depends(get_session)):
    i = (await session.execute(select(Incident).where(Incident.id == incident_id))).scalar_one_or_none()
    if not i:
        raise HTTPException(404, "Incident not found")
    return PlainTextResponse(render_markdown(i), headers={"Content-Disposition": f'attachment; filename="{incident_id}.md"'})
