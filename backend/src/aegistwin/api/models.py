"""Model registry, evaluation reports, controlled retraining (never auto-promotes), rollback and model monitoring."""
from __future__ import annotations

import asyncio
import json
import sys
import time
from typing import Any

from fastapi import APIRouter, Depends, HTTPException, Request
from pydantic import BaseModel
from sqlalchemy import and_, desc, func, select
from sqlalchemy.ext.asyncio import AsyncSession

from ..db.models import ModelPrediction, RetrainingJob, SensorReading
from ..db.session import get_session, session_maker
from ..ml import registry
from ..ml.common import MODELS_DIR, REPO_ROOT
from ..ml.drift import drift_report
from ..ml.features import build_anomaly_features, build_pdm_features
from ..services import bootstrap
from ..services.common import audit, dt, epoch
from ..services.inference import ModelService, readings_to_frame
from .deps import Principal, client_ip, csrf_guard, require
from .state import get_models

_BG_TASKS: set[asyncio.Task] = set()   # strong references to background retraining tasks
router = APIRouter(prefix="/api/models", tags=["models"])
TRAIN_MODULES = {"pdm_failure_risk": ["aegistwin.ml.train_pdm"], "anomaly_detector": ["aegistwin.ml.train_anomaly"], "rul_estimator": ["aegistwin.ml.train_rul"],
                 "cyber_event_classifier": ["aegistwin.ml.train_cyber", "--only", "classifier"], "auth_anomaly_detector": ["aegistwin.ml.train_cyber", "--only", "auth"]}
# promotion gate: (metric, direction, tolerance)  – candidate must be within tolerance of (or better than) the active model, plus absolute floors
GATES: dict[str, dict[str, Any]] = {
    "pdm_failure_risk": {"metric": "pr_auc", "higher_is_better": True, "tolerance": 0.02, "floors": {"recall": 0.6, "precision": 0.6}},
    "anomaly_detector": {"metric": "f1", "higher_is_better": True, "tolerance": 0.03, "floors": {"recall": 0.7}},
    "rul_estimator": {"metric": "rmse", "higher_is_better": False, "tolerance": 1.0, "floors": {"interval_coverage": 0.7}},
    "cyber_event_classifier": {"metric": "macro_f1", "higher_is_better": True, "tolerance": 0.01, "floors": {"accuracy": 0.95}},
    "auth_anomaly_detector": {"metric": "f1", "higher_is_better": True, "tolerance": 0.05, "floors": {"precision": 0.5}},
}


def _pub(v: dict[str, Any]) -> dict[str, Any]:
    return {k: x for k, x in v.items() if k != "drift_reference"}


@router.get("")
async def list_models(_: Principal = Depends(require("read:models"))):
    out = []
    for name in registry.list_models():
        versions = registry.list_versions(name)
        act = next((v for v in versions if v["active"]), None)
        out.append({"name": name, "active_version": act["version"] if act else None, "kind": act["kind"] if act else None, "family": act.get("family") if act else None, "task": act.get("task") if act else None,
                    "headline": act.get("headline") if act else None, "dataset": act.get("dataset") if act else None, "note": act.get("note") if act else None,
                    "versions": [{"version": v["version"], "active": v["active"], "kind": v["kind"], "created_at": v["created_at"], "headline": v.get("headline"), "artifact_sha256": v["artifact_sha256"][:16]} for v in versions]})
    return {"models": out}


@router.get("/jobs")
async def jobs(_: Principal = Depends(require("admin:models")), session: AsyncSession = Depends(get_session)):
    rows = (await session.execute(select(RetrainingJob).order_by(desc(RetrainingJob.started_at)).limit(30))).scalars().all()
    return {"jobs": [{"id": j.id, "model_name": j.model_name, "status": j.status, "started_at": j.started_at, "finished_at": j.finished_at, "candidate_version": j.candidate_version, "gate": j.gate, "log_tail": j.log[-1500:]} for j in rows]}


