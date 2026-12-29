"""Deterministic, rules-based analyst: used when no LLM is configured or the LLM path is unavailable.

It is NOT a language model. A keyword router picks which of the same read-only tools to call, then fixed templates turn the results into an answer with the
same structure the LLM is asked to follow (Facts / Hypotheses / Suggested next steps / Limits) and the same citations. Hypotheses are never invented here:
they come only from the correlation engine's own incident narrative or from documented model outputs. The API always labels these answers "rules-based".
"""
from __future__ import annotations

import re
from dataclasses import dataclass, field
from typing import Any

from ..core.permissions import can
from ..sim.topology import ASSET_BY_ID
from .tools import ToolContext, run_tool

LIMIT_SIM = "All data here is simulated or replayed from public datasets; scores are heuristic estimates, not calibrated probabilities, and nothing was changed or executed."


@dataclass
class Ents:
    assets: list[str] = field(default_factory=list)
    incidents: list[str] = field(default_factory=list)
    unit: int | None = None


def _norm(s: str) -> str:
    return re.sub(r"[\s_]+", "-", s.strip().lower())


def extract(msg: str, page: str | None) -> Ents:
    e = Ents()
    low = msg.lower()
    for aid in ASSET_BY_ID:
        pre, _, num = aid.lower().rpartition("-")
        pat = re.escape(pre).replace(r"\-", r"[-_ ]?") + r"[-_ ]?0*" + str(int(num)) if num.isdigit() else re.escape(aid.lower())
        if re.search(r"(?<![a-z0-9])" + pat + r"(?![a-z0-9])", low):
            e.assets.append(aid)
    e.incidents = [f"INC-{int(n):06d}" for n in re.findall(r"\binc[-_ ]?(\d{1,})\b", low)]
    m = re.search(r"\b(?:engine|unit|turbofan)\s*#?(\d{1,3})\b", low)
    e.unit = int(m.group(1)) if m else None
    if page and not e.assets and not e.incidents and re.search(r"\b(this|here|it|current|selected)\b", low):
        pm = re.search(r"/app/machines/([A-Za-z0-9_.\-]+)", page)
        if pm and pm.group(1).upper() in ASSET_BY_ID:
            e.assets.append(pm.group(1).upper())
        im = re.search(r"/app/incidents/(INC-\d+)", page, re.I)
        if im:
            e.incidents.append(im.group(1).upper())
    return e


def _has(low: str, *stems: str) -> bool:
    return any(re.search(r"\b" + s, low) for s in stems)


def _s(d: dict[str, Any]) -> str:
    return f" [{d['source_id']}]" if d.get("source_id") else ""


def _fmt(x: Any, nd: int = 2) -> str:
    return f"{x:.{nd}f}" if isinstance(x, (int, float)) and not isinstance(x, bool) else ("n/a" if x is None else str(x))


def sections(facts: list[str], hyps: list[str], steps: list[str], limits: list[str]) -> str:
    out = []
    for title, items, empty in (("Facts", facts, None), ("Hypotheses (not confirmed)", hyps, "None: the live data does not call for one."),
                                ("Suggested next steps (advisory; nothing was executed)", steps, None), ("Limits", limits, None)):
        if items:
            out.append(f"**{title}**\n" + "\n".join(f"- {i}" for i in items))
        elif empty:
            out.append(f"**{title}**\n- {empty}")
    return "\n\n".join(out)


async def _call(ctx: ToolContext, name: str, args: dict[str, Any], limits: list[str]) -> dict[str, Any] | None:
    out, err = await run_tool(ctx, name, args)
    if err:
        msg = out.get("message") or out.get("error") or "unavailable"
        limits.append(f"Could not use `{name}`: {msg}")
        return None
    return out


