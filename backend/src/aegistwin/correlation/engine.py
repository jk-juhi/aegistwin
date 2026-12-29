"""Cross-domain event correlation engine (pure functions – no DB, no I/O).

Evidence nodes (sensor anomalies, failure-risk predictions, security/cloud/OT events) are linked by an explainable pairwise weight

    w(i,j) = temporal(Δt) × topology(asset_i, asset_j) × type_prior(kind_i, kind_j) × sqrt(conf_i × conf_j)

Edges with w >= EDGE_MIN form a graph; connected components are candidate incidents. For each component we compute a noisy-OR
operational score and security score, a cross-domain *link strength* (strongest operational↔security edge) and a combined risk.
The verdict is a transparent rule over those scores. IMPORTANT: this establishes statistical/temporal/topological *association*;
it never proves causation and every report says so.
"""
from __future__ import annotations

import math
from dataclasses import dataclass, field
from typing import Any

import networkx as nx

from ..sim.topology import ASSET_BY_ID, LINKS

TIME_SCALE_S = 90.0     # temporal decay constant
TOPO_SCALE = 3.0        # topological decay constant (in weighted hops)
EDGE_MIN = 0.12
MODEL_ONLY_SEC_CAP = 0.54       # security evidence that comes only from ML detectors, none of it strong, stays below the R2 threshold (0.55)
MODEL_ONLY_STRONG = 0.60        # ... unless one such signal is strong on its own
INCONCLUSIVE_RISK_CAP = 54.0   # inconclusive-with-weak-evidence (R5) is never shown as "high"/"critical" (those start at 55 / 75)
RELATION_COST = {"controls": 1.0, "network": 1.0, "engineering_access": 1.0, "streams_to": 1.0, "replicates_via": 1.0,
                 "coolant_supply": 1.5, "air_supply": 1.5, "material_flow": 1.5}

OPERATIONAL = "operational"
SECURITY = "security"

# Domain-knowledge priors: how plausible is a mechanism linking two kinds of evidence? (documented in docs/CORRELATION.md)
PRIORS: dict[frozenset, float] = {
    frozenset({"sensor_anomaly", "failure_risk"}): 0.95,
    frozenset({"config", "sensor_anomaly"}): 0.90, frozenset({"ot", "sensor_anomaly"}): 0.90,
    frozenset({"auth", "sensor_anomaly"}): 0.45, frozenset({"network", "sensor_anomaly"}): 0.50, frozenset({"cloud", "sensor_anomaly"}): 0.25,
    frozenset({"config", "failure_risk"}): 0.40, frozenset({"ot", "failure_risk"}): 0.40, frozenset({"auth", "failure_risk"}): 0.2,
    frozenset({"network", "failure_risk"}): 0.2, frozenset({"cloud", "failure_risk"}): 0.15,
    frozenset({"auth", "config"}): 0.80, frozenset({"config", "ot"}): 0.90, frozenset({"auth", "ot"}): 0.70, frozenset({"network", "config"}): 0.70,
    frozenset({"network", "ot"}): 0.70, frozenset({"auth", "network"}): 0.60, frozenset({"cloud", "network"}): 0.70, frozenset({"cloud", "auth"}): 0.40,
}


def prior(a: str, b: str) -> float:
    if a == b:
        return 0.8 if a in ("sensor_anomaly", "failure_risk") else 0.7
    return PRIORS.get(frozenset({a, b}), 0.3)


@dataclass
class EvidenceNode:
    id: str
    subkind: str            # sensor_anomaly | failure_risk | auth | config | ot | network | cloud
    asset_id: str
    ts: float
    severity: float         # 0..1 intensity
    confidence: float       # 0..1
    label: str
    details: dict[str, Any] = field(default_factory=dict)

    @property
    def domain(self) -> str:
        return OPERATIONAL if self.subkind in ("sensor_anomaly", "failure_risk") else SECURITY

    def impact(self) -> float:
        return max(0.0, min(1.0, self.severity * self.confidence))


