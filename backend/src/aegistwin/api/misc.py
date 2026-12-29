from __future__ import annotations

import json
import time
from typing import Any

from fastapi import APIRouter, Depends, HTTPException, Query, Request
from pydantic import BaseModel, EmailStr, Field
from sqlalchemy import and_, desc, or_, select
from sqlalchemy.ext.asyncio import AsyncSession

from ..core.ratelimit import limiter
from ..db.models import Asset, AuditLog, ContactMessage, Feedback, MaintenanceRecord, Notification, UsageEvent
from ..db.session import get_session
from ..ml import registry
from ..ml.common import DATA_REPORTS
from ..services.common import audit, dt, epoch
from ..services.engine import Engine
from .deps import Principal, client_ip, csrf_guard, current_user, optional_user, require
from .state import get_engine, get_hub

router = APIRouter(prefix="/api", tags=["misc"])


# ---- maintenance ----------------------------------------------------------------------------------------------------
class MaintIn(BaseModel):
    asset_id: str
    kind: str = Field("inspection", pattern="^(preventive|corrective|inspection)$")
    scheduled_for: float | None = None
    notes: str = Field("", max_length=2000)
    source: str = Field("manual", pattern="^(manual|model_recommendation|incident)$")


def maint_out(m: MaintenanceRecord) -> dict[str, Any]:
    return {"id": m.id, "asset_id": m.asset_id, "kind": m.kind, "status": m.status, "scheduled_for": m.scheduled_for, "completed_at": m.completed_at, "notes": m.notes, "source": m.source, "created_at": m.created_at}


@router.get("/maintenance")
async def list_maintenance(asset_id: str | None = None, status: str | None = None, _: Principal = Depends(require("read:ops")), session: AsyncSession = Depends(get_session)):
    q = select(MaintenanceRecord)
    if asset_id:
        q = q.where(MaintenanceRecord.asset_id == asset_id)
    if status:
        q = q.where(MaintenanceRecord.status == status)
    return {"records": [maint_out(m) for m in (await session.execute(q.order_by(desc(MaintenanceRecord.created_at)).limit(200))).scalars()]}


@router.post("/maintenance", status_code=201, dependencies=[Depends(csrf_guard)])
async def create_maintenance(body: MaintIn, request: Request, user: Principal = Depends(require("write:maintenance")), session: AsyncSession = Depends(get_session)):
    if not (await session.execute(select(Asset.id).where(Asset.id == body.asset_id))).scalar_one_or_none():
        raise HTTPException(404, "Unknown asset")
    m = MaintenanceRecord(asset_id=body.asset_id, kind=body.kind, scheduled_for=dt(body.scheduled_for or time.time() + 3600), notes=body.notes, source=body.source, created_by=user.id)
    session.add(m)
    await audit(session, "maintenance_created", user=user, resource_type="asset", resource_id=body.asset_id, ip=client_ip(request), detail={"kind": body.kind})
    await session.commit()
    return maint_out(m)


class MaintPatch(BaseModel):
    status: str = Field(pattern="^(scheduled|in_progress|completed|cancelled)$")
    notes: str | None = Field(None, max_length=2000)


@router.patch("/maintenance/{mid}", dependencies=[Depends(csrf_guard)])
async def patch_maintenance(mid: int, body: MaintPatch, request: Request, user: Principal = Depends(require("write:maintenance")), session: AsyncSession = Depends(get_session), eng: Engine = Depends(get_engine)):
    m = (await session.execute(select(MaintenanceRecord).where(MaintenanceRecord.id == mid))).scalar_one_or_none()
    if not m:
        raise HTTPException(404, "Record not found")
    m.status = body.status
    if body.notes is not None:
        m.notes = body.notes
    effect = None
    if body.status == "completed":
        m.completed_at = dt(time.time())
        if m.kind in ("preventive", "corrective") and m.asset_id in eng.factory.machines:
            eng.factory.perform_maintenance(m.asset_id, time.time())  # simulated: resets tool wear, clears injected faults
            effect = "simulated maintenance performed: tool wear reset"
    await audit(session, "maintenance_updated", user=user, resource_type="maintenance", resource_id=str(mid), ip=client_ip(request), detail={"status": body.status})
    await session.commit()
    return {**maint_out(m), "effect": effect}