# ------------------------------------------------------------------------------------------------------------- intents
async def i_overview(ctx: ToolContext, e: Ents, low: str) -> str:
    limits, facts, hyps, steps = [], [], [], []
    ov = await _call(ctx, "get_overview", {}, limits)
    if ov:
        a = ov["assets"]
        facts.append(f"{a['machines_and_robots']} machines/robots are monitored across {a['total']} assets; " + (f"in alarm now: {', '.join(a['machines_in_alarm'])}." if a["machines_in_alarm"] else "none is in alarm.") + _s(ov))
        if a["lowest_health"]:
            facts.append("Lowest health index: " + "; ".join(f"{x['id']} {_fmt(x['health'], 1)} (failure risk {_fmt(x['failure_risk'])} {x['risk_band'] or ''}, anomaly {_fmt(x['anomaly_score'])})" for x in a["lowest_health"][:3]) + _s(ov))
        if a["security_attention"]:
            facts.append("Assets with a raised security level: " + ", ".join(f"{x['id']} ({_fmt(x['security_level'])})" for x in a["security_attention"]) + _s(ov))
        inc = ov.get("incidents")
        if inc is not None:
            sev = ", ".join(f"{n} {s}" for s, n in sorted(inc["open_by_severity"].items())) or "none"
            facts.append(f"Open incidents: {inc['open_total']} ({sev})." + _s(ov))
            for i in inc["latest"][:2]:
                facts.append(f"Latest: {i['id']} '{i['title']}': {i['severity']}, verdict {i['verdict']}, status {i['status']}.")
        if a["machines_in_alarm"]:
            hyps.append("An active alarm can be a developing fault or a false alarm; on healthy simulated data the alarm rule still produced about 0.09 false-alarm episodes per machine-hour (about one per hour across the 12-machine fleet), so check the asset before concluding.")
            steps.append(f"Ask me about {a['machines_in_alarm'][0]} (or open it in the Digital Twin) to see which sensors deviate.")
        if inc and inc["latest"]:
            steps.append(f"Ask me to explain {inc['latest'][0]['id']}.")
    limits.append(LIMIT_SIM)
    return sections(facts, hyps, steps, limits)


async def i_asset(ctx: ToolContext, e: Ents, low: str) -> str:
    limits, facts, hyps, steps = [], [], [], []
    for aid in e.assets[:2]:
        d = await _call(ctx, "get_asset", {"asset_id": aid}, limits)
        if not d:
            continue
        r = d.get("reading") or {}
        facts.append(f"{aid} ({d['name']}, zone {d['zone']}): health index {_fmt(d['health']['score'], 1)} ({d['health']['basis']})." + _s(d))
        if r:
            rated = d.get("rated") or {}
            facts.append(f"Latest reading: temperature {_fmt(r.get('temperature_c'), 1)} °C, vibration {_fmt(r.get('vibration_mms'))} mm/s, pressure {_fmt(r.get('pressure_bar'))} bar, {_fmt(r.get('rpm'), 0)} rpm, "
                         f"energy {_fmt(r.get('energy_kw'))} kW, tool wear {_fmt(r.get('tool_wear_min'), 0)} min" + (f"; rated vibration {_fmt(rated.get('rated_vibration_mms'))} mm/s" if rated.get("rated_vibration_mms") else "") + ".")
        facts.append(f"Anomaly score {_fmt(d['anomaly_score'])}; alarm {'ACTIVE' if d['alarm'] else 'not active'}. Failure risk {_fmt(d['failure_risk'])} (band {d['risk_band']}).")
        ex = d.get("anomaly_explanation") or {}
        material = d["alarm"] or (d["anomaly_score"] or 0) >= 0.3
        if ex.get("contributing_features") and material:
            facts.append("Most deviating features: " + ", ".join(f"{c['feature']} ({c['direction']}, z={_fmt(c['robust_z'], 1)})" for c in ex["contributing_features"][:3]) + ".")
        elif r and not material:
            facts.append("No sensor deviates materially from its learned baseline (the largest deviations are within normal noise).")
        if ex.get("pattern_hint") and material:
            hyps.append(f"The deviation pattern resembles '{ex['pattern_hint']}' (similarity {_fmt(ex.get('pattern_similarity'))}). This is a signature match against simulated fault physics, not a diagnosis.")
        if d.get("top_risk_contributors"):
            facts.append("Top failure-risk contributors: " + ", ".join(f"{c['feature']}={_fmt(c['value'], 1)} ({c['direction']})" for c in d["top_risk_contributors"][:3]) + ".")
        if d.get("maintenance"):
            m = d["maintenance"][0]
            facts.append(f"Latest maintenance record: {m['kind']} ({m['status']}).")
        for i in d.get("incidents", [])[:2]:
            facts.append(f"Linked incident {i['id']}: {i['title']} (verdict {i['verdict']}, status {i['status']}).")
        if d["alarm"]:
            steps.append(f"Inspect {aid} at the next safe stop (read-only observation first) and compare its trend with the 24 h baseline in the Digital Twin.")
        if d["risk_band"] == "high":
            steps.append(f"Consider scheduling an inspection for {aid}; failure risk is in the high band (model estimate on simulated data).")
        t = await _call(ctx, "get_telemetry_summary", {"asset_id": aid, "minutes": 10}, limits) if ASSET_BY_ID[aid].is_machine else None
        if t:
            drift = [(k, v) for k, v in t["sensors"].items() if v["change_pct_first_to_second_half"] is not None and abs(v["change_pct_first_to_second_half"]) >= 5 and k != "tool_wear_min"]
            if drift:
                facts.append("Sensor change over the last 10 min (first → second half): " + ", ".join(f"{k} {v['change_pct_first_to_second_half']:+.1f}%" for k, v in drift[:4]) + _s(t))
    limits.append(LIMIT_SIM)
    return sections(facts, hyps, steps, limits)