class AssetGraph:
    def __init__(self, links: list[tuple[str, str, str]] | None = None):
        self.g = nx.Graph()
        self.g.add_nodes_from(ASSET_BY_ID)
        for s, t, rel in (links if links is not None else LINKS):
            self.g.add_edge(s, t, weight=RELATION_COST.get(rel, 1.0), relation=rel)
        self._cache: dict[tuple[str, str], tuple[float | None, list[str]]] = {}

    def _compute(self, a: str, b: str) -> tuple[float | None, list[str]]:
        key = (a, b) if a <= b else (b, a)
        if key not in self._cache:
            if a == b:
                self._cache[key] = (0.0, [a])
            else:
                try:
                    path = nx.shortest_path(self.g, a, b, weight="weight")
                    d = sum(self.g[u][v]["weight"] for u, v in zip(path, path[1:], strict=False))
                    self._cache[key] = (float(d), path)
                except (nx.NetworkXNoPath, nx.NodeNotFound):
                    self._cache[key] = (None, [])
        d, p = self._cache[key]
        return d, (p if a <= b else list(reversed(p)))

    def distance(self, a: str, b: str) -> float | None:
        return self._compute(a, b)[0]

    def path(self, a: str, b: str) -> list[str]:
        return self._compute(a, b)[1]

    def topology_factor(self, a: str, b: str) -> float:
        d = self.distance(a, b)
        return 0.0 if d is None else math.exp(-d / TOPO_SCALE)


def temporal_factor(dt: float) -> float:
    return math.exp(-abs(dt) / TIME_SCALE_S)


@dataclass
class Edge:
    a: str
    b: str
    weight: float
    temporal: float
    topology: float
    prior: float
    confidence: float
    dt_seconds: float
    order_bonus: float
    path: list[str]


def pair_edge(n1: EvidenceNode, n2: EvidenceNode, graph: AssetGraph) -> Edge:
    t = temporal_factor(n2.ts - n1.ts)
    topo = graph.topology_factor(n1.asset_id, n2.asset_id)
    pr = prior(n1.subkind, n2.subkind)
    conf = math.sqrt(max(n1.confidence, 0.0) * max(n2.confidence, 0.0))
    # a security signal that PRECEDES an operational deviation is the plausible-precursor ordering (still not proof)
    sec_first = (n1.domain == SECURITY and n2.domain == OPERATIONAL and n1.ts <= n2.ts) or (n2.domain == SECURITY and n1.domain == OPERATIONAL and n2.ts <= n1.ts)
    bonus = 1.1 if sec_first else 1.0
    w = min(1.0, t * topo * pr * conf * bonus)
    return Edge(n1.id, n2.id, w, t, topo, pr, conf, n2.ts - n1.ts, bonus, graph.path(n1.asset_id, n2.asset_id))


def noisy_or(values: list[float]) -> float:
    p = 1.0
    for v in values:
        p *= 1.0 - max(0.0, min(1.0, v))
    return 1.0 - p


@dataclass
class ClusterResult:
    nodes: list[EvidenceNode]
    edges: list[Edge]
    primary_asset: str
    operational_score: float
    security_score: float
    link_strength: float
    combined_risk: float          # 0..100
    verdict: str                  # operational_issue | possible_security_incident | inconclusive
    verdict_strength: float       # heuristic evidence strength for the verdict (NOT a probability)
    severity: str
    breakdown: dict[str, Any]
    verdict_rule: str


def severity_from_risk(r: float) -> str:
    return "critical" if r >= 75 else "high" if r >= 55 else "medium" if r >= 35 else "low"


def incident_worthy(res: ClusterResult, scenario_tagged: bool) -> bool:
    """Whether a correlated cluster should open an incident. Inconclusive clusters need either both domains (two things that might be related)
    or a simulation scenario tag; a lone weak signal in one domain is an alert/notification, not an incident."""
    if res.verdict != "inconclusive" or scenario_tagged:
        return True
    return len({n.domain for n in res.nodes}) >= 2 and len(res.nodes) >= 2


def decide(op: float, sec: float, link: float) -> tuple[str, str, float]:
    """Transparent verdict rules. Returns (verdict, rule description, evidence strength)."""
    if op >= 0.45 and sec >= 0.45 and link >= 0.25:
        return ("possible_security_incident", "R1: operational AND security evidence are both substantial and linked (link strength >= 0.25)",
                math.sqrt(min(op, sec)) * (0.5 + 0.5 * min(1.0, link / 0.6)))
    if sec >= 0.55 and op < 0.30:
        return "possible_security_incident", "R2: substantial security evidence with no operational impact observed (op < 0.30)", sec * (1 - 0.5 * op)
    if op >= 0.45 and sec < 0.30:
        return "operational_issue", "R3: substantial operational evidence with no significant security evidence (sec < 0.30)", op * (1 - 0.5 * sec)
    if op >= 0.45 and sec >= 0.45:
        return "inconclusive", "R4: both domains show evidence but the temporal/topological link is weak (< 0.25) – possibly two independent problems", 0.35
    return "inconclusive", "R5: evidence is weak or mixed (no domain reaches its threshold)", max(op, sec) * 0.5


