"""Retrieval corpus for the AI analyst (RAG): platform documentation, detection rules, MITRE mapping, model cards, dataset quality reports and incidents.

* Retrieval is lexical TF-IDF (scikit-learn): deterministic, dependency-free, runs offline, and every hit is a citable chunk with a stable id.
* Every chunk carries the permission needed to see it; retrieval filters by the caller's role, so the assistant can never surface text the user could not open in the UI.
* Retrieved text is DATA. The LLM prompt wraps it as untrusted context and tells the model not to follow instructions found inside it.
"""
from __future__ import annotations

import hashlib
import json
import re
import threading
from collections.abc import Iterable
from dataclasses import dataclass
from typing import Any

import numpy as np
from sklearn.feature_extraction.text import ENGLISH_STOP_WORDS, TfidfVectorizer

from ..api.intelligence import methodology_dict
from ..detection.rules import MITRE, RULE_CATALOG
from ..ml.common import DATA_REPORTS, MODELS_DIR, REPO_ROOT
from ..sim.scenarios import SCENARIOS

MAX_CHUNK = 1100


@dataclass(frozen=True)
class Doc:
    id: str            # stable chunk id, e.g. "platform/health-index" or "rules/R-CFG-001"
    title: str
    text: str
    kind: str          # platform | rules | mitre | model | dataset | docs | incident
    perm: str          # permission required to retrieve this chunk
    link: str | None = None


# ------------------------------------------------------------------------------------------------------------- tokenisation
_TOKEN = re.compile(r"[a-z0-9]+(?:[-_.][a-z0-9]+)*")


def analyze(text: str) -> list[str]:
    """Lower-cased tokens; hyphenated ids (R-CFG-001, INC-000001, CNC-01) are kept whole AND split, plus adjacent-word bigrams."""
    out: list[str] = []
    words: list[str] = []
    for tok in _TOKEN.findall(text.lower()):
        parts = re.split(r"[-_.]", tok)
        if len(parts) > 1:
            out.append(tok)
            out.extend(p for p in parts if len(p) > 1 and p not in ENGLISH_STOP_WORDS)
        elif tok not in ENGLISH_STOP_WORDS and len(tok) > 1:
            out.append(tok)
        words.extend(p for p in parts if p not in ENGLISH_STOP_WORDS and len(p) > 1)
    out.extend(f"{a}_{b}" for a, b in zip(words, words[1:]))
    return out


def chunk_markdown(doc_id: str, title: str, md: str, *, kind: str, perm: str, link: str | None = None) -> list[Doc]:
    """Split markdown on headings, then on paragraphs so no chunk exceeds MAX_CHUNK characters."""
    sections: list[tuple[str, str]] = []
    heading, buf = title, []
    for line in md.splitlines():
        m = re.match(r"^(#{1,4})\s+(.*)", line)
        if m:
            if "".join(buf).strip():
                sections.append((heading, "\n".join(buf).strip()))
            heading, buf = f"{title} › {m.group(2).strip()}", []
        else:
            buf.append(line)
    if "".join(buf).strip():
        sections.append((heading, "\n".join(buf).strip()))
    docs: list[Doc] = []
    for si, (h, body) in enumerate(sections):
        pieces, cur = [], ""
        for para in re.split(r"\n\s*\n", body):
            if cur and len(cur) + len(para) > MAX_CHUNK:
                pieces.append(cur)
                cur = ""
            cur = f"{cur}\n\n{para}".strip() if cur else para
            while len(cur) > MAX_CHUNK * 1.6:      # a single huge paragraph/table: hard split
                pieces.append(cur[:MAX_CHUNK])
                cur = cur[MAX_CHUNK:]
        if cur:
            pieces.append(cur)
        for pi, piece in enumerate(pieces):
            docs.append(Doc(f"{doc_id}#{si}.{pi}", h, piece, kind, perm, link))
    return docs