async def i_incident(ctx: ToolContext, e: Ents, low: str) -> str:
    limits, facts, hyps, steps = [], [], [], []
    iid = e.incidents[0] if e.incidents else None
    if not iid:
        lst = await _call(ctx, "list_incidents", {"open_only": True, "limit": 5}, limits)
        if not lst or not lst["incidents"]:
            lst = await _call(ctx, "list_incidents", {"limit": 5}, limits)
        if not lst or not lst["incidents"]:
            return sections(["There are no incidents recorded yet."], [], ["Run a scenario in the Simulation Lab (analyst or engineer role) to see detection and correlation work end to end."], limits + [LIMIT_SIM])
        iid = max(lst["incidents"], key=lambda i: i["risk_score"])["id"]
        facts.append(f"No incident id was given, so this is the highest-risk recent one: {iid}.")
    if not can(ctx.user.role, "read:incidents"):
        lst = await _call(ctx, "list_incidents", {"limit": 10}, limits)
        inc = next((i for i in (lst or {}).get("incidents", []) if i["id"] == iid), None)
        if inc:
            facts.append(f"{inc['id']} '{inc['title']}': severity {inc['severity']}, verdict {inc['verdict']}, status {inc['status']}, risk {inc['risk_score']}." + _s(inc))
            facts.append(inc["summary"])
        limits.append(f"Your role ({ctx.user.role}) can see incident summaries only; evidence, hypotheses and recommended actions need the engineer, analyst or admin role.")
        return sections(facts, hyps, steps, limits + [LIMIT_SIM])
    d = await _call(ctx, "get_incident", {"incident_id": iid}, limits)
    if not d:
        return sections(facts, hyps, steps, limits + [LIMIT_SIM])
    facts.append(f"{d['id']} '{d['title']}': severity {d['severity']}, risk {d['risk_score']}/100, status {d['status']}, verdict **{d['verdict']}** by rule {d.get('verdict_rule')}." + _s(d))
    sc = d.get("scores") or {}
    facts.append(f"Scores: operational {_fmt(sc.get('operational'))}, security {_fmt(sc.get('security'))}, cross-domain link {_fmt(sc.get('link_strength'))} ({d.get('verdict_strength_note') or 'heuristic'}).")
    ev = d.get("evidence", [])
    by_dom = {k: sum(1 for x in ev if x["domain"] == k) for k in ("operational", "security")}
    facts.append(f"Evidence: {by_dom['operational']} operational and {by_dom['security']} security items ({d['n_evidence_total']} total). Strongest: " +
                 "; ".join(f"{x['label']} (sev {_fmt(x['severity'])}, conf {_fmt(x['confidence'])})" for x in sorted(ev, key=lambda x: -x["severity"] * x["confidence"])[:3]) + ".")
    for h in d.get("hypotheses", [])[:3]:
        hyps.append(f"{h['statement']}: plausibility {h.get('plausibility')}. Supporting: {'; '.join(h.get('supporting_evidence', [])[:2])}. Against: {'; '.join(h.get('evidence_against', [])[:1])}.")
    steps.extend(d.get("recommended_actions", [])[:4])
    limits.extend(d.get("caveats", [])[:3])
    if d["status"] in ("open", "investigating"):
        steps.append("Record your findings on the incident page (analyst/admin) once you have verified the evidence.")
    return sections(facts, hyps, steps, limits)