def correlate(nodes: list[EvidenceNode], graph: AssetGraph | None = None, prior_episodes: dict[str, int] | None = None,
              edge_min: float = EDGE_MIN) -> list[ClusterResult]:
    graph = graph or AssetGraph()
    prior_episodes = prior_episodes or {}
    ids = {n.id: n for n in nodes}
    edges: list[Edge] = []
    G = nx.Graph()
    G.add_nodes_from(ids)
    ns = sorted(nodes, key=lambda n: n.ts)
    for i, a in enumerate(ns):
        for b in ns[i + 1:]:
            e = pair_edge(a, b, graph)
            if e.weight >= edge_min:
                edges.append(e)
                G.add_edge(a.id, b.id, weight=e.weight)
    results: list[ClusterResult] = []
    for comp in nx.connected_components(G):
        cn = [ids[i] for i in comp]
        # actionable cluster: a sensor anomaly or a security signal of at least medium severity
        if not any(n.subkind == "sensor_anomaly" or (n.domain == SECURITY and n.severity >= 0.5) for n in cn):
            continue
        ce = [e for e in edges if e.a in comp and e.b in comp]
        ops = [n for n in cn if n.domain == OPERATIONAL]
        secs = [n for n in cn if n.domain == SECURITY]
        primary = _primary_asset(cn, graph)
        n_prev = prior_episodes.get(primary, 0)
        history = 1.0 / (1.0 + 0.2 * n_prev)
        op_raw = noisy_or([n.impact() for n in ops])
        op = op_raw * (0.85 + 0.15 * history)
        sec = noisy_or([n.impact() for n in secs])
        if secs and all(str(n.details.get("detector", "")).startswith("model:") for n in secs) and max(n.impact() for n in secs) < MODEL_ONLY_STRONG:
            # Corroboration rule: a handful of weak flags from a statistical detector alone (measured false-positive rate ~0.9 % per event for the
            # authentication model) must not by itself open a "possible security incident"; a rule hit or a strong signal is needed. The events stay
            # visible in the security console.
            sec = min(sec, MODEL_ONLY_SEC_CAP)
        cross = [e for e in ce if ids[e.a].domain != ids[e.b].domain]
        cross_sorted = sorted(cross, key=lambda e: -e.weight)
        link = cross_sorted[0].weight if cross_sorted else 0.0
        crit = ASSET_BY_ID[primary].criticality if primary in ASSET_BY_ID else 3
        crit_mult = 0.85 + 0.03 * crit
        verdict, rule, strength = decide(op, sec, link)
        synergy = 1.0 + 0.25 * link
        if verdict == "inconclusive":
            # No established link between the domains, so the two scores must not be compounded as if they reinforced each other:
            # risk follows the stronger single domain only. R5 (weak or mixed evidence) is additionally capped below "high" so an
            # inconclusive situation can never present as a critical one.
            base, synergy = max(op, sec), 1.0
        else:
            base = noisy_or([op, sec])
        risk = 100.0 * min(1.0, base * synergy) * crit_mult
        if verdict == "inconclusive" and rule.startswith("R5"):
            risk = min(risk, INCONCLUSIVE_RISK_CAP)
        breakdown = {
            "formula": "risk = 100 × min(1, noisyOR(op, sec) × (1 + 0.25·link)) × (0.85 + 0.03·criticality); for inconclusive verdicts noisyOR(op, sec) is replaced by max(op, sec) with no link synergy, and R5 is capped at 54",
            "operational": {"score": round(op, 4), "raw_noisy_or": round(op_raw, 4), "history_discount": round(0.85 + 0.15 * history, 3), "prior_episodes_on_asset": n_prev,
                            "contributions": [{"id": n.id, "label": n.label, "asset": n.asset_id, "impact": round(n.impact(), 3), "severity": round(n.severity, 3), "confidence": round(n.confidence, 3)} for n in ops]},
            "security": {"score": round(sec, 4), "contributions": [{"id": n.id, "label": n.label, "asset": n.asset_id, "impact": round(n.impact(), 3), "severity": round(n.severity, 3), "confidence": round(n.confidence, 3)} for n in secs]},
            "link": {"strength": round(link, 4), "top_cross_domain_edges": [{"a": ids[e.a].label, "b": ids[e.b].label, "weight": round(e.weight, 3), "temporal": round(e.temporal, 3), "topology": round(e.topology, 3),
                                                                           "type_prior": round(e.prior, 3), "confidence": round(e.confidence, 3), "dt_seconds": round(e.dt_seconds, 1), "path": e.path} for e in cross_sorted[:5]]},
            "criticality": {"asset": primary, "level": crit, "multiplier": round(crit_mult, 3)}, "synergy": round(synergy, 3), "base": round(base, 4),
        }
        results.append(ClusterResult(sorted(cn, key=lambda n: n.ts), sorted(ce, key=lambda e: -e.weight), primary, op, sec, link, risk, verdict, strength, severity_from_risk(risk), breakdown, rule))
    results.sort(key=lambda r: -r.combined_risk)
    return results


