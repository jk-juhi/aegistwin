"""Online feature extraction for abnormal-authentication detection (same code path for training and live scoring)."""
from __future__ import annotations

from collections import defaultdict, deque

from ..sim.events import USERS, RawEvent
from ..sim.topology import ASSET_BY_ID

WINDOW_S = 120.0  # 2 simulated hours at 60 s per sim-hour
AUTH_FEATURES = ["fail_count_user", "fail_count_ip", "distinct_users_ip", "distinct_targets_user", "new_ip", "off_shift_hours",
                 "success_after_fails", "target_criticality", "is_success"]


def shift_distance(user: str, hour: float) -> float:
    """Hours outside the user's normal shift (0 if inside)."""
    a, b = USERS[user]["hours"] if user in USERS else (0, 24)
    if a <= hour < b:
        return 0.0
    return float(min((a - hour) % 24, (hour - b) % 24))


class AuthTracker:
    def __init__(self) -> None:
        self.by_user: dict[str, deque] = defaultdict(deque)   # (ts, ip, target, success)
        self.by_ip: dict[str, deque] = defaultdict(deque)     # (ts, user, success)
        self.known_ips: dict[str, set[str]] = defaultdict(set)

    def _evict(self, now: float) -> None:
        for dq in list(self.by_user.values()) + list(self.by_ip.values()):
            while dq and now - dq[0][0] > WINDOW_S:
                dq.popleft()

    def observe(self, ev: RawEvent) -> dict[str, float] | None:
        """Compute features for a login event and add it to the sliding windows. Does NOT update the known-IP baseline."""
        if ev.source != "auth" or ev.event_type not in ("auth.login_success", "auth.login_failure"):
            return None
        a = ev.attrs
        user, ip, tgt, success = a["user"], a["src_ip"], ev.asset_id, ev.event_type.endswith("success")
        self._evict(ev.ts)
        u_hist, ip_hist = self.by_user[user], self.by_ip[ip]
        fails_user = sum(1 for h in u_hist if not h[3])
        fails_ip = sum(1 for h in ip_hist if not h[2])
        recent_fail_same_ip = sum(1 for h in u_hist if not h[3] and h[1] == ip)
        feats = {
            "fail_count_user": float(fails_user), "fail_count_ip": float(fails_ip),
            "distinct_users_ip": float(len({h[1] for h in ip_hist} | {user})),
            "distinct_targets_user": float(len({h[2] for h in u_hist} | {tgt})),
            "new_ip": float(ip not in self.known_ips[user]),
            "off_shift_hours": shift_distance(user, a.get("sim_hour", 12.0)),
            "success_after_fails": float(success and recent_fail_same_ip >= 3),
            "target_criticality": float(ASSET_BY_ID[tgt].criticality) if tgt in ASSET_BY_ID else 3.0,
            "is_success": float(success),
        }
        u_hist.append((ev.ts, ip, tgt, success))
        ip_hist.append((ev.ts, user, success))
        return feats

    def learn(self, ev: RawEvent) -> None:
        """Add a successful login's source IP to the user's baseline. The CALLER decides when this is safe: training calls it for
        baseline (benign) traffic; live scoring calls it only when the event was NOT flagged. Never reads ground-truth labels."""
        if ev.event_type == "auth.login_success":
            self.known_ips[ev.attrs["user"]].add(ev.attrs["src_ip"])
