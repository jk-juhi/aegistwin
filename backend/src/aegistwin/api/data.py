from __future__ import annotations

import time
from typing import Any

import pandas as pd
from fastapi import APIRouter, Depends, HTTPException, Query
from pydantic import BaseModel, Field
from sqlalchemy import and_, desc, select, text
from sqlalchemy.ext.asyncio import AsyncSession

from ..db.models import (
    Asset,
    AssetLink,
    Incident,
    MaintenanceRecord,
    ModelPrediction,
)
from ..db.session import get_session
from ..ml.features import build_pdm_features
from ..services.common import dt, epoch
from ..services.engine import Engine
from ..services.inference import ModelService
from ..sim.topology import ASSET_BY_ID, rated_values
from .deps import Principal, require
from .state import get_engine, get_models

router = APIRouter(prefix="/api", tags=["data"])
SENSORS = ["temperature_c", "vibration_mms", "pressure_bar", "rpm", "energy_kw", "humidity_pct", "torque_nm", "ambient_temp_c", "tool_wear_min"]
NON_TWIN_KINDS = ("plc", "network", "server", "cloud")


def asset_summary(a: Asset, eng: Engine) -> dict[str, Any]:
    lat = eng.latest.get(a.id, {})
    r, pdm, an = lat.get("reading"), lat.get("pdm"), lat.get("anomaly")
    sec = eng.asset_security.get(a.id)
    sec_v = round(sec[0] * max(0.0, 1 - (time.time() - sec[1]) / 180.0), 3) if sec else 0.0
    alarm = bool(eng.alarm[a.id].active) if a.id in eng.alarm else False
    out = {"id": a.id, "name": a.name, "kind": a.kind, "zone": a.zone, "pos": [a.pos_x, a.pos_z], "profile": a.profile, "criticality": a.criticality, "tags": a.tags, "simulated": a.simulated,
           "alarm": alarm, "security_level": sec_v, "reading": r, "anomaly_score": round(an["score"], 3) if an else None, "failure_risk": round(pdm["score"], 3) if pdm else None,
           "risk_band": pdm["band"] if pdm else None, "rated": a.rated}
    out["health"] = _health(out)
    return out


def _health(s: dict[str, Any]) -> dict[str, Any]:
    """Transparent health index 0..100 (100 = healthy) from model outputs only: 100 − 45·anomaly − 40·failure risk − security penalty."""
    if s["reading"] is None:
        sec = s["security_level"] * 60
        return {"score": round(100 - sec, 1), "basis": "security events only"}
    an = (s["anomaly_score"] or 0.0) if (s["anomaly_score"] or 0) >= 0.5 else (s["anomaly_score"] or 0.0) * 0.3
    score = 100 - 45 * an - 40 * (s["failure_risk"] or 0.0) - 30 * s["security_level"]
    return {"score": round(max(0.0, min(100.0, score)), 1), "basis": "100 − 45·anomaly − 40·failure risk − 30·security level"}


@router.get("/assets")
async def list_assets(kind: str | None = None, zone: str | None = None, q: str | None = None, _: Principal = Depends(require("read:ops")),
                      session: AsyncSession = Depends(get_session), eng: Engine = Depends(get_engine)):
    rows = (await session.execute(select(Asset).order_by(Asset.zone, Asset.id))).scalars().all()
    out = [asset_summary(a, eng) for a in rows if (not kind or a.kind == kind) and (not zone or a.zone == zone) and (not q or q.lower() in (a.id + a.name).lower())]
    return {"assets": out, "simulated": True, "server_time": time.time()}


@router.get("/topology")
async def topology(_: Principal = Depends(require("read:ops")), session: AsyncSession = Depends(get_session), eng: Engine = Depends(get_engine)):
    assets = (await session.execute(select(Asset))).scalars().all()
    links = (await session.execute(select(AssetLink))).scalars().all()
    return {"assets": [asset_summary(a, eng) for a in assets], "links": [{"source": lk.source_id, "target": lk.target_id, "relation": lk.relation} for lk in links], "simulated": True}