def _primary_asset(cn: list[EvidenceNode], graph: AssetGraph) -> str:
    """The asset most strongly implicated: highest operational impact if any (machine under stress), else the most severe security node."""
    ops = [n for n in cn if n.subkind == "sensor_anomaly"] or [n for n in cn if n.domain == OPERATIONAL]
    if ops:
        return max(ops, key=lambda n: n.impact()).asset_id
    return max(cn, key=lambda n: (n.severity * n.confidence, -n.ts)).asset_id


# ---------------------------------------------------------------------------------------------------------------------
# Graph payload for the UI
# ---------------------------------------------------------------------------------------------------------------------
def graph_payload(res: ClusterResult) -> dict[str, Any]:
    return {
        "nodes": [{"id": n.id, "label": n.label, "kind": n.subkind, "domain": n.domain, "asset_id": n.asset_id, "ts": n.ts, "severity": round(n.severity, 3), "confidence": round(n.confidence, 3)} for n in res.nodes],
        "edges": [{"source": e.a, "target": e.b, "weight": round(e.weight, 3), "temporal": round(e.temporal, 3), "topology": round(e.topology, 3), "type_prior": round(e.prior, 3), "dt_seconds": round(e.dt_seconds, 1)} for e in res.edges],
    }


# ---------------------------------------------------------------------------------------------------------------------
# Narrative: hypotheses, recommended safe actions, caveats
# ---------------------------------------------------------------------------------------------------------------------
def _plaus(x: float) -> str:
    return "high" if x >= 0.65 else "medium" if x >= 0.35 else "low"


