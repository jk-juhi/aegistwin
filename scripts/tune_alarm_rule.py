"""Choose the runtime alarm persistence rule from measurements (not by feel).

For each candidate rule "alarm when >= K of the last N one-second decisions are anomalous (score >= CUT)" this measures, with the ACTIVE
anomaly model on simulation seeds never used for training/selection:
  * false-alarm EPISODES per machine-hour on long healthy runs (the number an operator actually feels), and
  * detection rate / delay on injected faults (mild .. severe).
Writes data/reports/alarm_rule_tuning.md. Run from outside the repo:  python -I scripts/tune_alarm_rule.py
"""
from __future__ import annotations

import argparse
import sys
from collections import deque
from pathlib import Path

import numpy as np
import pandas as pd

from aegistwin.ml import registry
from aegistwin.ml.features import ANOM_FEATURES, build_anomaly_features
from aegistwin.ml.train_anomaly import fault_plan
from aegistwin.sim.factory import generate_frame

WARMUP_S = 20.0
RULES = [(3, 5, 0.5), (5, 8, 0.5), (8, 12, 0.5), (10, 15, 0.5), (12, 20, 0.5), (5, 8, 0.8), (8, 12, 0.65), (8, 12, 0.8), (10, 15, 0.65), (10, 15, 0.8), (12, 20, 0.65), (12, 20, 0.8)]


def prep(df: pd.DataFrame) -> pd.DataFrame:
    """Running readings only, minus the start-up warm-up window after each idle->running transition (mirrors the runtime inhibit)."""
    df = df.sort_values(["asset_id", "ts"]).copy()
    keep = []
    for _, g in df.groupby("asset_id", sort=False):
        run_since, prev = None, None
        flags = []
        for ts, st in zip(g.ts.to_numpy(), g.status.to_numpy(), strict=True):
            if st != "running":
                run_since = None
                flags.append(False)
            else:
                if run_since is None:
                    run_since = ts if prev is not None else ts - WARMUP_S  # the very first readings of a run are not a transition
                flags.append(ts - run_since >= WARMUP_S)
            prev = st
        keep.append(pd.Series(flags, index=g.index))
    df = df[pd.concat(keep).reindex(df.index)]
    X = build_anomaly_features(df)
    X["asset_id"], X["ts"], X["level"] = df.asset_id.to_numpy(), df.ts.to_numpy(), df.sim_fault_level.to_numpy()
    return X.reset_index(drop=True)


def episodes(score: np.ndarray, k: int, n: int, cut: float) -> list[int]:
    """Replays the engine's state machine; returns indices at which an alarm starts."""
    w: deque = deque(maxlen=n)
    active, starts = False, []
    for i, s in enumerate(score):
        w.append(s >= cut)
        hits = sum(w)
        if not active and hits >= k:
            active = True
            starts.append(i)
        elif active and hits == 0:
            active = False
    return starts


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--healthy-ticks", type=int, default=20000)
    ap.add_argument("--healthy-seeds", type=int, nargs="+", default=[41, 42, 43])
    ap.add_argument("--out", default=None)
    a = ap.parse_args()
    art, _ = registry.load("anomaly_detector")
    ver = registry.active_version("anomaly_detector")

    exposure_h, ep_count = 0.0, {r: 0 for r in RULES}
    for sd in a.healthy_seeds:
        X = prep(generate_frame(a.healthy_ticks, seed=sd))
        s = art.score(X[ANOM_FEATURES])
        exposure_h += len(X) / 3600.0
        for asset, idx in X.groupby("asset_id").indices.items():
            sc = s[np.sort(idx)]
            for r in RULES:
                ep_count[r] += len(episodes(sc, *r))
        print(f"healthy seed {sd}: {len(X)} scored machine-seconds", file=sys.stderr)

    fault_stats = {r: {"mild": [0, 0, []], "moderate": [0, 0, []], "severe": [0, 0, []]} for r in RULES}  # [detected, total, delays]
    for rot, sd in zip((0, 1, 2), (51, 52, 53), strict=True):
        plan = fault_plan(rot)
        X = prep(generate_frame(1900, seed=sd, faults=plan))
        s = art.score(X[ANOM_FEATURES])
        for f in plan:
            sev = f["severity"]
            band = "mild" if sev < 0.4 else "moderate" if sev < 0.7 else "severe"
            m = (X.asset_id == f["asset_id"]).to_numpy()
            ts, sc = X.ts.to_numpy()[m], s[m]
            t_on = 1_700_000_000.0 + f["start"]
            for r in RULES:
                st = [i for i in episodes(sc, *r) if ts[i] >= t_on - 1]
                stats = fault_stats[r][band]
                stats[1] += 1
                if st:
                    stats[0] += 1
                    stats[2].append(float(ts[st[0]] - t_on))

    lines = [f"# Alarm persistence rule – measured trade-off (`anomaly_detector` {ver})", "",
             f"Healthy exposure: **{exposure_h:.1f} machine-hours** of simulated healthy running time (seeds {a.healthy_seeds}, first {WARMUP_S:.0f} s after each start-up excluded, as at runtime). "
             "Fault runs: 3 seeds × 12 injected faults (severity 0.2–1.0, never used for training or model selection). All SIMULATED.", "",
             "| Rule (>= K of last N, score >= CUT) | False-alarm episodes | per machine-hour | mild detected (median delay s) | moderate detected (median delay s) | severe detected (median delay s) |", "|---|---|---|---|---|---|"]
    for r in RULES:
        cells = []
        for band in ("mild", "moderate", "severe"):
            d, t, dl = fault_stats[r][band]
            cells.append(f"{d}/{t} ({np.median(dl):.0f})" if dl else f"{d}/{t} (–)")
        lines.append(f"| K={r[0]}, N={r[1]}, CUT={r[2]} | {ep_count[r]} | **{ep_count[r] / exposure_h:.3f}** | " + " | ".join(cells) + " |")
    lines += ["", "Episodes are alarm starts of the runtime state machine (alarm ends when none of the last N decisions is anomalous). Small counts are noisy: treat rates as order-of-magnitude.", ""]
    out = "\n".join(lines)
    print(out)
    if a.out:
        Path(a.out).write_text(out)
    return 0


if __name__ == "__main__":
    sys.exit(main())