async def i_security(ctx: ToolContext, e: Ents, low: str) -> str:
    limits, facts, hyps, steps = [], [], [], []
    mins = 60
    m = re.search(r"(\d+)\s*(hour|hr|h|day|min)", low)
    if m:
        n, u = int(m.group(1)), m.group(2)
        mins = max(5, min(1440, n * (1440 if u == "day" else 60 if u.startswith("h") else 1)))
    s = await _call(ctx, "get_security_summary", {"minutes": mins}, limits)
    if s:
        sev = ", ".join(f"{k} {v}" for k, v in s["by_severity"].items() if v)
        facts.append(f"Last {s['window_minutes']} min: {s['total_events']} security events ({sev or 'none'}); {s['open_high_or_critical_alerts']} unacknowledged high/critical alerts." + _s(s))
        if s["top_mitre_techniques"]:
            facts.append("Top MITRE ATT&CK techniques: " + ", ".join(f"{t['id']} {t['name']} ({t['count']})" for t in s["top_mitre_techniques"][:4]) + ".")
        if s["assets_with_elevated_security_level"]:
            facts.append("Elevated security level: " + ", ".join(f"{x['asset_id']} ({x['level']})" for x in s["assets_with_elevated_security_level"][:4]) + ".")
        ev = await _call(ctx, "search_security_events", {"minutes": mins, "min_severity": "high", "limit": 5}, limits)
        for x in (ev or {}).get("events", [])[:5]:
            facts.append(f"{x['severity']} on {x['asset_id']}: {x['title']} (detector {x['detector']}, confidence {x['confidence']}" + (f", {', '.join(x['mitre'])}" if x["mitre"] else "") + ")" + _s(ev))
        if (ev or {}).get("events"):
            hyps.append("High-severity alerts are detections, not confirmed attacks. They are consistent with the activity named by their MITRE mapping, but benign explanations (an unrecorded change window, a misconfigured scanner) are not excluded.")
            steps.append("Open the incident that these alerts feed (if any) to see whether they link to machine behaviour, and verify each alert with change management and log review (read-only).")
    else:
        steps.append("Ask an analyst or admin for the security view, or ask me about incident summaries and operational status.")
    limits.append("Security events are simulated or replayed (KDD99 records, simulated logins and OT events); MITRE mapping is a triage aid, not attribution. " + LIMIT_SIM)
    return sections(facts, hyps, steps, limits)