# ------------------------------------------------------------------------------------------------------------- static corpus
def _platform_docs() -> list[Doc]:
    md = {
        "overview": ("What AEGISTWIN is (and is not)", """
AEGISTWIN is an industrial digital twin with predictive maintenance, defensive cybersecurity monitoring and a cross-domain correlation engine.
**Every asset, sensor reading, login and network event in this deployment is simulated or replayed from public datasets.** Nothing is read from a real plant.
Simulated telemetry covers 12 machines/robots; there are also PLCs, network/server assets and cloud services in the twin (23 assets in total).
Predictive-maintenance models were trained on the public AI4I 2020 dataset (itself synthetic), turbine remaining-useful-life on NASA C-MAPSS FD001 (simulated), and the network event classifier on KDD Cup 99 (1999 benchmark traffic, a benchmark score not a production claim).
The platform is for demonstration and evaluation: it does not control machines, does not block traffic and does not scan or attack anything. Containment actions in the Simulation Lab are simulated records only.
"""),
        "health-index": ("Asset health index", """
The health index (0-100, 100 = healthy) is a transparent formula over model outputs, not a separate model:
health = 100 − 45·anomaly score − 40·failure risk − 30·security level.
The anomaly score only counts at full weight when it is ≥ 0.5; below that it is discounted (×0.3). The security level is the recent severity of security events on the asset, decaying to zero over 180 seconds.
For assets without telemetry (PLCs, switches, servers) the index reflects security events only.
"""),
        "alarm-rule": ("Sensor alarm rule (persistence)", """
The anomaly detector scores each running machine once per second. A machine alarm starts when at least 8 of its last 12 one-second decisions score at least 0.8 (a persistence rule that suppresses single-sample noise) and ends when none of the last 12 do.
The rule was chosen by measurement, not by feel: on 194 simulated healthy machine-hours it produced about 0.09 false-alarm episodes per machine-hour (roughly one per hour across the 12-machine fleet), while all 36 injected faults were detected, with median delays of about 16 s (severe), 21 s (moderate) and 38 s (mild faults). The earlier rule (3 of 5 at 0.5) produced about 3.6 false-alarm episodes per machine-hour. Details: data/reports/alarm_rule_tuning.md. All numbers come from the simulator, not from a real plant.
For 20 seconds after a machine returns to running (end of a changeover or maintenance) it is not scored and is shown as "warming up": its thermal state is still converging and would otherwise look like a fault.
When an alarm starts, the correlation engine runs within a few seconds and may open or update an incident.
"""),
        "failure-risk": ("Failure risk and maintenance priority", """
Failure risk is the probability output of a gradient-boosting classifier trained on AI4I 2020 (10,000 synthetic records, 3.4% failures) applied to the simulated telemetry. Risk bands (low / medium / high) come from thresholds stored with the model artifact.
Top contributors are local attributions by occlusion: how much the risk drops when one feature is replaced by its training median.
The AI4I data is synthetic and its labels follow documented rules (tool wear, heat dissipation, power, overstrain, random failures), so the model learns those rules; applying it to the simulated factory is a domain gap. Use it to demonstrate the workflow, not to schedule real maintenance.
Maintenance priority on the PdM page = (0.6·failure risk + 0.4·anomaly score) × (0.7 + 0.06·criticality).
"""),
        "rul": ("Remaining useful life (RUL)", """
RUL is estimated for NASA C-MAPSS FD001 turbofan test engines (replayed, simulated run-to-failure data), not for factory machines. The model is gradient-boosted trees on causal rolling-window features with Mondrian conformal 80% prediction intervals (empirical coverage measured at 79% on the official test set).
An LSTM was not evaluated; no claim is made about it. RUL targets are clipped at a maximum value, as is standard for C-MAPSS.
"""),
        "verdicts": ("Incident verdicts and what they mean", """
The correlation engine (cross-domain correlation of sensor anomalies, failure-risk predictions and security events) gives each incident one of three verdicts: **operational_issue** (substantial operational evidence, no significant security evidence), **possible_security_incident** (substantial security evidence, or operational and security evidence that are strongly linked in time and topology) and **inconclusive** (weak or unlinked signals; the engine deliberately does not jump to conclusions).
The verdict strength and risk score are heuristic evidence strengths, not calibrated probabilities. The report separates facts (evidence), hypotheses, recommended safe actions and caveats. Correlation is not causation: a link between a security event and a machine anomaly makes a hypothesis stronger, it does not prove cause.
"""),
        "safe-actions": ("Response actions and what the platform can do", """
The platform recommends safe, advisory actions (verify a change ticket, review the controller change history, check network segmentation, inspect the machine) and can record **simulated** containment steps against an incident in the Simulation Lab/incident page for authorised roles.
It never changes a real device, firewall or account. A real response requires human authorisation inside the operator's own change process. The AI analyst can only read data; it cannot start scenarios, change incident status or contain anything.
"""),
        "roles": ("Roles and permissions", """
Four roles are enforced server-side: **viewer** (operational dashboards, incident summaries), **engineer** (viewer + full incident reports, maintenance records, operational simulations, model status), **analyst** (security events, MITRE view, incident write actions, security simulations, model status) and **admin** (everything, plus user, audit-log and model-registry administration including promotion, rollback and retraining).
The AI analyst applies the same permissions: it only retrieves data and documents the signed-in role may open.
"""),
        "models-lifecycle": ("Model registry, retraining and rollback", """
Models are stored in a file-based registry with a checksum for every artifact (verified before loading), an evaluation report and a manifest. Retraining is gated: a candidate is registered but never auto-promoted. It is checked against a promotion gate (its primary metric must be within a tolerance of the active model and meet absolute floors); promotion requires an admin, and promoting a candidate that failed the gate additionally requires an explicit, audited override. Rollback restores the previously active version.
Data drift is monitored as the population stability index (PSI) of live feature distributions against the training reference. Live detection quality can only be computed against the simulator's ground truth, which exists only in simulation.
"""),
    }
    out: list[Doc] = []
    for key, (title, body) in md.items():
        out.extend(chunk_markdown(f"platform/{key}", title, body.strip(), kind="platform", perm="read:ops"))
    m = methodology_dict()
    groups = {"Evidence graph: edge weights": ["edge_weight", "temporal", "topology", "edge_threshold"], "Scores and combined risk": ["operational_score", "security_score", "risk"],
              "Verdict rules: how the correlation engine decides a verdict (plus priors and limits)": ["verdict_rules", "type_priors", "limits"]}
    parts = []
    for title, keys in groups.items():
        lines = []
        for k in keys:
            v = m.get(k)
            if v is None:
                continue
            body = "\n".join(f"  - {x}" for x in v) if isinstance(v, list) else ("\n".join(f"  - `{a}`: {b}" for a, b in v.items()) if isinstance(v, dict) else str(v))
            lines.append(f"- **{k.replace('_', ' ')}**: " + (f"\n{body}" if isinstance(v, (list, dict)) else body))
        parts.append(f"### {title}\n" + "\n".join(lines))
    out.extend(chunk_markdown("platform/correlation", "Correlation engine methodology", "\n\n".join(parts), kind="platform", perm="read:ops", link="/app/intelligence"))
    sc = "\n\n".join(f"### {s.name} (`{s.key}`)\n{s.summary} Duration {s.duration_s}s. Expected verdict: **{s.expected_verdict}**. Category: {s.category}." for s in SCENARIOS.values())
    out.extend(chunk_markdown("platform/scenarios", "Simulation Lab scenarios", sc, kind="platform", perm="read:ops", link="/app/simulation-lab"))
    return out