# ---- notifications ----------------------------------------------------------------------------------------------------
def _visible(user: Principal):
    return or_(Notification.user_id == user.id, Notification.user_id.is_(None))


@router.get("/notifications")
async def notifications(limit: int = Query(30, le=100), user: Principal = Depends(current_user), session: AsyncSession = Depends(get_session)):
    rows = (await session.execute(select(Notification).where(and_(_visible(user), Notification.ts >= dt(time.time() - 86400))).order_by(desc(Notification.ts)).limit(limit))).scalars().all()
    # security-flavoured notifications are only shown to roles that may read security data
    sec_ok = "read:security" in user.permissions
    items = [{"id": n.id, "ts": epoch(n.ts), "level": n.level, "title": n.title, "body": n.body, "link": n.link, "read": user.id in (n.read_by or [])}
             for n in rows if sec_ok or not (n.link or "").startswith("/app/cybersecurity")]
    return {"notifications": items, "unread": sum(1 for i in items if not i["read"])}


@router.post("/notifications/read-all", dependencies=[Depends(csrf_guard)])
async def read_all(user: Principal = Depends(current_user), session: AsyncSession = Depends(get_session)):
    for n in (await session.execute(select(Notification).where(and_(_visible(user), Notification.ts >= dt(time.time() - 86400))))).scalars():
        if user.id not in (n.read_by or []):
            n.read_by = [*(n.read_by or []), user.id]
    await session.commit()
    return {"ok": True}


@router.post("/notifications/{nid}/read", dependencies=[Depends(csrf_guard)])
async def read_one(nid: int, user: Principal = Depends(current_user), session: AsyncSession = Depends(get_session)):
    n = (await session.execute(select(Notification).where(and_(Notification.id == nid, _visible(user))))).scalar_one_or_none()
    if n and user.id not in (n.read_by or []):
        n.read_by = [*(n.read_by or []), user.id]
        await session.commit()
    return {"ok": True}


# ---- audit ----------------------------------------------------------------------------------------------------------------
@router.get("/audit")
async def audit_log(action: str | None = None, email: str | None = None, result: str | None = None, limit: int = Query(100, le=500), offset: int = 0,
                    _: Principal = Depends(require("read:audit")), session: AsyncSession = Depends(get_session)):
    q = select(AuditLog)
    if action:
        q = q.where(AuditLog.action == action)
    if email:
        q = q.where(AuditLog.email.ilike(f"%{email}%"))
    if result:
        q = q.where(AuditLog.result == result)
    rows = (await session.execute(q.order_by(desc(AuditLog.ts)).limit(limit).offset(offset))).scalars().all()
    return {"entries": [{"id": a.id, "ts": epoch(a.ts), "email": a.email, "action": a.action, "resource_type": a.resource_type, "resource_id": a.resource_id, "result": a.result, "ip": a.ip, "detail": a.detail} for a in rows]}


# ---- feedback / contact / usage (public-safe) -------------------------------------------------------------------------------
class FeedbackIn(BaseModel):
    rating: int = Field(ge=1, le=5)
    message: str = Field("", max_length=2000)
    page: str | None = Field(None, max_length=200)


@router.post("/feedback", status_code=201)
async def feedback(body: FeedbackIn, request: Request, user: Principal | None = Depends(optional_user), session: AsyncSession = Depends(get_session)):
    limiter.check(f"fb:{client_ip(request)}", 20, 3600, "feedback submissions")
    session.add(Feedback(user_id=user.id if user else None, rating=body.rating, message=body.message.strip(), page=body.page))
    await session.commit()
    return {"ok": True}


class ContactIn(BaseModel):
    name: str = Field(min_length=1, max_length=120)
    email: EmailStr
    company: str | None = Field(None, max_length=120)
    message: str = Field(min_length=5, max_length=4000)
    website: str | None = Field(None, max_length=200, description="honeypot – real users leave this empty")


@router.post("/contact", status_code=201)
async def contact(body: ContactIn, request: Request, session: AsyncSession = Depends(get_session)):
    limiter.check(f"contact:{client_ip(request)}", 5, 3600, "contact messages")
    if body.website:  # bot trap: pretend success
        return {"ok": True}
    session.add(ContactMessage(name=body.name.strip(), email=body.email, company=body.company, message=body.message.strip()))
    await session.commit()
    return {"ok": True, "message": "Thanks – your message has been stored. There is no automated reply."}


