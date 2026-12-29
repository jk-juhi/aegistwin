#!/usr/bin/env python3
"""Measure the LIVE false-alarm rate of the running engine on a healthy simulated fleet (no scenario may be running during the window).

Reads the database directly: alarm episodes = 'Anomaly detected on ...' notifications (one per alarm start), failure-risk alerts = 'High failure risk' notifications,
incidents = rows in `incidents`. Exposure = machine-hours of `running` readings. Usage: measure_false_alarms.py [--since-minutes N] [--out FILE.md]"""
from __future__ import annotations

import argparse
import os
import sys
from datetime import datetime, timezone

import psycopg

p = argparse.ArgumentParser()
p.add_argument("--since-minutes", type=float, default=10.0)
p.add_argument("--out")
a = p.parse_args()
url = os.environ.get("AEGIS_DATABASE_URL", "postgresql+psycopg://aegis@127.0.0.1:54329/aegistwin").replace("+psycopg", "")
with psycopg.connect(url) as con:
    cur = con.cursor()
    iv = f"{a.since_minutes} minutes"
    cur.execute("select count(*) from simulation_runs where started_at > now() - %s::interval", (iv,))
    runs = cur.fetchone()[0]
    cur.execute("select count(*), count(*) filter (where status = 'running'), count(distinct asset_id), min(ts), max(ts) from sensor_readings where ts > now() - %s::interval", (iv,))
    n, n_run, n_assets, t0, t1 = cur.fetchone()
    cur.execute("select title from notifications where ts > now() - %s::interval and title like 'Anomaly detected on %%'", (iv,))
    alarms = [r[0].replace("Anomaly detected on ", "") for r in cur.fetchall()]
    cur.execute("select count(*) from notifications where ts > now() - %s::interval and title like 'High failure risk:%%'", (iv,))
    risk_alerts = cur.fetchone()[0]
    cur.execute("select id, title, severity, verdict from incidents where created_at > now() - %s::interval order by created_at", (iv,))
    incs = cur.fetchall()
    cur.execute("select count(*) from sensor_readings where ts > now() - %s::interval and status = 'running' and asset_id in ('ROBOT-01','ROBOT-02','ROBOT-03','CONV-01','CONV-02','PACK-01')", (iv,))
span_h = ((t1 - t0).total_seconds() / 3600) if t0 and t1 else 0.0
mh = n_run / 3600.0
rate = (len(alarms) / mh) if mh else float("nan")
lines = [
    "# Live false-alarm rate on a healthy simulated fleet", "",
    f"- Measured: {datetime.now(timezone.utc):%Y-%m-%d %H:%M UTC}; window {a.since_minutes:g} min ({span_h * 60:.1f} min of data), {n_assets} machines, **{runs} scenarios run in the window (must be 0)**",
    f"- Exposure: {n_run:,} machine-seconds in `running` state = {mh:.2f} machine-hours (non-running readings: {n - n_run:,})",
    f"- Alarm episodes (sensor anomaly alarms started): **{len(alarms)}**" + (f" on {', '.join(sorted(set(alarms)))}" if alarms else ""),
    f"- 'High failure risk' alerts: {risk_alerts}",
    f"- Incidents opened: **{len(incs)}**" + "".join(f"\n  - {i[0]} {i[1]} ({i[2]}, {i[3]})" for i in incs),
    f"- Alarm episodes per machine-hour: **{rate:.2f}**" + (f"  (≈ {rate * 12:.1f} per hour across a 12-machine fleet)" if mh else ""),
    "", "All machines are healthy by construction in this window, so every alarm episode is a false alarm. Small samples: treat the rate as an order-of-magnitude estimate.",
]
out = "\n".join(lines)
print(out)
if a.out:
    open(a.out, "w").write(out + "\n")
sys.exit(0 if runs == 0 else 3)
