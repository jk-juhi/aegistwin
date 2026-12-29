#!/usr/bin/env python3
"""Trace one scenario through the whole chain while it runs: alarm state -> persisted predictions -> security events -> on-demand correlation -> incidents.
Usage: diag_scenario.py SCENARIO ASSET [--base URL] [--seconds N]    (uses the guest demo session; needs a running API)"""
from __future__ import annotations

import argparse
import time

import httpx

p = argparse.ArgumentParser()
p.add_argument("scenario")
p.add_argument("asset")
p.add_argument("--base", default="http://127.0.0.1:8000")
p.add_argument("--seconds", type=int, default=150)
a = p.parse_args()

c = httpx.Client(base_url=a.base, headers={"X-Requested-With": "aegistwin"}, timeout=30)
assert c.post("/api/auth/demo").status_code == 200
run = c.post("/api/simulation/run", json={"scenario": a.scenario, "asset_id": a.asset})
print("launch:", run.status_code, run.json())
rid = run.json()["id"]
t0 = time.time()
last_inc = None
while time.time() - t0 < a.seconds:
    time.sleep(6)
    el = time.time() - t0
    asset = c.get(f"/api/assets/{a.asset}").json()
    preds = c.get(f"/api/assets/{a.asset}/predictions?task=anomaly&minutes=5&limit=2000").json()["predictions"]
    n_alarm = sum(1 for x in preds if x["label"] == "anomaly")
    sc_ids = {x["details"].get("sim_scenario_id") for x in preds if x["label"] == "anomaly"}
    ev = c.get("/api/security/events?minutes=5&limit=500").json()
    n_ev_sc = sum(1 for e in ev["events"] if e.get("scenario_id") == rid)
    live = c.get("/api/intelligence/live?window_s=300").json()
    cl = [(x["primary_asset"], x["verdict"], x["risk_score"], len(x["graph"]["nodes"])) for x in live["clusters"]]
    runinfo = c.get(f"/api/simulation/runs/{rid}").json()
    incs = [i["id"] for i in runinfo["incidents"]]
    r = asset["reading"] or {}
    print(f"t={el:5.0f}s alarm={asset['alarm']!s:5} anom={asset['anomaly_score']} risk={asset['failure_risk']} fault={r.get('sim_fault_level')} temp={r.get('temperature_c'):.1f} vib={r.get('vibration_mms'):.2f} "
          f"| alarm_preds={n_alarm} scen_ids={sorted(s for s in sc_ids if s)} | sec_events_for_run={n_ev_sc} | evidence_nodes={live['evidence_nodes']} clusters={cl} | incidents={incs}")
    if incs and incs != last_inc:
        last_inc = incs
        d = c.get(f"/api/incidents/{incs[-1]}").json()
        print("   incident:", d["id"], d["verdict"], d["risk_score"], d["report"]["scores"])
c.post(f"/api/simulation/runs/{rid}/stop")
print("done")
