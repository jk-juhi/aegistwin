from __future__ import annotations

import time
from collections import Counter, defaultdict
from typing import Any

from fastapi import APIRouter, Depends, HTTPException, Query, Request
from sqlalchemy import and_, desc, func, or_, select
from sqlalchemy.ext.asyncio import AsyncSession

from ..db.models import SecurityEvent
from ..db.session import get_session
from ..detection.rules import MITRE, RULE_CATALOG, technique_dict
from ..services.common import audit, dt, epoch
from ..services.engine import Engine
from .deps import Principal, client_ip, csrf_guard, require
from .state import get_engine

router = APIRouter(prefix="/api/security", tags=["security"])
SEVS = ["info", "low", "medium", "high", "critical"]


def ev_out(e: SecurityEvent, detail: bool = False) -> dict[str, Any]:
    d = {"id": e.id, "ts": epoch(e.ts), "asset_id": e.asset_id, "source": e.source, "event_type": e.event_type, "severity": e.severity, "title": e.title, "confidence": round(e.confidence, 3),
         "classification": e.classification, "detector": e.detector, "mitre": e.mitre, "origin": e.origin, "scenario_id": e.scenario_id, "incident_id": e.incident_id, "acknowledged": e.acknowledged}
    if detail:
        d["attrs"] = e.attrs
    return d


@router.get("/events")
async def events(severity: str | None = Query(None, description="minimum severity"), source: str | None = None, asset_id: str | None = None, q: str | None = None,
                 minutes: int = Query(60, ge=1, le=1440), alerts_only: bool = False, limit: int = Query(100, ge=1, le=500), offset: int = Query(0, ge=0),
                 _: Principal = Depends(require("read:security")), session: AsyncSession = Depends(get_session)):
    conds = [SecurityEvent.ts >= dt(time.time() - minutes * 60)]
    if severity:
        conds.append(SecurityEvent.severity.in_(SEVS[SEVS.index(severity):] if severity in SEVS else SEVS))
    if source:
        conds.append(SecurityEvent.source == source)
    if asset_id:
        conds.append(SecurityEvent.asset_id == asset_id)
    if alerts_only:
        conds.append(SecurityEvent.event_type.like("alert.%"))
    if q:
        like = f"%{q}%"
        conds.append(or_(SecurityEvent.title.ilike(like), SecurityEvent.asset_id.ilike(like), SecurityEvent.detector.ilike(like), SecurityEvent.classification.ilike(like)))
    total = (await session.execute(select(func.count()).select_from(SecurityEvent).where(and_(*conds)))).scalar_one()
    rows = (await session.execute(select(SecurityEvent).where(and_(*conds)).order_by(desc(SecurityEvent.ts)).limit(limit).offset(offset))).scalars().all()
    return {"total": total, "events": [ev_out(e) for e in rows]}


@router.get("/events/{event_id}")
async def event_detail(event_id: str, _: Principal = Depends(require("read:security")), session: AsyncSession = Depends(get_session)):
    e = (await session.execute(select(SecurityEvent).where(SecurityEvent.id == event_id))).scalar_one_or_none()
    if not e:
        raise HTTPException(404, "Event not found")
    return ev_out(e, detail=True)


@router.post("/events/{event_id}/acknowledge", dependencies=[Depends(csrf_guard)])
async def ack(event_id: str, request: Request, user: Principal = Depends(require("write:incidents")), session: AsyncSession = Depends(get_session)):
    e = (await session.execute(select(SecurityEvent).where(SecurityEvent.id == event_id))).scalar_one_or_none()
    if not e:
        raise HTTPException(404, "Event not found")
    e.acknowledged = True
    await audit(session, "event_acknowledged", user=user, resource_type="security_event", resource_id=event_id, ip=client_ip(request))
    await session.commit()
    return {"ok": True}


@router.get("/summary")
async def summary(minutes: int = Query(60, ge=5, le=1440), _: Principal = Depends(require("read:security")), session: AsyncSession = Depends(get_session), eng: Engine = Depends(get_engine)):
    since = dt(time.time() - minutes * 60)
    rows = (await session.execute(select(SecurityEvent).where(SecurityEvent.ts >= since))).scalars().all()
    by_sev, by_src, techs = Counter(), Counter(), Counter()
    auth = defaultdict(lambda: {"success": 0, "failure": 0, "flagged": 0})
    bucket_s = max(30, int(minutes * 60 / 60))
    timeline: dict[int, Counter] = defaultdict(Counter)
    now = time.time()
    for e in rows:
        by_sev[e.severity] += 1
        by_src[e.source] += 1
        for t in e.mitre or []:
            techs[t["id"]] += 1
        timeline[int(epoch(e.ts) // bucket_s * bucket_s)][e.severity] += 1
        if e.source == "auth" and not e.event_type.startswith("alert."):
            b = auth[int(epoch(e.ts) // bucket_s * bucket_s)]
            b["success" if e.event_type.endswith("success") else "failure"] += 1
            b["flagged"] += int(e.severity in ("medium", "high", "critical"))
    asset_risk = sorted(({"asset_id": a, "level": round(v * max(0, 1 - (now - ts) / 180.0), 3)} for a, (v, ts) in eng.asset_security.items() if now - ts < 180), key=lambda x: -x["level"])
    return {"window_minutes": minutes, "bucket_s": bucket_s, "total": len(rows), "by_severity": {s: by_sev.get(s, 0) for s in SEVS}, "by_source": dict(by_src),
            "top_techniques": [{**technique_dict(t), "count": c} for t, c in techs.most_common(8) if t in MITRE],
            "timeline": [{"t": t, **{s: c.get(s, 0) for s in SEVS}} for t, c in sorted(timeline.items())],
            "auth_timeline": [{"t": t, **v} for t, v in sorted(auth.items())], "asset_risk": asset_risk, "simulated": True,
            "open_alerts": sum(1 for e in rows if e.event_type.startswith("alert.") and not e.acknowledged and e.severity in ("high", "critical"))}


@router.get("/rules")
async def rules(_: Principal = Depends(require("read:security"))):
    return {"rules": [{"id": k, **{x: v for x, v in c.items() if x != "techniques"}, "techniques": [technique_dict(t) for t in c["techniques"]]} for k, c in RULE_CATALOG.items()]}


@router.get("/mitre")
async def mitre(_: Principal = Depends(require("read:security")), session: AsyncSession = Depends(get_session)):
    rows = (await session.execute(select(SecurityEvent.mitre).where(and_(SecurityEvent.ts >= dt(time.time() - 86400)), SecurityEvent.severity != "info"))).scalars().all()
    cnt = Counter(t["id"] for m in rows for t in (m or []))
    covered = {t for c in RULE_CATALOG.values() for t in c["techniques"]}
    return {"techniques": [{**technique_dict(t), "observed_24h": cnt.get(t, 0), "rule_coverage": t in covered} for t in MITRE]}
