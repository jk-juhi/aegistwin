"""Rule-based detections with MITRE ATT&CK (Enterprise + ICS) mapping. Defensive monitoring only.

Rules are deterministic, documented and individually testable. They run alongside the ML detectors; the platform shows which
signal (rule vs. model) raised each alert so analysts can judge confidence.
"""
from __future__ import annotations

from collections import defaultdict, deque
from dataclasses import dataclass
from typing import Any

from ..sim.events import RawEvent

SEVERITY_ORDER = {"info": 0, "low": 1, "medium": 2, "high": 3, "critical": 4}


@dataclass(frozen=True)
class Technique:
    id: str
    name: str
    tactic: str
    matrix: str  # enterprise | ics


MITRE: dict[str, Technique] = {
    "T1110": Technique("T1110", "Brute Force", "Credential Access", "enterprise"),
    "T1078": Technique("T1078", "Valid Accounts", "Initial Access / Persistence", "enterprise"),
    "T1021": Technique("T1021", "Remote Services", "Lateral Movement", "enterprise"),
    "T1046": Technique("T1046", "Network Service Discovery", "Discovery", "enterprise"),
    "T1498": Technique("T1498", "Network Denial of Service", "Impact", "enterprise"),
    "T1048": Technique("T1048", "Exfiltration Over Alternative Protocol", "Exfiltration", "enterprise"),
    "T1530": Technique("T1530", "Data from Cloud Storage", "Collection", "enterprise"),
    "T1562": Technique("T1562", "Impair Defenses", "Defense Evasion", "enterprise"),
    "T0889": Technique("T0889", "Modify Program", "Persistence", "ics"),
    "T0831": Technique("T0831", "Manipulation of Control", "Impact", "ics"),
    "T0855": Technique("T0855", "Unauthorized Command Message", "Impair Process Control", "ics"),
    "T0836": Technique("T0836", "Modify Parameter", "Impair Process Control", "ics"),
    "T0846": Technique("T0846", "Remote System Discovery", "Discovery", "ics"),
}

# KDD category -> ATT&CK technique (coarse, explicit approximation – documented in docs/SECURITY.md)
CATEGORY_TECHNIQUE = {"dos": "T1498", "probe": "T1046", "r2l": "T1110", "u2r": "T1078"}


def technique_dict(tid: str) -> dict[str, str]:
    t = MITRE[tid]
    return {"id": t.id, "name": t.name, "tactic": t.tactic, "matrix": t.matrix}


@dataclass
class RuleHit:
    rule_id: str
    title: str
    severity: str
    confidence: float
    techniques: list[str]
    description: str
    asset_id: str
    evidence: dict[str, Any]


RULE_CATALOG: dict[str, dict[str, Any]] = {
    "R-AUTH-001": {"title": "Repeated failed logins (brute force)", "severity": "high", "techniques": ["T1110"],
                   "description": ">=8 failed logins against one account/host within 120 s from one source."},
    "R-AUTH-002": {"title": "Successful login after repeated failures", "severity": "critical", "techniques": ["T1110", "T1078"],
                   "description": "A success from the same source IP following >=3 failures within 120 s suggests a credential was guessed."},
    "R-AUTH-003": {"title": "Login outside user's shift from a new source IP", "severity": "high", "techniques": ["T1078"],
                   "description": "Successful login > 3 h outside the account's usual hours AND from a source IP never seen for that account."},
    "R-AUTH-004": {"title": "Rapid multi-host logins (possible lateral movement)", "severity": "high", "techniques": ["T1021", "T1078"],
                   "description": "One account authenticates to >=4 distinct hosts within 15 s (platform time; the demo clock runs 60x faster than a plant clock, so a 15 s burst is a machine-speed pattern, not a human one)."},
    "R-CFG-001": {"title": "PLC program change outside an approved change window", "severity": "critical", "techniques": ["T0889", "T0836"],
                  "description": "Controller logic was modified with no approved change ticket / maintenance window."},
    "R-CFG-002": {"title": "Firewall rule change outside approved window", "severity": "high", "techniques": ["T1562"],
                  "description": "Security-device configuration changed with no approved change ticket."},
    "R-OT-001": {"title": "Control write from an unknown source host", "severity": "critical", "techniques": ["T0855", "T0831"],
                 "description": "Industrial protocol write command (e.g. Modbus function 16) from a host not on the engineering allow-list."},
    "R-NET-001": {"title": "Unusual scan/flood pattern at network infrastructure", "severity": "medium", "techniques": ["T1046"],
                  "description": ">=5 connection records classified as probe/dos by the ML classifier within 30 s at one asset."},
    "R-CLD-001": {"title": "Cloud egress volume far above baseline", "severity": "high", "techniques": ["T1048", "T1530"],
                  "description": "Egress rate > 4x the rolling baseline for a cloud asset."},
}