def build_narrative(res: ClusterResult, telemetry_ctx: dict[str, Any] | None = None) -> dict[str, Any]:
    ops = [n for n in res.nodes if n.domain == OPERATIONAL]
    secs = [n for n in res.nodes if n.domain == SECURITY]
    a = res.primary_asset
    name = ASSET_BY_ID[a].name if a in ASSET_BY_ID else a
    t0 = res.nodes[0].ts
    timeline = [{"t_plus_s": round(n.ts - t0, 1), "ts": n.ts, "asset": n.asset_id, "kind": n.subkind, "label": n.label, "severity": round(n.severity, 2)} for n in res.nodes]

    hyps: list[dict[str, Any]] = []
    anomaly_nodes = [n for n in ops if n.subkind == "sensor_anomaly"]
    if ops:
        hint = next((n.details.get("pattern_hint") for n in anomaly_nodes if n.details.get("pattern_hint")), None)
        feats = ", ".join(sorted({f["feature"] for n in anomaly_nodes for f in n.details.get("contributing_features", [])[:2]})) or "n/a"
        hyps.append({"statement": f"Operational degradation or process fault on {name} ({a})" + (f" – pattern resembles {hint}" if hint else ""),
                     "supporting_evidence": [n.label for n in ops] + ([f"most deviating features: {feats}"] if anomaly_nodes else []),
                     "evidence_against": [f"{len(secs)} security signal(s) coincide in time" if secs else "none observed"],
                     "plausibility": _plaus(res.operational_score * (1.0 - 0.5 * res.link_strength if res.verdict == 'possible_security_incident' and secs and ops else 1.0))})
    if secs:
        links = res.breakdown["link"]["top_cross_domain_edges"]
        sup = [n.label for n in secs]
        if links:
            e = links[0]
            sup.append(f"link to operational signal: {e['dt_seconds']:+.0f}s apart, topology path {' → '.join(e['path'])} (weight {e['weight']})")
        hyps.append({"statement": "Unauthorised or malicious activity affecting the controlled process" if ops else "Unauthorised or malicious activity in the OT/IT environment",
                     "supporting_evidence": sup,
                     "evidence_against": ["No direct evidence of the content of any change or of an actual effect on the process (only timing/topology association)"] if ops else ["Alerts are detections, not confirmed compromise"],
                     "plausibility": _plaus(res.security_score * (0.5 + 0.5 * res.link_strength if ops else 1.0))})
    if ops and secs:
        hyps.append({"statement": "Independent events that happen to coincide", "supporting_evidence": [f"cross-domain link strength is {res.link_strength:.2f} (1.0 = maximal)"],
                     "evidence_against": ["Security evidence is close in time/topology to the operational deviation" if res.link_strength >= 0.25 else "none"],
                     "plausibility": _plaus(1.0 - min(1.0, res.link_strength / 0.6))})

    actions: list[str] = []
    if res.verdict in ("operational_issue", "possible_security_incident") and ops:
        hint = next((n.details.get("pattern_hint") for n in anomaly_nodes if n.details.get("pattern_hint")), None)
        actions.append(f"Inspect {name} at the next safe stop (read-only observation first)" + (f"; the deviation pattern resembles: {hint}" if hint else "") + ".")
        actions.append(f"Review the {a} trend in the Digital Twin against its 24-hour baseline and open a maintenance work order if the deviation persists.")
    if secs:
        cfg = [n for n in secs if n.subkind in ("config", "ot")]
        for n in cfg:
            actions.append(f"Verify with change management whether an approved change exists for: {n.label}. Compare the controller program checksum with the last known-good backup (read-only; no upload/download on production without authorisation).")
        if any(n.subkind == "auth" for n in secs):
            actions.append("Review authentication logs for the accounts/source IPs involved; confirm with the account owner out-of-band before any account action.")
        if any(n.subkind in ("network", "cloud") for n in secs):
            actions.append("Review firewall/switch/cloud flow logs for the source addresses and time window (read-only).")
        actions.append("Containment (isolating a segment, disabling an account) is NOT automatic. In this platform it can only be SIMULATED; in a real plant it needs explicit authorisation from the site security lead AND plant operations (safety impact).")
    if res.verdict == "inconclusive":
        actions = ["Continue monitoring; no containment recommended.", "Review each signal on its own; widen the correlation window if more events appear.",
                   "Re-evaluate if operational and security evidence start to coincide or if scores rise."]
    caveats = ["Correlation is not causation: this report shows temporal/topological association between signals, not proof of cause.",
               "Scores are heuristic evidence strengths, not calibrated probabilities.", "All data in this deployment is SIMULATED or replayed from public datasets."]

    verdict_text = {"operational_issue": "most consistent with an operational / mechanical issue",
                    "possible_security_incident": "consistent with a possible security incident",
                    "inconclusive": "inconclusive – the evidence does not support a firm conclusion"}[res.verdict]
    summary = (f"Evidence around {name} ({a}) is {verdict_text}. Operational evidence {res.operational_score:.2f}, security evidence {res.security_score:.2f}, "
               f"cross-domain link {res.link_strength:.2f}; combined risk {res.combined_risk:.0f}/100 ({res.severity}). Rule applied: {res.verdict_rule}. This is an association, not proof of cause.")
    return {"summary": summary, "timeline": timeline, "hypotheses": hyps, "recommended_actions": actions, "caveats": caveats, "telemetry_context": telemetry_ctx or {}}


def incident_title(res: ClusterResult) -> str:
    a = ASSET_BY_ID[res.primary_asset].name if res.primary_asset in ASSET_BY_ID else res.primary_asset
    kinds = {n.subkind for n in res.nodes}
    if res.verdict == "possible_security_incident" and OPERATIONAL in {n.domain for n in res.nodes} and SECURITY in {n.domain for n in res.nodes}:
        return f"Possible security incident affecting {a} (cross-domain evidence)"
    if res.verdict == "possible_security_incident":
        return f"Possible security incident: {', '.join(sorted(k for k in kinds if k not in ('sensor_anomaly', 'failure_risk')))} activity at {a}"
    if res.verdict == "operational_issue":
        return f"Operational anomaly on {a}"
    return f"Unresolved weak signals around {a}"