async def i_models(ctx: ToolContext, e: Ents, low: str) -> str:
    limits, facts, hyps, steps = [], [], [], []
    names = [n for n in ("pdm_failure_risk", "anomaly_detector", "rul_estimator", "cyber_event_classifier", "auth_anomaly_detector")
             if n.split("_")[0] in low or n.replace("_", " ") in low]
    name = names[0] if len(names) == 1 else None
    if not name:
        for key, n in (("failure", "pdm_failure_risk"), ("maintenance", "pdm_failure_risk"), ("anomal", "anomaly_detector"), ("rul", "rul_estimator"), ("useful life", "rul_estimator"), ("cyber", "cyber_event_classifier"), ("kdd", "cyber_event_classifier"), ("login", "auth_anomaly_detector"), ("auth", "auth_anomaly_detector")):
            if key in low:
                name = n
                break
    d = await _call(ctx, "get_model_status", {"name": name, "include_monitoring": _has(low, "drift", "monitor", "psi", "live")} if name or _has(low, "drift", "monitor", "psi", "live") else {}, limits)
    if d:
        for m in d["models"]:
            if name and m["name"] != name:
                continue
            hm = ", ".join(f"{k}={_fmt(v, 3)}" for k, v in (m["headline_metrics"] or {}).items())
            facts.append(f"{m['name']} v{m['active_version']}: {m['family']} ({m['kind']}), trained on {m['dataset']}; held-out metrics: {hm}." + _s(d))
            if m.get("note"):
                limits.append(f"{m['name']}: {m['note']}.")
        mon = d.get("monitoring")
        if mon:
            for k, v in mon["drift"].items():
                if isinstance(v, dict):
                    facts.append(f"Drift {k}: status {v.get('status')}, max PSI {v.get('max_psi')}" + (f", drifting features {v['features_psi_ge_0.1']}" if v.get("features_psi_ge_0.1") else "") + ".")
            lp = mon["live_anomaly_performance"]
            facts.append(f"Live anomaly detection vs simulator ground truth (last {lp['window_min']} min, n={lp['n']}): precision {lp['precision']}, recall {lp['recall']} ({lp['basis']}).")
        if d.get("evaluation_excerpt"):
            facts.append("Evaluation report excerpt: " + d["evaluation_excerpt"][:500].replace("\n", " ") + " …")
    limits.append("Metrics come from the stated public/simulated datasets and held-out splits, not from a real plant; the PdM and RUL datasets are synthetic, and KDD99 is a 1999 benchmark.")
    return sections(facts, hyps, steps, limits)


async def i_maintenance(ctx: ToolContext, e: Ents, low: str) -> str:
    limits, facts, hyps, steps = [], [], [], []
    d = await _call(ctx, "list_assets", {"kind": "machine", "sort_by": "failure_risk", "limit": 5}, limits)
    r = await _call(ctx, "list_assets", {"kind": "robot", "sort_by": "failure_risk", "limit": 3}, limits)
    rows = sorted(((d or {}).get("assets", []) + (r or {}).get("assets", [])), key=lambda x: -(x["failure_risk"] or 0))[:5]
    for x in rows:
        facts.append(f"{x['id']} ({x['name']}): failure risk {_fmt(x['failure_risk'])} ({x['risk_band']}), anomaly {_fmt(x['anomaly_score'])}, health {_fmt(x['health'], 1)}, tool wear {_fmt((x['reading'] or {}).get('tool_wear_min'), 0)} min." + _s(d or r or {}))
    if rows and rows[0]["risk_band"] in ("medium", "high"):
        steps.append(f"Review {rows[0]['id']} first; the Predictive Maintenance page ranks machines by 0.6·risk + 0.4·anomaly, weighted by criticality, and shows the model's top contributors.")
    elif rows:
        steps.append("No machine is in an elevated risk band right now; routine inspection intervals apply.")
    hyps.append("Failure risk is a model estimate trained on the synthetic AI4I 2020 dataset and applied to simulated telemetry; a high value indicates operating conditions the model associates with failures, not a confirmed defect.")
    limits.append(LIMIT_SIM)
    return sections(facts, hyps, steps, limits)


async def i_rul(ctx: ToolContext, e: Ents, low: str) -> str:
    limits, facts = [], []
    d = await _call(ctx, "get_rul_estimate", {"unit": e.unit or 1}, limits)
    if d:
        facts.append(f"C-MAPSS FD001 test engine {d['unit']} at cycle {d['cycle']}: estimated RUL {d['rul_pred_cycles']} cycles, 80% interval {d['interval_80pct'][0]}–{d['interval_80pct'][1]} (nominal coverage {d['nominal_interval_coverage']}); dataset label (clipped) {d['dataset_label_clipped']}." + _s(d))
        limits.append(d["disclosure"])
    limits.append("RUL is estimated for replayed NASA turbofan engines, not for the factory machines; an LSTM was not evaluated.")
    return sections(facts, [], ["Ask for another engine, e.g. 'RUL for engine 12'."], limits)