@router.get("/assets/{asset_id}")
async def asset_detail(asset_id: str, user: Principal = Depends(require("read:ops")), session: AsyncSession = Depends(get_session), eng: Engine = Depends(get_engine)):
    a = (await session.execute(select(Asset).where(Asset.id == asset_id))).scalar_one_or_none()
    if not a:
        raise HTTPException(404, "Asset not found")
    links = (await session.execute(select(AssetLink).where((AssetLink.source_id == asset_id) | (AssetLink.target_id == asset_id)))).scalars().all()
    maint = (await session.execute(select(MaintenanceRecord).where(MaintenanceRecord.asset_id == asset_id).order_by(desc(MaintenanceRecord.created_at)).limit(10))).scalars().all()
    incs = (await session.execute(select(Incident).where(Incident.primary_asset_id == asset_id).order_by(desc(Incident.created_at)).limit(10))).scalars().all()
    lat = eng.latest.get(asset_id, {})
    return {**asset_summary(a, eng), "links": [{"source": lk.source_id, "target": lk.target_id, "relation": lk.relation} for lk in links],
            "top_risk_contributors": (lat.get("pdm") or {}).get("contributors", []), "anomaly_explanation": (lat.get("anomaly") or {}).get("explanation"),
            "maintenance": [{"id": m.id, "kind": m.kind, "status": m.status, "scheduled_for": m.scheduled_for, "completed_at": m.completed_at, "notes": m.notes, "source": m.source} for m in maint],
            "incidents": [{"id": i.id, "title": i.title, "severity": i.severity, "verdict": i.verdict, "status": i.status, "created_at": i.created_at} for i in incs]}


@router.get("/assets/{asset_id}/telemetry")
async def telemetry(asset_id: str, minutes: int = Query(10, ge=1, le=360), user: Principal = Depends(require("read:ops")), session: AsyncSession = Depends(get_session)):
    if asset_id not in ASSET_BY_ID or not ASSET_BY_ID[asset_id].is_machine:
        raise HTTPException(404, "No telemetry for this asset")
    bucket = max(1, int(minutes * 60 / 240))
    cols = ", ".join(f"avg({c}) as {c}" for c in SENSORS)
    sql = text(f"select extract(epoch from date_bin(make_interval(secs => :b), ts, timestamptz '2000-01-01')) as t, {cols}, "
               f"min(status) as status from sensor_readings where asset_id = :a and ts >= :since group by 1 order by 1")
    rows = (await session.execute(sql, {"b": bucket, "a": asset_id, "since": dt(time.time() - minutes * 60)})).mappings().all()
    return {"asset_id": asset_id, "minutes": minutes, "bucket_s": bucket, "simulated": True, "rated": rated_values(ASSET_BY_ID[asset_id]),
            "points": [{k: (round(float(v), 4) if isinstance(v, (int, float)) and k != "t" else v) for k, v in r.items()} for r in rows]}


@router.get("/assets/{asset_id}/predictions")
async def predictions(asset_id: str, task: str | None = None, minutes: int = Query(30, ge=1, le=1440), limit: int = Query(500, le=2000),
                      _: Principal = Depends(require("read:ops")), session: AsyncSession = Depends(get_session)):
    q = select(ModelPrediction).where(and_(ModelPrediction.asset_id == asset_id, ModelPrediction.ts >= dt(time.time() - minutes * 60)))
    if task:
        q = q.where(ModelPrediction.task == task)
    rows = (await session.execute(q.order_by(desc(ModelPrediction.ts)).limit(limit))).scalars().all()
    return {"asset_id": asset_id, "predictions": [{"ts": epoch(r.ts), "task": r.task, "score": round(r.score, 4), "label": r.label, "model": f"{r.model_name}@{r.model_version}",
                                                    "details": r.details} for r in reversed(rows)]}


# --------------------------------------------------------------------------------------------------- predictive maintenance
@router.get("/predictive-maintenance")
async def pdm_overview(_: Principal = Depends(require("read:ops")), session: AsyncSession = Depends(get_session), eng: Engine = Depends(get_engine), models: ModelService = Depends(get_models)):
    assets = (await session.execute(select(Asset).where(Asset.kind.in_(("machine", "robot"))))).scalars().all()
    open_maint = {m.asset_id for m in (await session.execute(select(MaintenanceRecord).where(MaintenanceRecord.status.in_(("scheduled", "in_progress"))))).scalars()}
    rows = []
    for a in assets:
        s = asset_summary(a, eng)
        r = s["reading"] or {}
        pdm = eng.latest.get(a.id, {}).get("pdm") or {}
        rows.append({"asset_id": a.id, "name": a.name, "zone": a.zone, "failure_risk": s["failure_risk"], "risk_band": s["risk_band"], "anomaly_score": s["anomaly_score"], "alarm": s["alarm"],
                     "tool_wear_min": r.get("tool_wear_min"), "maintenance_status": r.get("maintenance_status"), "status": r.get("status"), "contributors": pdm.get("contributors", []),
                     "maintenance_open": a.id in open_maint, "criticality": a.criticality,
                     "priority": round(((s["failure_risk"] or 0) * 0.6 + (s["anomaly_score"] or 0) * 0.4) * (0.7 + 0.06 * a.criticality), 3)})
    rows.sort(key=lambda x: -x["priority"])
    man = models.models.get("pdm_failure_risk", (None, {}))[1]
    return {"assets": rows, "model": {"name": "pdm_failure_risk", "version": man.get("version"), "family": man.get("family"), "kind": man.get("kind"), "headline": man.get("headline"),
                                       "threshold": getattr(models.models.get("pdm_failure_risk", (None,))[0], "threshold", None)},
            "disclosure": "Failure risk comes from a model trained on the AI4I 2020 synthetic dataset and applied to SIMULATED telemetry (domain gap); use for demonstration, not for real maintenance decisions."}


