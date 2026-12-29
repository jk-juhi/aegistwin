#!/usr/bin/env python3
"""End-to-end smoke test against a RUNNING deployment (local or public). Usage: smoke_e2e.py [BASE_URL] [--scenario KEY] [--timeout SECONDS]
Exercises: health, registration, role enforcement, guest demo, live data, ML inference, scenario -> detection -> correlation -> incident report."""
from __future__ import annotations

import argparse
import sys
import time
import uuid

import httpx

H = {"X-Requested-With": "aegistwin"}
ok_count = fail_count = 0


def check(name: str, cond: bool, detail: str = "") -> None:
    global ok_count, fail_count
    print(f"  [{'PASS' if cond else 'FAIL'}] {name}{(' – ' + detail) if detail else ''}")
    ok_count += cond
    fail_count += not cond


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("base", nargs="?", default="http://127.0.0.1:8000")
    ap.add_argument("--scenario", default="unauthorized_plc_change")
    ap.add_argument("--asset", default="CNC-01")
    ap.add_argument("--timeout", type=int, default=150)
    ap.add_argument("--insecure", action="store_true", help="skip TLS verification (local Caddy CA / self-signed test stacks only)")
    a = ap.parse_args()
    base = a.base.rstrip("/")
    print(f"Smoke test against {base}")

    with httpx.Client(base_url=base, headers=H, timeout=30, follow_redirects=True, verify=not a.insecure) as anon:
        r = anon.get("/healthz")
        check("liveness /healthz", r.status_code == 200)
        r = anon.get("/readyz")
        check("readiness /readyz (db + 5 models + engine)", r.status_code == 200, r.json().get("status", ""))
        check("unauthenticated API access is rejected", anon.get("/api/assets").status_code == 401)
        r = anon.get("/api/public/transparency")
        check("public transparency lists trained models", r.status_code == 200 and len(r.json()["models"]) == 5)

    # --- new user: registration, least privilege --------------------------------------------------------------
    with httpx.Client(base_url=base, headers=H, timeout=30, verify=not a.insecure) as viewer:
        email = f"smoke-{uuid.uuid4().hex[:8]}@example.com"
        r = viewer.post("/api/auth/register", json={"email": email, "name": "Smoke Test", "password": "Sm0ke-test-pass"})
        check("registration creates a viewer and starts a session", r.status_code == 201 and r.json()["user"]["role"] == "viewer", f"{r.status_code}")
        check("viewer can read operational data", viewer.get("/api/assets").status_code == 200)
        check("viewer is denied security events (RBAC)", viewer.get("/api/security/events").status_code == 403)
        check("viewer cannot launch scenarios (RBAC)", viewer.post("/api/simulation/run", json={"scenario": "bearing_degradation", "asset_id": "CNC-01"}).status_code == 403)
        check("CSRF header required for mutations", httpx.post(f"{base}/api/auth/logout").status_code == 403)
        viewer.post("/api/auth/logout")
        check("session invalid after logout", viewer.get("/api/auth/me").status_code == 401)
        bad = viewer.post("/api/auth/login", json={"email": email, "password": "wrong-password-1"})
        check("wrong password rejected generically", bad.status_code == 401)
        good = viewer.post("/api/auth/login", json={"email": email, "password": "Sm0ke-test-pass"})
        check("login works", good.status_code == 200)

    # --- guest demo: the full scenario -------------------------------------------------------------------------------
    with httpx.Client(base_url=base, headers=H, timeout=30, verify=not a.insecure) as c:
        r = c.post("/api/auth/demo")
        check("guest demo session", r.status_code == 200, r.json().get("user", {}).get("role", "") if r.status_code == 200 else str(r.status_code))
        assets = c.get("/api/assets").json()["assets"]
        machines = [x for x in assets if x["kind"] in ("machine", "robot")]
        check("≥10 simulated machines streaming live readings", len(machines) >= 10 and all(m["reading"] for m in machines), f"{len(machines)} machines")
        check("readings are labelled simulated", all(m["simulated"] for m in assets))
        pdm = c.get("/api/predictive-maintenance").json()
        check("failure-risk inference available", pdm["model"]["version"] is not None and all(x["failure_risk"] is not None for x in pdm["assets"]))
        wi = c.post("/api/predictive-maintenance/predict", json={"type": "L", "air_temp_k": 300, "process_temp_k": 308.2, "rpm": 1350, "torque_nm": 62, "tool_wear_min": 200})
        check("what-if inference API", wi.status_code == 200 and 0 <= wi.json()["failure_risk"] <= 1, f"risk={wi.json().get('failure_risk', 0):.2f}")
        check("RUL inference API", c.get("/api/rul/1").status_code == 200)
        for _ in range(15):  # right after a DB reset there are only a few seconds of history: wait for it instead of assuming warm data
            tel = c.get(f"/api/assets/{a.asset}/telemetry?minutes=5").json()
            if len(tel["points"]) > 3:
                break
            time.sleep(2)
        check("telemetry time-series from the database", len(tel["points"]) > 3, f"{len(tel['points'])} points")

        run = c.post("/api/simulation/run", json={"scenario": a.scenario, "asset_id": a.asset})
        check("scenario launched", run.status_code == 201, run.text[:120] if run.status_code != 201 else run.json()["id"])
        if run.status_code != 201:
            return 1
        rid, expected = run.json()["id"], run.json()["expected_verdict"]
        print(f"  … waiting for detection + correlation (expected verdict: {expected})")
        t0, incs = time.time(), []
        while time.time() - t0 < a.timeout:
            time.sleep(4)
            rr = c.get(f"/api/simulation/runs/{rid}").json()
            incs = rr["incidents"]
            if incs and time.time() - t0 > 45:
                break
        inc = max(incs, key=lambda i: i.get("risk_score") or 0) if incs else None
        check("an incident was created by the correlation engine", inc is not None, f"{time.time() - t0:.0f}s")
        if inc:
            check("evidence consolidated into a single incident (not fragmented)", len(incs) == 1, f"{len(incs)} incident(s): " + ", ".join(i["id"] for i in incs))
            rep = c.get(f"/api/incidents/{inc['id']}").json()
            sc = rep["report"]["scores"]
            print(f"     {inc['id']}: verdict={rep['verdict']} risk={rep['risk_score']} severity={rep['severity']} scores={sc}")
            check(f"verdict matches the scenario's expected verdict ({expected})", rep["verdict"] == expected)
            check("report has hypotheses, safe actions and caveats", bool(rep["report"]["hypotheses"]) and bool(rep["report"]["recommended_actions"]) and any("causation" in x for x in rep["report"]["caveats"]))
            g = rep["report"]["graph"]
            # one machine anomaly can legitimately be a one-node cluster; what must hold is that graph and evidence list agree, and clusters with >1 node have edges
            check("evidence graph consistent with the evidence list", len(g["nodes"]) >= 1 and {n["id"] for n in g["nodes"]} == {e["id"] for e in rep["report"]["evidence"]}
                  and (len(g["nodes"]) < 2 or len(g["edges"]) >= 1), f"{len(g['nodes'])} nodes, {len(g['edges'])} edges")
            check("markdown export", c.get(f"/api/incidents/{inc['id']}/report.md").status_code == 200)
        c.post(f"/api/simulation/runs/{rid}/stop")

    print(f"\n{ok_count} passed, {fail_count} failed")
    return 1 if fail_count else 0


if __name__ == "__main__":
    sys.exit(main())
