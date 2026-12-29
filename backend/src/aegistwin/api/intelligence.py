from __future__ import annotations

import time

from fastapi import APIRouter, Depends, Query
from sqlalchemy import desc, select
from sqlalchemy.ext.asyncio import AsyncSession

from ..correlation import engine as C
from ..db.models import CorrelationResult
from ..db.session import get_session
from ..services.common import epoch
from ..services.engine import Engine
from ..services.evidence import load_evidence
from .deps import Principal, csrf_guard, require
from .state import get_engine

router = APIRouter(prefix="/api/intelligence", tags=["intelligence"])
_graph = C.AssetGraph()


@router.get("/live")
async def live(window_s: int = Query(300, ge=30, le=1800), _: Principal = Depends(require("read:incidents")), session: AsyncSession = Depends(get_session)):
    """On-demand correlation over the last `window_s` seconds (not persisted): evidence graph, scores and verdict per cluster."""
    nodes, prior = await load_evidence(session, time.time(), window_s)
    results = C.correlate(nodes, _graph, prior)
    out = []
    for r in results:
        nar = C.build_narrative(r)
        out.append({"primary_asset": r.primary_asset, "verdict": r.verdict, "verdict_rule": r.verdict_rule, "verdict_strength": round(r.verdict_strength, 3), "risk_score": round(r.combined_risk, 1), "severity": r.severity,
                    "scores": {"operational": round(r.operational_score, 3), "security": round(r.security_score, 3), "link_strength": round(r.link_strength, 3)},
                    "breakdown": r.breakdown, "graph": C.graph_payload(r), "title": C.incident_title(r), "summary": nar["summary"], "hypotheses": nar["hypotheses"], "recommended_actions": nar["recommended_actions"],
                    "caveats": nar["caveats"], "timeline": nar["timeline"]})
    return {"window_s": window_s, "evidence_nodes": len(nodes), "clusters": out, "ts": time.time()}


@router.get("/history")
async def history(limit: int = Query(30, le=100), _: Principal = Depends(require("read:incidents")), session: AsyncSession = Depends(get_session)):
    rows = (await session.execute(select(CorrelationResult).order_by(desc(CorrelationResult.created_at)).limit(limit))).scalars().all()
    return {"results": [{"id": r.id, "created_at": epoch(r.created_at), "primary_asset_id": r.primary_asset_id, "verdict": r.verdict, "operational_score": round(r.operational_score, 3),
                         "security_score": round(r.security_score, 3), "combined_risk": round(r.combined_risk, 1), "incident_id": r.incident_id} for r in rows]}


@router.post("/run", dependencies=[Depends(csrf_guard)])
async def run_now(_: Principal = Depends(require("read:incidents")), eng: Engine = Depends(get_engine)):
    await eng.correlate_now()
    return {"ok": True}


@router.get("/methodology")
async def methodology(_: Principal = Depends(require("read:ops"))):
    return methodology_dict()


def methodology_dict() -> dict:
    """Single source of truth for the correlation methodology text (served by the API and indexed by the AI analyst's knowledge base)."""
    return {"edge_weight": "w(i,j) = temporal(Δt) × topology(asset_i, asset_j) × type_prior(kind_i, kind_j) × sqrt(conf_i × conf_j) [× 1.1 if a security signal precedes an operational deviation]",
            "temporal": f"exp(-|Δt| / {C.TIME_SCALE_S:.0f}s)", "topology": f"exp(-d / {C.TOPO_SCALE:.0f}) where d is the weighted shortest-path distance in the asset graph (controls/network = 1, physical process links = 1.5)",
            "edge_threshold": C.EDGE_MIN, "operational_score": "noisy-OR of severity×confidence over operational evidence, discounted for assets with many earlier alarm episodes", "security_score": "noisy-OR of severity×confidence over security evidence; near-duplicate events (same asset, source and type within 60 s) are first merged into one burst whose severity rises only logarithmically with the count",
            "risk": "100 × min(1, noisyOR(op, sec) × (1 + 0.25·link)) × (0.85 + 0.03·criticality). For an inconclusive verdict the domains are not compounded (max(op, sec), no link synergy) and weak/mixed evidence (R5) is capped at 54, i.e. never high or critical",
            "verdict_rules": ["R1 op ≥ .45 ∧ sec ≥ .45 ∧ link ≥ .25 → possible_security_incident", "R2 sec ≥ .55 ∧ op < .30 → possible_security_incident (no operational impact)", "R3 op ≥ .45 ∧ sec < .30 → operational_issue",
                              "R4 op ≥ .45 ∧ sec ≥ .45 ∧ link < .25 → inconclusive (possibly independent problems)", "R5 otherwise → inconclusive"],
            "corroboration": f"If all security evidence in a cluster comes from statistical detectors (model:…) and none is strong alone (impact < {C.MODEL_ONLY_STRONG}), the security score is capped at {C.MODEL_ONLY_SEC_CAP} (below R2): weak model flags alone never open an incident; a rule hit or a strong signal does.",
            "incident_creation": "Every non-inconclusive verdict opens an incident. An inconclusive cluster opens one only if it spans both domains or belongs to a simulation run. Open incidents keep a stronger earlier verdict when later windows are weaker (report.latest_assessment holds the newer reading); an analyst downgrades or closes them.",
            "type_priors": {" + ".join(sorted(k)): v for k, v in C.PRIORS.items()},
            "limits": "Priors are expert-set, not learned. Scores are heuristic evidence strengths, not probabilities. Association ≠ causation."}
