"""Unit tests for the correlation engine: verdict logic on canonical situations, incl. cases where it must NOT over-claim."""
from aegistwin.correlation.engine import (
    AssetGraph,
    EvidenceNode,
    build_narrative,
    correlate,
    graph_payload,
    incident_title,
    incident_worthy,
    noisy_or,
    temporal_factor,
)

G = AssetGraph()
_i = iter(range(1000))


def n(subkind, asset, ts, sev, conf, label=None, **details):
    return EvidenceNode(f"n{next(_i)}", subkind, asset, ts, sev, conf, label or f"{subkind}@{asset}", details)


def top(nodes, **kw):
    res = correlate(nodes, G, **kw)
    assert res, "expected at least one actionable cluster"
    return res[0]


def test_operational_only_with_unrelated_noise():
    r = top([n("sensor_anomaly", "CNC-01", 100, 0.9, 0.9, pattern_hint="bearing wear pattern"), n("auth", "HMI-01", 106, 0.25, 0.5, "Failed login")])
    assert r.verdict == "operational_issue"
    assert r.security_score < 0.3
    assert r.primary_asset == "CNC-01"


def test_cross_domain_plc_change_then_machine_anomaly():
    nodes = [n("auth", "HMI-01", 0, 0.75, 0.8, "off-hours login new IP"), n("config", "PLC-01", 8, 1.0, 0.92, "unapproved PLC program change"),
             n("ot", "PLC-01", 14, 1.0, 0.93, "unknown-host Modbus write"), n("network", "SW-CORE-01", 18, 0.5, 0.7, "scan-like traffic"),
             n("sensor_anomaly", "CNC-01", 35, 0.9, 0.9, "CNC-01 anomaly", pattern_hint="overload / jam")]
    r = top(nodes)
    assert r.verdict == "possible_security_incident"
    assert r.operational_score >= 0.45 and r.security_score >= 0.45 and r.link_strength >= 0.25
    assert r.severity in ("high", "critical")
    # the strongest cross-domain edge must go through the controlling PLC (config/ot -> machine) and carry an explanation
    e = r.breakdown["link"]["top_cross_domain_edges"][0]
    assert "PLC-01" in e["path"] and e["weight"] >= 0.25
    nar = build_narrative(r)
    assert any("not causation" in c.lower() for c in nar["caveats"])
    assert any("coincide" in h["statement"].lower() for h in nar["hypotheses"])        # coincidence hypothesis is always offered
    assert any("NOT automatic" in a for a in nar["recommended_actions"])               # containment is never automatic
    assert incident_title(r).startswith("Possible security incident")
    g = graph_payload(r)
    assert len(g["nodes"]) == 5 and g["edges"]


def test_security_only_brute_force():
    r = top([n("auth", "HMI-01", 0, 0.75, 0.9, "brute force"), n("auth", "HMI-01", 2, 1.0, 0.9, "success after failures"), n("auth", "HIST-01", 20, 0.75, 0.75, "lateral movement")])
    assert r.verdict == "possible_security_incident"
    assert r.operational_score == 0.0


def test_weak_unrelated_signals_are_inconclusive():
    r = top([n("sensor_anomaly", "CONV-02", 0, 0.52, 0.6, "mild drift"), n("auth", "HMI-01", 45, 0.25, 0.5, "failed login"), n("network", "FW-OT-01", 70, 0.25, 0.6, "single probe conn")])
    assert r.verdict == "inconclusive"
    assert r.combined_risk < 55


def test_distant_in_time_do_not_link():
    res = correlate([n("sensor_anomaly", "CNC-01", 0, 0.9, 0.9), n("config", "PLC-01", 1500, 1.0, 0.92)], G)
    assert all(x.link_strength < 0.25 for x in res)
    assert {x.verdict for x in res} <= {"operational_issue", "possible_security_incident"}
    assert not any(x.operational_score >= 0.45 and x.security_score >= 0.45 for x in res)  # never merged into one cross-domain cluster


def test_unreachable_or_far_asset_gets_low_topology_weight():
    far = n("cloud", "CLOUD-DB-01", 5, 0.75, 0.85)
    near = n("config", "PLC-01", 5, 0.75, 0.85)
    assert G.topology_factor("CLOUD-DB-01", "CNC-01") < G.topology_factor("PLC-01", "CNC-01")
    assert far.asset_id != near.asset_id


def test_history_discount_and_helpers():
    base = top([n("sensor_anomaly", "CNC-01", 0, 0.9, 0.9)])
    flappy = top([n("sensor_anomaly", "CNC-01", 0, 0.9, 0.9)], prior_episodes={"CNC-01": 10})
    assert flappy.operational_score < base.operational_score
    assert abs(noisy_or([0.5, 0.5]) - 0.75) < 1e-9
    assert temporal_factor(0) == 1.0 and temporal_factor(300) < temporal_factor(30)


def test_verdict_is_deterministic():
    nodes = [n("config", "PLC-01", 8, 1.0, 0.92), n("sensor_anomaly", "CNC-01", 30, 0.9, 0.9)]
    a, b = top(list(nodes)), top(list(reversed(nodes)))
    assert (a.verdict, round(a.combined_risk, 6)) == (b.verdict, round(b.combined_risk, 6))


