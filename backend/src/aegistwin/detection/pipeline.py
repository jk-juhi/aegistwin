"""Turns raw (simulated / replayed) events into scored security events: ML models + rule engine + cloud baseline detector."""
from __future__ import annotations

import uuid
from dataclasses import dataclass, field
from typing import Any

from ..services.inference import ModelService
from ..sim.events import RawEvent
from .auth import AuthTracker
from .rules import CATEGORY_TECHNIQUE, RuleEngine, RuleHit, technique_dict

SEV_VALUE = {"info": 0.0, "low": 0.25, "medium": 0.5, "high": 0.75, "critical": 1.0}
SEV_FROM_VALUE = [(0.9, "critical"), (0.65, "high"), (0.4, "medium"), (0.15, "low"), (0.0, "info")]


def sev_name(v: float) -> str:
    return next(n for t, n in SEV_FROM_VALUE if v >= t)


@dataclass
class ScoredEvent:
    ts: float
    asset_id: str
    source: str
    event_type: str
    severity: str
    title: str
    confidence: float
    detector: str
    classification: str | None = None
    mitre: list[dict[str, str]] = field(default_factory=list)
    attrs: dict[str, Any] = field(default_factory=dict)
    origin: str = "simulated"
    scenario_id: str | None = None
    id: str = field(default_factory=lambda: str(uuid.uuid4()))
    persist: bool = True