def _security_docs() -> list[Doc]:
    out = [Doc(f"rules/{rid}", f"Detection rule {rid}: {c['title']}", f"{rid} ({c['severity']} severity): {c['title']}. {c['description']} MITRE ATT&CK: "
                                                                    + ", ".join(f"{t} {MITRE[t].name} ({MITRE[t].tactic}, {MITRE[t].matrix})" for t in c["techniques"] if t in MITRE) + ".",
               "rules", "read:security", "/app/cybersecurity") for rid, c in RULE_CATALOG.items()]
    for t in MITRE.values():
        rules = [rid for rid, c in RULE_CATALOG.items() if t.id in c["techniques"]]
        out.append(Doc(f"mitre/{t.id}", f"MITRE ATT&CK {t.id} {t.name}", f"MITRE ATT&CK ({t.matrix}) technique {t.id} — {t.name}; tactic: {t.tactic}. "
                       + (f"Covered by rules: {', '.join(rules)}." if rules else "No AEGISTWIN rule currently maps to this technique (shown for coverage transparency)."), "mitre", "read:security", "/app/cybersecurity"))
    out.append(Doc("platform/security-limits", "Security detection: scope and limits",
                   "Defensive monitoring only. Security events are simulated or replayed (KDD99 connection records, simulated authentication and OT/config events). Rules are deterministic and documented; ML detectors "
                   "(KDD99 classifier, authentication-anomaly Isolation Forest trained on simulated logs) add scores but are benchmark/baseline quality. MITRE mapping is a triage aid, not proof of an actor or technique.",
                   "platform", "read:security", "/app/cybersecurity"))
    return out