# Window for R-AUTH-004. Found by measuring the healthy simulated fleet: with a 120 s window an administrator who legitimately logs in to several
# hosts during a (60x accelerated) shift tripped the rule and opened background "lateral movement" incidents. Scripted lateral movement
# touches 4 hosts in 9 s, benign multi-host admin work is spread over minutes.
LATERAL_WINDOW_S = 15.0


class RuleEngine:
    def __init__(self) -> None:
        self.fail_by_src: dict[tuple[str, str], deque] = defaultdict(deque)   # (src_ip, target) -> fail timestamps
        self.user_targets: dict[str, deque] = defaultdict(deque)               # user -> (ts, target)
        self.net_hits: dict[str, deque] = defaultdict(deque)                   # asset -> ts of probe/dos-classified connections
        self.cooldown: dict[tuple[str, str], float] = {}

    def _hit(self, rule: str, ev_ts: float, asset: str, confidence: float, evidence: dict[str, Any], cooldown: float = 60.0, key_by: str | None = None) -> RuleHit | None:
        key = (rule, key_by or asset)
        if ev_ts - self.cooldown.get(key, -1e18) < cooldown:
            return None
        self.cooldown[key] = ev_ts
        c = RULE_CATALOG[rule]
        return RuleHit(rule, c["title"], c["severity"], confidence, list(c["techniques"]), c["description"], asset, evidence)

    def evaluate(self, ev: RawEvent, auth_features: dict[str, float] | None = None, net_category: str | None = None,
                 cloud_ratio: float | None = None) -> list[RuleHit]:
        hits: list[RuleHit | None] = []
        a = ev.attrs
        if ev.event_type == "auth.login_failure":
            dq = self.fail_by_src[(a["src_ip"], ev.asset_id)]
            dq.append(ev.ts)
            while dq and ev.ts - dq[0] > 120:
                dq.popleft()
            if len(dq) >= 8:
                hits.append(self._hit("R-AUTH-001", ev.ts, ev.asset_id, min(0.95, 0.6 + 0.04 * len(dq)), {"failures_120s": len(dq), "src_ip": a["src_ip"], "user": a["user"]}))
        if ev.event_type == "auth.login_success":
            dq = self.fail_by_src[(a["src_ip"], ev.asset_id)]
            while dq and ev.ts - dq[0] > 120:
                dq.popleft()
            if len(dq) >= 3:
                hits.append(self._hit("R-AUTH-002", ev.ts, ev.asset_id, 0.9, {"prior_failures": len(dq), "src_ip": a["src_ip"], "user": a["user"]}))
            if auth_features and auth_features["off_shift_hours"] > 3 and auth_features["new_ip"] > 0:
                hits.append(self._hit("R-AUTH-003", ev.ts, ev.asset_id, 0.8, {"hours_outside_shift": auth_features["off_shift_hours"], "src_ip": a["src_ip"], "user": a["user"]}))
            tg = self.user_targets[a["user"]]
            tg.append((ev.ts, ev.asset_id))
            while tg and ev.ts - tg[0][0] > LATERAL_WINDOW_S:
                tg.popleft()
            distinct = {t for _, t in tg}
            if len(distinct) >= 4:
                # anchored to the host where the burst reached its 4th target (a real asset, so the correlation engine can place it in the topology);
                # the cooldown is per account
                hits.append(self._hit("R-AUTH-004", ev.ts, ev.asset_id, 0.75, {"hosts": sorted(distinct), "user": a["user"]}, cooldown=120, key_by=a["user"]))
        if ev.event_type == "config.plc_program_change" and not a.get("authorized_window"):
            hits.append(self._hit("R-CFG-001", ev.ts, ev.asset_id, 0.92, {"user": a.get("user"), "src_ip": a.get("src_ip"), "blocks_modified": a.get("blocks_modified")}))
        if ev.event_type == "config.firewall_rule_change" and not a.get("authorized_window"):
            hits.append(self._hit("R-CFG-002", ev.ts, ev.asset_id, 0.85, {"user": a.get("user"), "src_ip": a.get("src_ip")}))
        if ev.event_type == "ot.unauthorized_write" and not a.get("src_known", True):
            hits.append(self._hit("R-OT-001", ev.ts, ev.asset_id, 0.93, {"src_ip": a.get("src_ip"), "protocol": a.get("protocol"), "function_code": a.get("function_code")}))
        if net_category in ("probe", "dos"):
            dq = self.net_hits[ev.asset_id]
            dq.append(ev.ts)
            while dq and ev.ts - dq[0] > 30:
                dq.popleft()
            if len(dq) >= 5:
                hits.append(self._hit("R-NET-001", ev.ts, ev.asset_id, min(0.9, 0.5 + 0.05 * len(dq)), {"connections_30s": len(dq), "category": net_category}, cooldown=45))
        if ev.event_type == "cloud.metric_anomaly" and cloud_ratio is not None and cloud_ratio > 4:
            hits.append(self._hit("R-CLD-001", ev.ts, ev.asset_id, 0.85, {"egress_ratio_vs_baseline": round(cloud_ratio, 2)}, cooldown=60))
        return [h for h in hits if h]