@router.get("/monitoring")
async def monitoring(_: Principal = Depends(require("read:models")), session: AsyncSession = Depends(get_session), models: ModelService = Depends(get_models)):
    """Inference latency, volumes, data drift (PSI vs training reference) and live performance vs simulator ground truth."""
    since = dt(time.time() - 3600)
    lat = (await session.execute(select(ModelPrediction.model_name, func.count(), func.avg(ModelPrediction.latency_ms), func.percentile_cont(0.95).within_group(ModelPrediction.latency_ms))
                                 .where(ModelPrediction.ts >= since).group_by(ModelPrediction.model_name))).all()
    per_model = {n: {"predictions_1h": int(c), "mean_latency_ms": round(float(m), 3), "p95_latency_ms": round(float(p), 3)} for n, c, m, p in lat}
    # drift: rebuild features from the last 15 min of readings with the SAME feature code used in training
    rd = (await session.execute(select(SensorReading).where(and_(SensorReading.ts >= dt(time.time() - 900), SensorReading.status == "running")).limit(6000))).scalars().all()
    drift: dict[str, Any] = {}
    if rd:
        frame = readings_to_frame([{c.name: getattr(r, c.name) for c in SensorReading.__table__.columns} | {"ts": epoch(r.ts)} for r in rd])
        for name, builder in (("pdm_failure_risk", lambda f: build_pdm_features(f)), ("anomaly_detector", lambda f: build_anomaly_features(f))):
            _, man = models.models.get(name, (None, None))
            ref = (man or {}).get("drift_reference")
            drift[name] = drift_report(ref, builder(frame)) if ref else {"status": "no_reference", "note": "model manifest has no drift reference"}
    # live detection quality vs simulator ground truth (only possible because the data is simulated)
    preds = (await session.execute(select(ModelPrediction.label, ModelPrediction.details).where(and_(ModelPrediction.ts >= dt(time.time() - 1800), ModelPrediction.task == "anomaly")))).all()
    tp = fp = fn = tn = 0
    for lab, d in preds:
        truth = (d or {}).get("sim_ground_truth_fault_level") or 0
        pos, pred = truth >= 0.15, lab == "anomaly"
        tp += pos and pred
        fp += (not pos) and pred
        fn += pos and (not pred)
        tn += (not pos) and (not pred)
    live = {"window_min": 30, "n": len(preds), "tp": int(tp), "fp": int(fp), "fn": int(fn), "tn": int(tn), "precision": round(tp / (tp + fp), 3) if tp + fp else None,
            "recall": round(tp / (tp + fn), 3) if tp + fn else None, "basis": "alarm state vs. simulator ground-truth fault level >= 0.15 (available only in simulation)"}
    bands = (await session.execute(select(ModelPrediction.label, func.count()).where(and_(ModelPrediction.ts >= since, ModelPrediction.task == "failure_risk")).group_by(ModelPrediction.label))).all()
    return {"inference_latency_inprocess": models.latency_stats(), "per_model_db": per_model, "drift": drift, "live_anomaly_performance": live, "failure_risk_band_counts_1h": {b: int(c) for b, c in bands},
            "loaded": {n: m[1]["version"] for n, m in models.models.items()}}


@router.get("/{name}/evaluation")
async def evaluation(name: str, version: str | None = None, _: Principal = Depends(require("read:models"))):
    version = version or registry.active_version(name)
    d = MODELS_DIR / name / (version or "")
    if not version or not (d / "evaluation.json").exists() or ".." in name or ".." in version:
        raise HTTPException(404, "Evaluation not found")
    return {"name": name, "version": version, "metrics": json.loads((d / "evaluation.json").read_text()), "report_markdown": (d / "evaluation.md").read_text(), "manifest": _pub(json.loads((d / "manifest.json").read_text()))}


class PromoteIn(BaseModel):
    version: str
    reason: str = "manual promotion"
    override_gate: bool = False   # required to promote a retraining candidate that FAILED the promotion gate (audited)


async def _after_registry_change(name: str, request: Request, models: ModelService) -> None:
    models.reload(name)
    async with session_maker()() as s:
        await bootstrap.sync_model_registry(s)
        await s.commit()


@router.post("/{name}/promote", dependencies=[Depends(csrf_guard)])
async def promote(name: str, body: PromoteIn, request: Request, user: Principal = Depends(require("admin:models")), session: AsyncSession = Depends(get_session), models: ModelService = Depends(get_models)):
    failed = (await session.execute(select(RetrainingJob).where(and_(RetrainingJob.model_name == name, RetrainingJob.candidate_version == body.version, RetrainingJob.status == "gate_failed"))
                                    .order_by(desc(RetrainingJob.started_at)).limit(1))).scalars().first()
    if failed and not body.override_gate:
        await audit(session, "model_promotion_blocked", user=user, resource_type="model", resource_id=f"{name}:{body.version}", result="denied", ip=client_ip(request), detail={"gate": failed.gate})
        await session.commit()
        raise HTTPException(409, "This candidate failed the promotion gate (see retraining job). Promote it only with override_gate=true and a documented reason.")
    try:
        registry.promote_version(name, body.version, reason=f"{user.email}: {body.reason}")
    except FileNotFoundError:
        raise HTTPException(404, "Version not found") from None
    await audit(session, "model_promoted", user=user, resource_type="model", resource_id=f"{name}:{body.version}", ip=client_ip(request),
                detail={"reason": body.reason, "gate_overridden": bool(failed and body.override_gate)})
    await session.commit()
    await _after_registry_change(name, request, models)
    return {"ok": True, "active": body.version}


