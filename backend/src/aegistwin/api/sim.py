from __future__ import annotations

import time
from typing import Any

from fastapi import APIRouter, Depends, HTTPException, Request
from pydantic import BaseModel
from sqlalchemy import desc, select
from sqlalchemy.ext.asyncio import AsyncSession

from ..core.permissions import can
from ..core.ratelimit import limiter
from ..db.models import Incident, SimulationRun
from ..db.session import get_session
from ..services.common import audit, epoch
from ..services.engine import Engine
from ..sim.scenarios import SCENARIOS
from ..sim.topology import MACHINES
from .deps import Principal, client_ip, csrf_guard, current_user, require
from .state import get_engine

router = APIRouter(prefix="/api/simulation", tags=["simulation"])


def _perm_for(category: str) -> str:
    return "simulate:operational" if category == "operational" else "simulate:security"


@router.get("/scenarios")
async def scenarios(user: Principal = Depends(current_user)):
    return {"scenarios": [{"key": s.key, "name": s.name, "category": s.category, "summary": s.summary, "needs_machine": s.needs_machine, "duration_s": s.duration_s, "expected_verdict": s.expected_verdict,
                           "allowed": can(user.role, _perm_for(s.category))} for s in SCENARIOS.values()],
            "machines": [{"id": m.id, "name": m.name} for m in MACHINES],
            "safety": "All scenarios only inject simulated telemetry/events inside AEGISTWIN. No network scans, exploitation or external traffic is ever generated."}


class RunIn(BaseModel):
    scenario: str
    asset_id: str | None = None


@router.post("/run", dependencies=[Depends(csrf_guard)], status_code=201)
async def run(body: RunIn, request: Request, user: Principal = Depends(current_user), session: AsyncSession = Depends(get_session), eng: Engine = Depends(get_engine)):
    d = SCENARIOS.get(body.scenario)
    if not d:
        raise HTTPException(404, "Unknown scenario")
    if not can(user.role, _perm_for(d.category)):
        await audit(session, "permission_denied", user=user, resource_type="simulation", resource_id=body.scenario, result="denied", ip=client_ip(request))
        await session.commit()
        raise HTTPException(403, f"Your role ({user.role}) cannot launch {d.category.replace('_', '-')} scenarios")
    if not eng.leader:
        raise HTTPException(503, "The simulation engine is not running on this instance")
    limiter.check(f"sim:{user.id}", 20, 600, "scenario launches")
    try:
        sc = eng.start_scenario(d.key, body.asset_id, user.id)
    except ValueError as e:
        raise HTTPException(422, str(e)) from None
    except RuntimeError as e:
        raise HTTPException(429, str(e)) from None
    session.add(SimulationRun(id=sc.id, scenario_key=d.key, asset_id=body.asset_id, started_by=user.id, params={"duration_s": d.duration_s}, status="running"))
    await audit(session, "simulation_started", user=user, resource_type="simulation", resource_id=sc.id, ip=client_ip(request), detail={"scenario": d.key, "asset_id": body.asset_id})
    await session.commit()
    return {"id": sc.id, "scenario": d.key, "asset_id": body.asset_id, "duration_s": d.duration_s, "started": sc.started, "expected_verdict": d.expected_verdict}


async def _run_out(r: SimulationRun, session: AsyncSession, eng: Engine) -> dict[str, Any]:
    incs = (await session.execute(select(Incident).where(Incident.scenario_id == r.id).order_by(Incident.created_at))).scalars().all()
    d = SCENARIOS.get(r.scenario_key)
    live = eng.scenarios.get(r.id)
    return {"id": r.id, "scenario": r.scenario_key, "name": d.name if d else r.scenario_key, "category": d.category if d else None, "asset_id": r.asset_id, "status": r.status,
            "started_at": epoch(r.started_at), "ended_at": epoch(r.ended_at) if r.ended_at else None, "duration_s": d.duration_s if d else None, "expected_verdict": d.expected_verdict if d else None,
            "elapsed_s": round(time.time() - live.started, 1) if live and live.status == "running" else None,
            "incidents": [{"id": i.id, "title": i.title, "verdict": i.verdict, "severity": i.severity, "risk_score": i.risk_score} for i in incs]}


@router.get("/runs")
async def runs(limit: int = 20, _: Principal = Depends(require("read:ops")), session: AsyncSession = Depends(get_session), eng: Engine = Depends(get_engine)):
    rows = (await session.execute(select(SimulationRun).order_by(desc(SimulationRun.started_at)).limit(min(limit, 100)))).scalars().all()
    return {"runs": [await _run_out(r, session, eng) for r in rows]}


@router.get("/runs/{run_id}")
async def run_detail(run_id: str, _: Principal = Depends(require("read:ops")), session: AsyncSession = Depends(get_session), eng: Engine = Depends(get_engine)):
    r = (await session.execute(select(SimulationRun).where(SimulationRun.id == run_id))).scalar_one_or_none()
    if not r:
        raise HTTPException(404, "Run not found")
    return await _run_out(r, session, eng)


@router.post("/runs/{run_id}/stop", dependencies=[Depends(csrf_guard)])
async def stop(run_id: str, request: Request, user: Principal = Depends(current_user), session: AsyncSession = Depends(get_session), eng: Engine = Depends(get_engine)):
    r = (await session.execute(select(SimulationRun).where(SimulationRun.id == run_id))).scalar_one_or_none()
    if not r:
        raise HTTPException(404, "Run not found")
    d = SCENARIOS.get(r.scenario_key)
    if d and not can(user.role, _perm_for(d.category)):
        raise HTTPException(403, "Not permitted")
    ok = eng.stop_scenario(run_id)
    await audit(session, "simulation_stopped", user=user, resource_type="simulation", resource_id=run_id, ip=client_ip(request), detail={"was_running": ok})
    await session.commit()
    return {"ok": True, "was_running": ok}