class PdmWhatIf(BaseModel):
    type: str = Field("M", pattern="^[LMH]$")
    air_temp_k: float = Field(300.0, ge=250, le=350)
    process_temp_k: float = Field(310.0, ge=250, le=400)
    rpm: float = Field(1500.0, ge=0, le=10000)
    torque_nm: float = Field(40.0, ge=0, le=500)
    tool_wear_min: float = Field(100.0, ge=0, le=1000)


@router.post("/predictive-maintenance/predict")
async def pdm_predict(body: PdmWhatIf, _: Principal = Depends(require("read:ops")), models: ModelService = Depends(get_models)):
    """Inference API: failure risk for an arbitrary operating point (what-if analysis)."""
    if "pdm_failure_risk" not in models.models:
        raise HTTPException(503, "Model not loaded")
    art, man = models.models["pdm_failure_risk"]
    X = build_pdm_features(pd.DataFrame([body.model_dump()]))
    (risk, expl), ms = models._timed("pdm_failure_risk", lambda: (art.risk(X), art.explain(X)))
    p = float(risk[0])
    return {"failure_risk": p, "band": art.band(p), "above_operating_threshold": p >= art.threshold, "operating_threshold": art.threshold, "contributors": expl[0],
            "model": f"pdm_failure_risk@{man['version']}", "latency_ms": ms}


class AnomalyWhatIf(BaseModel):
    asset_id: str
    temperature_c: float
    ambient_temp_c: float = 24.0
    humidity_pct: float = 50.0
    vibration_mms: float
    pressure_bar: float
    rpm: float
    energy_kw: float
    torque_nm: float


@router.post("/anomaly/score")
async def anomaly_score(body: AnomalyWhatIf, _: Principal = Depends(require("read:ops")), models: ModelService = Depends(get_models)):
    a = ASSET_BY_ID.get(body.asset_id)
    if not a or not a.is_machine:
        raise HTTPException(404, "Unknown machine")
    if "anomaly_detector" not in models.models:
        raise HTTPException(503, "Model not loaded")
    rd = {**body.model_dump(), "ts": time.time(), "status": "running", "maintenance_status": "ok", "tool_wear_min": 50.0}
    res = models.anomaly([rd])[0]
    return {"asset_id": body.asset_id, "score": res["score"], "is_anomaly": res["is_anomaly"], "explanation": res["explanation"], "detected_at": res["ts"], "model": f"{res['model']}@{res['version']}",
            "latency_ms": res["latency_ms"], "rated": rated_values(a)}


# --------------------------------------------------------------------------------------------------- RUL (C-MAPSS replay)
@router.get("/rul/engines")
async def rul_engines(_: Principal = Depends(require("read:ops")), models: ModelService = Depends(get_models)):
    return {"engines": models.rul_engines(), "disclosure": "NASA C-MAPSS FD001 test engines (simulated turbofan run-to-failure data)."}


@router.get("/rul/{unit}")
async def rul(unit: int, cycle: int | None = None, _: Principal = Depends(require("read:ops")), models: ModelService = Depends(get_models)):
    try:
        return models.rul(unit, cycle)
    except KeyError:
        raise HTTPException(404, "Unknown engine") from None
    except RuntimeError as e:
        raise HTTPException(503, str(e)) from None


# --------------------------------------------------------------------------------------------------- cloud
@router.get("/cloud/metrics")
async def cloud_metrics(minutes: int = Query(10, ge=1, le=360), _: Principal = Depends(require("read:ops")), session: AsyncSession = Depends(get_session)):
    bucket = max(5, int(minutes * 60 / 200))
    sql = text("select asset_id, extract(epoch from date_bin(make_interval(secs => :b), ts, timestamptz '2000-01-01')) as t, avg(cpu_pct) cpu_pct, avg(mem_pct) mem_pct, avg(egress_mbps) egress_mbps, "
               "avg(ingest_msgs_s) ingest_msgs_s, avg(api_error_rate) api_error_rate from cloud_metrics where ts >= :since group by 1, 2 order by 2")
    rows = (await session.execute(sql, {"b": bucket, "since": dt(time.time() - minutes * 60)})).mappings().all()
    out: dict[str, list] = {}
    for r in rows:
        out.setdefault(r["asset_id"], []).append({k: (round(float(v), 3) if k != "asset_id" and v is not None else v) for k, v in r.items() if k != "asset_id"})
    return {"bucket_s": bucket, "series": out, "simulated": True}
