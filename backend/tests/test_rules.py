"""Detection rules: scripted attacks fire, benign background does not (regression for a measured false positive)."""

from aegistwin.detection.rules import RuleEngine
from aegistwin.sim.events import AuthLogSimulator, RawEvent


def run(events):
    eng, hits = RuleEngine(), []
    for e in sorted(events, key=lambda x: x.ts):
        hits += [h for h in eng.evaluate(e) if h]
    return hits


def test_scripted_lateral_movement_fires():
    hits = run(AuthLogSimulator(1).lateral_movement(1000.0))
    assert any(h.rule_id == "R-AUTH-004" for h in hits)


def test_admin_visiting_several_hosts_over_minutes_does_not_fire():
    # a legitimate admin touches 5 hosts but several tens of seconds apart
    hosts = ["HMI-01", "HIST-01", "GW-EDGE-01", "FW-OT-01", "SW-CORE-01"]
    evs = [RawEvent(1000.0 + i * 40, h, "auth", "auth.login_success", {"user": "admin.rossi", "src_ip": "10.20.9.5", "method": "hmi", "sim_hour": 10.0}) for i, h in enumerate(hosts)]
    assert not [h for h in run(evs) if h.rule_id == "R-AUTH-004"]


def test_brute_force_fires_and_benign_baseline_is_quiet_for_an_hour():
    hits = run(AuthLogSimulator(2).brute_force(2000.0))
    assert {"R-AUTH-001", "R-AUTH-002"} <= {h.rule_id for h in hits}
    sim = AuthLogSimulator(7)
    # one simulated hour of benign activity at 1 Hz sampling, 60 simulated days (24 min each): auth rules must stay silent
    noisy = []
    for seed in range(60):
        sim = AuthLogSimulator(seed)
        evs = []
        for t in range(0, 24 * 60):          # a whole simulated day (24 min) at 1 Hz
            evs += sim.baseline(float(t))
        noisy += [h.rule_id for h in run(evs)]
    assert noisy == [], f"benign background triggered: {sorted(set(noisy))}"
