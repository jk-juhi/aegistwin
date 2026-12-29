"""Calibrates how the correlation engine turns an anomaly episode into an evidence *severity* (0..1).

The OCSVM score saturates at 1.0 for any persistent fault, so it cannot express "how bad". The magnitude of the deviation can: D = the largest
|robust z| of any monitored feature (median over the episode's strong readings). This script measures D for injected faults of known severity
and for the false-alarm episodes of a healthy run, so the mapping constants (SEV_D_FLOOR / SEV_D_FULL in services/evidence.py) are derived from data.
Writes data/reports/anomaly_severity_calibration.md. Run from outside the repo: python -I scripts/calibrate_anomaly_severity.py
"""
import numpy as np, pandas as pd, sys
sys.path.insert(0, __import__("os").path.dirname(__import__("os").path.abspath(__file__)))
from tune_alarm_rule import prep, episodes
from aegistwin.ml import registry
from aegistwin.ml.features import ANOM_FEATURES
from aegistwin.ml.train_anomaly import fault_plan
from aegistwin.sim.factory import generate_frame
art, _ = registry.load("anomaly_detector")

def dev(X):
    z = np.abs(art.robust_z(X[ANOM_FEATURES]))
    return z.max(axis=1)

rows=[]
for rot, sd in zip((0,1,2,3),(51,52,53,54)):
    plan = fault_plan(rot)
    X = prep(generate_frame(1900, seed=sd, faults=plan))
    s = art.score(X[ANOM_FEATURES]); D = dev(X)
    for f in plan:
        m = ((X.asset_id==f["asset_id"]) & (X.level>=0.15) & (s>=0.8)).to_numpy()
        if m.sum()>=8:
            rows.append((f["severity"], f["kind"], float(np.median(D[m])), float(np.percentile(D[m],90)), float(s[m].mean()), int(m.sum())))
df=pd.DataFrame(rows,columns=["sev","kind","D_med","D_p90","score","n"])
tab = df.groupby("sev")[["D_med","D_p90","score"]].agg(["min","median","max"]).round(1)
print(tab.to_string())
# healthy false-alarm rows under the CURRENT rule
Xh = prep(generate_frame(20000, seed=41)); sh = art.score(Xh[ANOM_FEATURES]); Dh = dev(Xh)
eps=[]
for a, idx in Xh.groupby("asset_id").indices.items():
    idx=np.sort(idx); sc=sh[idx]
    starts = episodes(sc, 8, 12, 0.8)
    for st in starts:
        seg = slice(st, st+20)
        m = sc[seg]>=0.8
        eps.append(float(np.median(Dh[idx][seg][m])) if m.any() else np.nan)
print("healthy FP episodes under 8/12@0.8:", len(eps), "D median per episode:", np.round(sorted(eps),1))
print("healthy all-row D quantiles", np.round(np.quantile(Dh,[.5,.9,.99,.999]),1))

from pathlib import Path
out = ["# Anomaly evidence severity – calibration (SIMULATED data)", "",
       "D = largest |robust z| over the monitored features, median over the episode's readings with score >= alarm cut. Faults: 4 seeds x 12 injected faults per simulator severity.", "",
       "| injected fault severity | D median (min–max of per-fault medians) |", "|---|---|"]
for sev, g in df.groupby("sev"):
    out.append(f"| {sev:.2f} | {g.D_med.median():.1f} ({g.D_med.min():.1f}–{g.D_med.max():.1f}), n={len(g)} |")
out += ["", f"Healthy-run false-alarm episodes under the runtime rule: n={len(eps)}, D per episode {np.round(sorted(eps),1).tolist()}.",
        f"Healthy rows overall: D quantiles 50/90/99/99.9% = {np.round(np.quantile(Dh,[.5,.9,.99,.999]),1).tolist()}.", "",
        "Reading: the single-feature deviation of a MILD fault overlaps the healthy tail, so deviation alone cannot separate them – persistence and the multivariate score do that (see alarm_rule_tuning.md). Deviation is used only to grade how bad a persistent alarm is: severity = 0.30 + 0.70 * clip((D - 8) / 22, 0, 1).", ""]
Path(__file__).resolve().parents[1].joinpath("data/reports/anomaly_severity_calibration.md").write_text("\n".join(out))