# ---- calibration: duplicates, inconclusive risk ----------------------------------------------------------------------------------
def test_inconclusive_weak_mixed_never_high_or_critical():
    # a mild anomaly plus one fairly serious but unlinked config change: weak/mixed evidence (R5). Uncapped, noisyOR x synergy would be ~80 = "critical".
    r = top([n("sensor_anomaly", "CONV-02", 0, 0.5, 0.6, "mild drift"), n("config", "FW-OT-01", 10, 0.75, 0.9, "rule change")])
    assert r.verdict == "inconclusive" and r.verdict_rule.startswith("R5")
    assert r.combined_risk <= 54.0 and r.severity in ("low", "medium")


def test_unlinked_domains_do_not_compound_risk():
    # two substantial domains with a weak link (R4): the risk follows the stronger single domain; the domains are not compounded
    r = top([n("sensor_anomaly", "OVEN-01", 0, 0.9, 0.9, "hot"), n("network", "FW-OT-01", 4, 0.5, 0.7, "probe"), n("auth", "HMI-01", 8, 0.5, 0.7, "odd login")])
    assert r.verdict == "inconclusive" and r.verdict_rule.startswith("R4")
    assert r.breakdown["synergy"] == 1.0
    crit_mult = r.breakdown["criticality"]["multiplier"]
    assert abs(r.combined_risk - 100 * max(r.operational_score, r.security_score) * crit_mult) < 0.2
    assert r.combined_risk < 100 * noisy_or([r.operational_score, r.security_score]) * crit_mult


def test_repeated_events_collapse_into_one_burst():
    from datetime import UTC, datetime
    from types import SimpleNamespace as NS

    from aegistwin.services.evidence import collapse_events

    def ev(i, ts, asset="SW-CORE-01", typ="network.probe", sev="low", conf=1.0):
        return NS(id=f"e{i}", ts=datetime.fromtimestamp(ts, UTC), asset_id=asset, source="network", event_type=typ, severity=sev, confidence=conf, title="Scan-like connection",
                  detector="x", mitre=[], classification=None, scenario_id=None)

    nine = [ev(i, 1_000_000 + i) for i in range(9)]
    nodes = collapse_events(nine)
    assert len(nodes) == 1 and nodes[0].details["event_count"] == 9 and len(nodes[0].details["event_ids"]) == 9
    assert nodes[0].id == "e0" and nodes[0].label.endswith("(×9)")
    # nine independent 0.25 events would give noisyOR = 0.92; as one burst the severity is only boosted logarithmically
    assert nodes[0].severity < 0.5 < noisy_or([0.25] * 9)
    # events far apart, a different asset or a different type stay separate
    sep = collapse_events([ev(0, 0), ev(1, 500), ev(2, 5, asset="FW-OT-01"), ev(3, 5, typ="network.flood")])
    assert len(sep) == 4
    # the end result: a burst of 9 trivial probes alone is not an actionable (security >= .5) cluster
    assert correlate(nodes, G) == []


# ---- corroboration rule (found on a healthy fleet: two weak auth-model flags opened a "possible security incident") -----------------------
def test_weak_flags_from_a_model_alone_do_not_make_a_security_incident():
    flags = [n("auth", "FW-OT-01", 0, 0.5, 0.92, "Abnormal authentication: failed login", detector="model:auth_anomaly_detector@x"),
             n("auth", "FW-OT-01", 1, 0.5, 0.92, "Abnormal authentication: successful login", detector="model:auth_anomaly_detector@x")]
    r = top(flags)
    assert r.security_score <= 0.54
    assert r.verdict == "inconclusive"
    assert not incident_worthy(r, scenario_tagged=False)       # stays an alert in the security console, no incident


def test_the_same_weak_flags_confirmed_by_a_rule_do_make_one():
    nodes = [n("auth", "FW-OT-01", 0, 0.5, 0.92, "Abnormal authentication", detector="model:auth_anomaly_detector@x"),
             n("auth", "FW-OT-01", 1, 0.5, 0.92, "Abnormal authentication", detector="model:auth_anomaly_detector@x"),
             n("auth", "FW-OT-01", 2, 0.75, 0.9, "Brute force: 12 failed logins in 60 s", detector="rule:R-AUTH-001")]
    r = top(nodes)
    assert r.verdict == "possible_security_incident" and r.security_score >= 0.55
    assert incident_worthy(r, scenario_tagged=False)


def test_one_strong_model_signal_is_enough_on_its_own():
    r = top([n("network", "SW-CORE-01", 0, 0.75, 0.99, "DoS traffic classified with p=0.99", detector="model:cyber_event_classifier@x")])
    assert r.verdict == "possible_security_incident"


def test_lone_weak_signal_in_one_domain_is_not_an_incident_but_a_tagged_scenario_is():
    weak = top([n("sensor_anomaly", "CNC-01", 0, 0.3, 0.6, "mild drift"), n("sensor_anomaly", "CNC-01", 30, 0.3, 0.6, "mild drift 2")])
    assert weak.verdict == "inconclusive"
    assert not incident_worthy(weak, scenario_tagged=False)
    assert incident_worthy(weak, scenario_tagged=True)


def test_weak_evidence_in_both_domains_is_still_reported_as_unresolved_weak_signals():
    both = top([n("sensor_anomaly", "CONV-02", 0, 0.5, 0.7, "anomaly"), n("auth", "HMI-01", 10, 0.5, 0.6, "odd login", detector="rule:R-AUTH-002"),
                n("sensor_anomaly", "CONV-02", 20, 0.5, 0.7, "anomaly again")])
    assert both.verdict == "inconclusive" and len({x.domain for x in both.nodes}) == 2
    assert incident_worthy(both, scenario_tagged=False)