ALLOWED_USAGE = {"page_view", "demo_launched", "tour_started", "tour_completed", "scenario_started", "report_viewed", "assistant_question"}


class UsageIn(BaseModel):
    anon_id: str = Field(min_length=8, max_length=36, pattern=r"^[A-Za-z0-9-]+$")
    event: str
    path: str | None = Field(None, max_length=200)


@router.post("/usage", status_code=202)
async def usage(body: UsageIn, request: Request, session: AsyncSession = Depends(get_session)):
    """Privacy-preserving analytics: random per-browser id (no cookie, no IP, no user agent stored)."""
    limiter.check(f"usage:{client_ip(request)}", 300, 3600, "usage events")
    if body.event not in ALLOWED_USAGE:
        raise HTTPException(422, "unknown event")
    session.add(UsageEvent(anon_id=body.anon_id, event=body.event, path=(body.path or "").split("?")[0]))
    await session.commit()
    return {"ok": True}


@router.get("/admin/inbox")
async def inbox(_: Principal = Depends(require("admin:users")), session: AsyncSession = Depends(get_session)):
    fb = (await session.execute(select(Feedback).order_by(desc(Feedback.ts)).limit(50))).scalars().all()
    ct = (await session.execute(select(ContactMessage).order_by(desc(ContactMessage.ts)).limit(50))).scalars().all()
    return {"feedback": [{"ts": epoch(f.ts), "rating": f.rating, "message": f.message, "page": f.page} for f in fb],
            "contact": [{"ts": epoch(c.ts), "name": c.name, "email": c.email, "company": c.company, "message": c.message} for c in ct]}


# ---- public transparency -----------------------------------------------------------------------------------------------------
DATASETS = [
    {"name": "AI4I 2020 Predictive Maintenance", "use": "failure-risk model + anomaly benchmark", "licence": "CC BY 4.0", "url": "https://archive.ics.uci.edu/dataset/601", "nature": "synthetic (published as such)"},
    {"name": "NASA C-MAPSS turbofan degradation (FD001)", "use": "remaining-useful-life model", "licence": "NASA PCoE public listing; licence not specified – research use with attribution, not redistributed",
     "url": "https://data.nasa.gov/dataset/cmapss-jet-engine-simulated-data", "nature": "simulation"},
    {"name": "KDD Cup 1999 (10 %)", "use": "network-event classifier; replayed as events on simulated assets", "licence": "CC BY 4.0", "url": "https://archive.ics.uci.edu/dataset/130", "nature": "simulated benchmark traffic (1998)"},
    {"name": "AEGISTWIN simulated factory telemetry / auth logs", "use": "anomaly + auth baselines, live demo", "licence": "generated by this project", "url": None, "nature": "SIMULATED – never customer data"},
]


@router.get("/public/transparency")
async def transparency():
    models = []
    for n in registry.list_models():
        act = next((v for v in registry.list_versions(n) if v["active"]), None)
        if act:
            ev = json.loads((registry._dir(n) / act["version"] / "evaluation.json").read_text())
            models.append({"name": n, "version": act["version"], "kind": act["kind"], "family": act.get("family"), "task": act.get("task"), "dataset": act.get("dataset"), "headline": act.get("headline"),
                           "limitations": ev.get("limitations"), "note": act.get("note")})
    return {"models": models, "datasets": DATASETS, "disclosure": "All telemetry, security events and users in the live demo are SIMULATED or replayed from public datasets. No customer data is processed."}


@router.get("/public/data-quality/{name}")
async def data_quality(name: str):
    if name not in ("ai4i2020", "cmapss_fd001", "kddcup99"):
        raise HTTPException(404, "Unknown dataset")
    return {"name": name, "markdown": (DATA_REPORTS / f"{name}_quality.md").read_text()}


@router.get("/public/status")
async def public_status(eng: Engine = Depends(get_engine)):
    return {"engine_running": eng.leader and eng.tick_no > 0 and eng.last_error is None, "models_loaded": len(eng.models.models), "simulated": True}


@router.post("/auth/ws-token", dependencies=[Depends(csrf_guard)], tags=["auth"])
async def ws_token(request: Request, user: Principal = Depends(current_user)):
    from ..core.config import get_settings
    return {"token": get_hub(request).issue_token({"id": user.id, "role": user.role, "email": user.email}, get_settings().ws_token_ttl_s)}