async def i_incident_list(ctx: ToolContext, e: Ents, low: str) -> str:
    limits, facts, steps = [], [], []
    d = await _call(ctx, "list_incidents", {"open_only": not _has(low, "all", "history", "past", "closed"), "limit": 8}, limits)
    for i in (d or {}).get("incidents", []):
        facts.append(f"{i['id']} '{i['title']}': {i['severity']}, risk {i['risk_score']}, verdict {i['verdict']}, status {i['status']}." + _s(i))
    if d and not d["incidents"]:
        facts.append("No matching incidents.")
    if d and d["incidents"]:
        steps.append(f"Ask me to explain {d['incidents'][0]['id']}.")
    if d and d.get("note"):
        limits.append(d["note"])
    limits.append(LIMIT_SIM)
    return sections(facts, [], steps, limits)


async def i_knowledge(ctx: ToolContext, e: Ents, low: str, query: str) -> str | None:
    limits: list[str] = []
    d = await _call(ctx, "search_knowledge", {"query": query}, limits)
    hits = (d or {}).get("hits", [])
    if not hits:
        return None
    body = "\n\n".join(f"**{h['title']}** [{h['source_id']}]\n{h['excerpt']}" for h in hits[:3])
    return body + ("\n\n**Limits**\n- Excerpts are retrieved by keyword similarity and shown verbatim; they may only partly answer the question. " + LIMIT_SIM)


HELP = ("I can answer from live platform data and documentation. Try:\n"
        "- \"What is the overall status?\" or \"Which machines need attention?\"\n"
        "- \"Tell me about CNC-01\" (or any asset id)\n- \"Explain incident INC-000001\" or \"what incidents are open?\"\n"
        "- \"Summarise security events in the last hour\"\n- \"How are the models performing?\" / \"drift\"\n"
        "- \"How does the correlation engine decide a verdict?\" / \"What is T1110?\"\n- \"RUL for engine 5\"")


async def answer(ctx: ToolContext, message: str, page: str | None) -> tuple[str, str]:
    """Returns (markdown, intent)."""
    low = message.lower()
    e = extract(message, page)
    if e.incidents or (_has(low, "incident", "case", "investigat") and _has(low, "explain", "summar", "what happened", "why", "tell me about", "root cause", "describe", "detail")):
        return await i_incident(ctx, e, low), "incident"
    if e.assets:
        return await i_asset(ctx, e, low), "asset"
    if e.unit or _has(low, "rul", "remaining useful", "useful life", "turbofan"):
        return await i_rul(ctx, e, low), "rul"
    if _has(low, "model", "accuracy", "metric", "drift", "precision", "recall", "f1", "auc", "retrain", "training", "psi", "monitoring") and not _has(low, "how does", "how do"):
        return await i_models(ctx, e, low), "models"
    if _has(low, "security", "attack", "cyber", "intrusion", "login", "brute", "threat", "firewall", "exfil", "alert", "mitre", "malware") and not _has(low, "what is t1", "what does t1"):
        return await i_security(ctx, e, low), "security"
    if _has(low, "maintenance", "maintain", "fail", "risk", "wear", "predictive", "needs attention", "need attention", "priorit", "worst"):
        return await i_maintenance(ctx, e, low), "maintenance"
    if _has(low, "incident", "alerts open", "open case"):
        return await i_incident_list(ctx, e, low), "incidents"
    if _has(low, "status", "overview", "summary", "summar", "health", "going on", "today", "dashboard", "how is", "how are", "anything"):
        return await i_overview(ctx, e, low), "overview"
    k = await i_knowledge(ctx, e, low, message)
    if k:
        return k, "knowledge"
    return "I could not match that to live data or the knowledge base.\n\n" + HELP, "help"
