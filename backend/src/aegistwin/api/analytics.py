"""Analytics: REAL measurements only (latencies, throughput, uptime since process start, DB health, product usage). No invented figures."""
from __future__ import annotations

import time
from datetime import UTC, datetime

from fastapi import APIRouter, Depends
from sqlalchemy import and_, func, select, text
from sqlalchemy.ext.asyncio import AsyncSession

from ..core import metrics as M
from ..db.models import (
    AuditLog,
    AuthSession,
    Incident,
    SecurityEvent,
    SensorReading,
    SimulationRun,
    UsageEvent,
    User,
)
from ..db.session import get_session
from ..ml import registry
from ..services.common import dt
from ..services.engine import Engine
from ..services.inference import ModelService
from .deps import Principal, require
from .state import get_engine, get_models

router = APIRouter(prefix="/api/analytics", tags=["analytics"])
ROUTE_STATS: dict[str, M.Rolling] = {}


def record_route(route: str, ms: float) -> None:
    M.API_LATENCY_MS.add(ms)
    r = ROUTE_STATS.get(route)
    if r is None and len(ROUTE_STATS) < 80:
        r = ROUTE_STATS[route] = M.Rolling(2000)
    if r is not None:
        r.add(ms)


@router.get("/overview")
async def overview(user: Principal = Depends(require("read:ops")), session: AsyncSession = Depends(get_session), eng: Engine = Depends(get_engine), models: ModelService = Depends(get_models)):
    t0 = time.perf_counter()
    await session.execute(text("select 1"))
    ping_ms = (time.perf_counter() - t0) * 1000
    now = time.time()
    n_read_60 = (await session.execute(select(func.count()).select_from(SensorReading).where(SensorReading.ts >= dt(now - 60)))).scalar_one()
    oldest = (await session.execute(select(func.min(SensorReading.ts)))).scalar_one()
    size = (await session.execute(text("select pg_database_size(current_database())"))).scalar_one()
    conns = (await session.execute(text("select count(*) from pg_stat_activity where datname = current_database()"))).scalar_one()
    tables = (await session.execute(text("select relname, n_live_tup from pg_stat_user_tables order by n_live_tup desc limit 8"))).all()
    routes = sorted(((r, s.summary(600)) for r, s in ROUTE_STATS.items()), key=lambda x: -(x[1]["n"] or 0))[:10]
    models_headline = {}
    for n in registry.list_models():
        act = next((v for v in registry.list_versions(n) if v["active"]), None)
        if act:
            models_headline[n] = {"version": act["version"], "kind": act["kind"], "headline": act.get("headline")}
    out = {
        "since": datetime.fromtimestamp(M.PROCESS_START, tz=UTC).isoformat(), "process_uptime_s": round(now - M.PROCESS_START, 1),
        "uptime_note": "Process uptime since last start – not an availability SLA. There is no long-term uptime history for this deployment.",
        "engine": eng.status(), "tick_ms_10min": M.TICK_MS.summary(600),
        "api_latency_ms_10min": M.API_LATENCY_MS.summary(600), "api_routes": [{"route": r, **s} for r, s in routes],
        "event_processing_ms_10min": M.EVENT_PROC_MS.summary(600), "event_throughput_per_s_60s": round(M.EVENT_COUNT.rate_per_s(60), 3), "sensor_readings_per_s_60s": round(n_read_60 / 60, 2),
        "inference": models.latency_stats(), "models": models_headline,
        "database": {"ping_ms": round(ping_ms, 2), "size_mb": round(size / 1e6, 1), "connections": int(conns), "oldest_sensor_reading": oldest, "top_tables_live_rows": [{"table": t, "rows": int(n)} for t, n in tables]},
        "websocket": {"clients": eng.hub.client_count, "messages_sent": eng.hub.sent, "slow_clients_dropped": eng.hub.dropped},
    }
    if "read:analytics_admin" in user.permissions:
        day = dt(now - 86400)
        out["usage"] = {
            "registered_users": (await session.execute(select(func.count()).select_from(User).where(User.is_demo.is_(False)))).scalar_one(),
            "active_sessions": (await session.execute(select(func.count()).select_from(AuthSession).where(and_(AuthSession.revoked_at.is_(None), AuthSession.expires_at > dt(now))))).scalar_one(),
            "logins_24h": (await session.execute(select(func.count()).select_from(AuditLog).where(and_(AuditLog.ts >= day, AuditLog.action == "login")))).scalar_one(),
            "demo_sessions_24h": (await session.execute(select(func.count()).select_from(AuditLog).where(and_(AuditLog.ts >= day, AuditLog.action == "demo_session_started")))).scalar_one(),
            "anonymous_visitors_24h": (await session.execute(select(func.count(func.distinct(UsageEvent.anon_id))).where(UsageEvent.ts >= day))).scalar_one(),
            "top_pages_24h": [{"path": p, "views": int(c)} for p, c in (await session.execute(select(UsageEvent.path, func.count()).where(and_(UsageEvent.ts >= day, UsageEvent.event == "page_view")).group_by(UsageEvent.path)
                                                                                           .order_by(func.count().desc()).limit(8))).all()],
            "simulation_runs_total": (await session.execute(select(func.count()).select_from(SimulationRun))).scalar_one(),
            "incidents_total": (await session.execute(select(func.count()).select_from(Incident))).scalar_one(),
            "security_events_24h": (await session.execute(select(func.count()).select_from(SecurityEvent).where(SecurityEvent.ts >= day))).scalar_one()}
    return out