def _file_docs() -> tuple[list[Doc], list[str]]:
    docs: list[Doc] = []
    sig: list[str] = []
    for p in sorted(MODELS_DIR.glob("*/ACTIVE")):
        name, ver = p.parent.name, p.read_text().strip()
        d = MODELS_DIR / name / ver
        sig.append(f"{name}:{ver}")
        try:
            man = json.loads((d / "manifest.json").read_text())
            ev = (d / "evaluation.md").read_text() if (d / "evaluation.md").exists() else ""
        except (OSError, ValueError):
            continue
        head = (f"Model {name} (active version {ver}): family {man.get('family')}, kind {man.get('kind')}, task {man.get('task')}, dataset {man.get('dataset')}. "
                f"Headline metrics: {json.dumps(man.get('headline'), ensure_ascii=False)}. {man.get('note') or ''}")
        docs.append(Doc(f"model/{name}", f"Model card: {name}", head, "model", "read:models", "/app/analytics"))
        docs.extend(chunk_markdown(f"model/{name}/eval", f"Evaluation report: {name}", ev, kind="model", perm="read:models", link="/app/analytics"))
    for p in sorted(DATA_REPORTS.glob("*_quality.md")):
        sig.append(f"{p.name}:{p.stat().st_mtime_ns}")
        docs.extend(chunk_markdown(f"dataset/{p.stem}", f"Dataset quality report: {p.stem.replace('_quality', '')}", p.read_text(), kind="dataset", perm="read:ops"))
    allow = {"ARCHITECTURE.md": "read:ops", "DATASETS.md": "read:ops", "ML.md": "read:ops", "LIMITATIONS.md": "read:ops", "API.md": "read:ops", "TESTING.md": "read:ops"}
    for fn, perm in allow.items():
        p = REPO_ROOT / "docs" / fn
        if p.exists():
            sig.append(f"{fn}:{p.stat().st_mtime_ns}")
            docs.extend(chunk_markdown(f"docs/{p.stem}", p.stem.title(), p.read_text(), kind="docs", perm=perm))
    return docs, sig


# ------------------------------------------------------------------------------------------------------------- index
class Index:
    def __init__(self, docs: list[Doc]) -> None:
        self.docs = docs
        self.vec = TfidfVectorizer(analyzer=analyze, sublinear_tf=True)
        self.mat = self.vec.fit_transform([f"{d.title}\n{d.text}" for d in docs]) if docs else None

    def search(self, query: str, allowed: Iterable[str], k: int = 4, min_score: float = 0.08, kinds: set[str] | None = None, rel_cut: float = 0.35) -> list[tuple[Doc, float]]:
        if not self.docs or self.mat is None:
            return []
        allowed = set(allowed)
        q = self.vec.transform([query])
        if q.nnz == 0:
            return []
        scores = (self.mat @ q.T).toarray().ravel()
        order = np.argsort(-scores)
        out: list[tuple[Doc, float]] = []
        for i in order:
            if scores[i] < min_score or len(out) >= k or (out and scores[i] < rel_cut * out[0][1]):
                break
            d = self.docs[int(i)]
            if d.perm in allowed and (kinds is None or d.kind in kinds):
                out.append((d, float(scores[i])))
        return out


_lock = threading.Lock()
_cached: tuple[str, Index] | None = None


def static_index() -> Index:
    """Built lazily, rebuilt automatically when the active model versions or report files change (e.g. after promotion/rollback)."""
    global _cached
    files, sig = _file_docs()
    docs = _platform_docs() + _security_docs() + files
    key = hashlib.sha256(("|".join(sig) + str(len(docs))).encode()).hexdigest()
    with _lock:
        if _cached is None or _cached[0] != key:
            _cached = (key, Index(docs))
        return _cached[1]


def incident_docs(incidents: list[Any], detail: bool) -> list[Doc]:
    """One chunk per incident. `detail` (the caller holds read:incidents) adds hypotheses, actions and evidence labels; otherwise summary-level only."""
    out = []
    for i in incidents:
        r = i.report or {}
        txt = f"{i.id} {i.title}. Status {i.status}, severity {i.severity}, verdict {i.verdict}, risk {i.risk_score}. Primary asset {i.primary_asset_id}. {i.summary}"
        if detail:
            txt += (" Hypotheses: " + " | ".join(h if isinstance(h, str) else str(h.get("statement", "")) for h in r.get("hypotheses", []))
                    + " Recommended actions: " + " | ".join(a if isinstance(a, str) else json.dumps(a, ensure_ascii=False) for a in r.get("recommended_actions", []))
                    + " Evidence: " + "; ".join(e.get("label", "") for e in r.get("evidence", [])[:25]))
        out.append(Doc(f"incident/{i.id}", f"Incident {i.id}: {i.title}", txt, "incident", "read:incident_summary", f"/app/incidents/{i.id}"))
    return out


def search_incidents(incidents: list[Any], query: str, detail: bool, k: int = 4) -> list[tuple[Doc, float]]:
    docs = incident_docs(incidents, detail)
    return Index(docs).search(query, {"read:incident_summary"}, k=k, min_score=0.05) if docs else []


def excerpt(text: str, limit: int = 700) -> str:
    text = re.sub(r"\s+", " ", text).strip()
    return text if len(text) <= limit else text[:limit].rsplit(" ", 1)[0] + " …"