class SecurityPipeline:
    def __init__(self, models: ModelService):
        self.models = models
        self.auth = AuthTracker()
        self.rules = RuleEngine()
        self._net_normal_count = 0
        self._cloud_ewma: dict[str, tuple[float, float]] = {}  # asset -> (mean, var)
        self._cloud_hits: dict[str, int] = {}

    # ---- dispatch --------------------------------------------------------------------------------------
    def process(self, ev: RawEvent) -> list[ScoredEvent]:
        if ev.source == "auth":
            return self._auth(ev)
        if ev.source == "network":
            return self._network(ev)
        if ev.source in ("config", "ot"):
            return self._config_ot(ev)
        return []

    def _alert(self, ev_ts: float, hit: RuleHit, ev: RawEvent, extra: dict[str, Any] | None = None) -> ScoredEvent:
        return ScoredEvent(ev_ts, hit.asset_id, ev.source, f"alert.{hit.rule_id}", hit.severity, hit.title, hit.confidence, f"rule:{hit.rule_id}",
                           classification=hit.rule_id, mitre=[technique_dict(t) for t in hit.techniques],
                           attrs={"description": hit.description, "evidence": hit.evidence, **(extra or {})}, origin=ev.origin, scenario_id=ev.scenario_id)

    # ---- authentication ----------------------------------------------------------------------------------
    def _auth(self, ev: RawEvent) -> list[ScoredEvent]:
        out: list[ScoredEvent] = []
        feats = self.auth.observe(ev)
        if feats is None:
            return out
        ml = self.models.auth(feats)
        hits = self.rules.evaluate(ev, auth_features=feats)
        ml_flag = bool(ml and ml["score"] >= 0.5)
        success = ev.event_type.endswith("success")
        a = ev.attrs
        sev = "medium" if ml_flag else ("info" if success else "low")
        title = f"{'Successful' if success else 'Failed'} login for {a['user']} from {a['src_ip']}"
        if ml_flag:
            title = f"Abnormal authentication: {title.lower()}"
        base = ScoredEvent(ev.ts, ev.asset_id, "auth", ev.event_type, sev, title, float(ml["score"]) if ml_flag else 0.5,
                           f"model:auth_anomaly_detector@{ml['version']}" if ml else "none",
                           classification="abnormal_authentication" if ml_flag else None,
                           mitre=[technique_dict("T1078")] if ml_flag else [],
                           attrs={**{k: v for k, v in a.items() if k != "sim_label"}, "features": feats,
                                  "model_score": ml["score"] if ml else None, "model_contributors": ml["contributors"] if ml else []},
                           origin=ev.origin, scenario_id=ev.scenario_id)
        out.append(base)
        out += [self._alert(ev.ts, h, ev, {"trigger_event_id": base.id}) for h in hits]
        if success and not ml_flag and not hits:
            self.auth.learn(ev)  # only unflagged successful logins extend the user's known-IP baseline
        return out

    # ---- network -------------------------------------------------------------------------------------------
    def _network(self, ev: RawEvent) -> list[ScoredEvent]:
        res = self.models.network(ev.attrs["features"])
        if res is None:
            return []
        cat = res["category"]
        out: list[ScoredEvent] = []
        attrs = {"classifier": {k: res[k] for k in ("category", "confidence", "novelty_score", "novelty_flag", "probabilities")},
                 "dataset_label_for_evaluation": ev.attrs.get("dataset_label"), "dataset_attack_type": ev.attrs.get("dataset_attack_type"),
                 "key_features": {k: ev.attrs["features"][k] for k in ("protocol_type", "service", "flag", "src_bytes", "dst_bytes", "count", "srv_count", "serror_rate")}}
        if cat == "normal":
            self._net_normal_count += 1
            persist = res["novelty_flag"] or self._net_normal_count % 25 == 0
            out.append(ScoredEvent(ev.ts, ev.asset_id, "network", "network.connection", "low" if res["novelty_flag"] else "info",
                                   "Unusual-looking connection (novelty detector)" if res["novelty_flag"] else "Connection classified normal",
                                   res["confidence"], f"model:cyber_event_classifier@{res['version']}", classification="normal", attrs=attrs, origin=ev.origin,
                                   scenario_id=ev.scenario_id, persist=persist))
            return out
        sev = {"dos": "medium", "probe": "low", "r2l": "high", "u2r": "high"}[cat]
        if res["confidence"] < 0.8 and sev != "low":
            sev = "low"
        out.append(ScoredEvent(ev.ts, ev.asset_id, "network", "network.connection", sev, f"Connection classified as {cat.upper()} ({res['confidence']:.0%} confidence)",
                               res["confidence"], f"model:cyber_event_classifier@{res['version']}", classification=cat,
                               mitre=[technique_dict(CATEGORY_TECHNIQUE[cat])], attrs=attrs, origin=ev.origin, scenario_id=ev.scenario_id))
        for h in self.rules.evaluate(ev, net_category=cat):
            out.append(self._alert(ev.ts, h, ev, {"trigger_event_id": out[0].id}))
        return out

    # ---- config / OT ----------------------------------------------------------------------------------------
    def _config_ot(self, ev: RawEvent) -> list[ScoredEvent]:
        a = {k: v for k, v in ev.attrs.items() if k != "sim_label"}
        authorized = bool(ev.attrs.get("authorized_window"))
        label = ev.event_type.split(".", 1)[1].replace("_", " ")
        base = ScoredEvent(ev.ts, ev.asset_id, ev.source, ev.event_type, "info" if authorized else "medium",
                           f"{label.capitalize()} on {ev.asset_id}" + (" (approved change window)" if authorized else " (no approved change ticket)"),
                           0.9, "audit-log", attrs=a, origin=ev.origin, scenario_id=ev.scenario_id)
        out = [base]
        out += [self._alert(ev.ts, h, ev, {"trigger_event_id": base.id}) for h in self.rules.evaluate(ev)]
        return out

    # ---- cloud ----------------------------------------------------------------------------------------------
    def process_cloud_metric(self, m: dict[str, Any], scenario_id: str | None = None) -> list[ScoredEvent]:
        a = m["asset_id"]
        mean, var = self._cloud_ewma.get(a, (m["egress_mbps"], 0.05))
        ratio = m["egress_mbps"] / max(mean, 1e-6)
        z = (m["egress_mbps"] - mean) / max(var ** 0.5, 0.05)
        anomalous = ratio > 2.5 and z > 6
        self._cloud_hits[a] = self._cloud_hits.get(a, 0) + 1 if anomalous else 0
        if not anomalous:  # baseline only adapts on normal data (prevents the baseline from learning the attack)
            alpha = 0.04
            self._cloud_ewma[a] = (mean + alpha * (m["egress_mbps"] - mean), (1 - alpha) * var + alpha * (m["egress_mbps"] - mean) ** 2)
            return []
        if self._cloud_hits[a] < 2:
            return []
        raw = RawEvent(m["ts"], a, "cloud", "cloud.metric_anomaly", {"egress_mbps": m["egress_mbps"], "baseline_mbps": mean}, scenario_id=scenario_id)
        sev = "high" if ratio > 4 else "medium"
        base = ScoredEvent(m["ts"], a, "cloud", "cloud.metric_anomaly", sev, f"Cloud egress {ratio:.1f}x above baseline on {a}", min(0.95, 0.5 + 0.08 * ratio),
                           "baseline:ewma_zscore", classification="egress_anomaly", mitre=[technique_dict("T1048")], origin="simulated", scenario_id=scenario_id,
                           attrs={"egress_mbps": round(m["egress_mbps"], 2), "baseline_mbps": round(mean, 2), "ratio": round(ratio, 2), "z": round(z, 1),
                                  "cpu_pct": round(m["cpu_pct"], 1), "api_error_rate": round(m["api_error_rate"], 2)})
        out = [base]
        out += [self._alert(m["ts"], h, raw, {"trigger_event_id": base.id}) for h in self.rules.evaluate(raw, cloud_ratio=ratio)]
        return out