@router.post("/{name}/rollback", dependencies=[Depends(csrf_guard)])
async def rollback(name: str, request: Request, user: Principal = Depends(require("admin:models")), session: AsyncSession = Depends(get_session), models: ModelService = Depends(get_models)):
    try:
        prev = registry.rollback(name, reason=f"{user.email}: rollback")
    except (RuntimeError, FileNotFoundError) as e:
        raise HTTPException(409, str(e)) from None
    await audit(session, "model_rollback", user=user, resource_type="model", resource_id=f"{name}:{prev}", ip=client_ip(request))
    await session.commit()
    await _after_registry_change(name, request, models)
    return {"ok": True, "active": prev}


def gate_check(name: str, cand: dict[str, Any], active: dict[str, Any]) -> dict[str, Any]:
    g = GATES[name]
    m, hib, tol = g["metric"], g["higher_is_better"], g["tolerance"]
    cv, av = cand.get(m), active.get(m)
    checks = []
    if cv is None or av is None:
        checks.append({"check": f"{m} available", "passed": False, "detail": f"candidate={cv} active={av}"})
    else:
        ok = cv >= av - tol if hib else cv <= av + tol
        checks.append({"check": f"{m} within {tol} of active ({'higher' if hib else 'lower'} is better)", "passed": bool(ok), "detail": f"candidate={cv:.4f} active={av:.4f}"})
    for k, floor in g["floors"].items():
        v = cand.get(k)
        checks.append({"check": f"{k} >= {floor}", "passed": v is not None and v >= floor, "detail": f"candidate={v}"})
    return {"passed": all(c["passed"] for c in checks), "checks": checks, "primary_metric": m}


async def _retrain(job_id: int, name: str, active_before: str | None) -> None:
    cmd = [sys.executable, "-I", "-u", "-m", *TRAIN_MODULES[name], "--no-promote"]
    proc = await asyncio.create_subprocess_exec(*cmd, cwd=str(REPO_ROOT / "backend"), stdout=asyncio.subprocess.PIPE, stderr=asyncio.subprocess.STDOUT)
    out, _ = await proc.communicate()
    log = out.decode(errors="replace")
    async with session_maker()() as s:
        job = (await s.execute(select(RetrainingJob).where(RetrainingJob.id == job_id))).scalar_one()
        job.finished_at, job.log = dt(time.time()), log[-8000:]
        if proc.returncode != 0:
            job.status = "failed"
        else:
            versions = registry.list_versions(name)
            cand = next((v for v in sorted(versions, key=lambda v: v["created_at"], reverse=True) if not v["active"]), None)
            act = next((v for v in versions if v["active"]), None)
            if cand and act:
                job.candidate_version = cand["version"]
                job.gate = gate_check(name, cand.get("headline") or {}, act.get("headline") or {})
                job.status = "candidate_ready" if job.gate["passed"] else "gate_failed"
            else:
                job.status = "failed"
                job.log += "\nno candidate version found"
        await bootstrap.sync_model_registry(s)
        await s.commit()


@router.post("/{name}/retrain", status_code=202, dependencies=[Depends(csrf_guard)])
async def retrain(name: str, request: Request, user: Principal = Depends(require("admin:models")), session: AsyncSession = Depends(get_session)):
    """Starts a training run on the latest ingested datasets. The result is a *candidate*: it is validated against a promotion gate and
    must be promoted explicitly by an administrator – the production model is never replaced automatically."""
    if name not in TRAIN_MODULES:
        raise HTTPException(404, "Unknown model")
    running = (await session.execute(select(RetrainingJob).where(RetrainingJob.status.in_(("queued", "running"))))).scalars().first()
    if running:
        raise HTTPException(409, f"A retraining job is already running ({running.model_name})")
    job = RetrainingJob(model_name=name, requested_by=user.id, status="running")
    session.add(job)
    await audit(session, "retrain_requested", user=user, resource_type="model", resource_id=name, ip=client_ip(request))
    await session.commit()
    task = asyncio.create_task(_retrain(job.id, name, registry.active_version(name)))
    _BG_TASKS.add(task)
    task.add_done_callback(_BG_TASKS.discard)
    return {"job_id": job.id, "status": "running", "note": "The candidate will NOT be activated automatically."}
