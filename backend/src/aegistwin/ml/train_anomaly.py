"""Model 2 – Industrial anomaly detection (unsupervised, trained on HEALTHY telemetry only).

Training data: telemetry from the SIMULATED factory (healthy operation, rated-value-normalised features) – there is no public
multi-sensor dataset with the six sensors AEGISTWIN monitors, so this is a clearly-labelled *simulation-trained development
baseline*. Evaluation uses independent simulation seeds with injected faults (ground truth from the simulator). A secondary
benchmark on the real-world-style AI4I dataset (train on non-failures, detect failures) is reported separately.

Selection: best PR-AUC on a VALIDATION faulted run (seed 14) -> reported once on a separate TEST run (seed 13).
Operating threshold: 99.5th percentile of healthy-validation scores (i.e. the false-alarm budget is set WITHOUT looking at faults).
"""
from __future__ import annotations

import argparse
import time

import numpy as np
import pandas as pd
from sklearn.ensemble import IsolationForest
from sklearn.metrics import average_precision_score, roc_auc_score
from sklearn.neural_network import MLPRegressor
from sklearn.preprocessing import StandardScaler
from sklearn.svm import OneClassSVM

from ..sim.factory import FAULT_KINDS, generate_frame
from ..sim.topology import MACHINES
from . import registry
from .artifacts import AnomalyArtifact
from .common import load_split
from .drift import reference_from_frame
from .features import ANOM_FEATURES, PDM_FEATURES, build_anomaly_features
from .metrics import binary_report, fmt

NAME = "anomaly_detector"
QUANTILE = 0.995
SEVERITIES = [0.2, 0.35, 0.5, 0.7, 1.0]   # mild .. severe: mild faults are deliberately hard
LABEL_LEVEL = 0.15             # ticks with fault level >= this are positives; 0 < level < this is ambiguous onset and dropped


def fault_plan(rotation: int, severity_offset: float = 0.0) -> list[dict]:
    plan = []
    for i, m in enumerate(MACHINES):
        plan.append({"kind": FAULT_KINDS[(i + rotation) % len(FAULT_KINDS)], "asset_id": m.id, "start": 250 + 35 * i, "ramp_s": 40,
                     "hold_s": 220, "severity": float(np.clip(SEVERITIES[(i * 3 + rotation) % len(SEVERITIES)] + severity_offset, 0.1, 1.0))})
    return plan


def prep(df: pd.DataFrame) -> pd.DataFrame:
    df = df[df.status == "running"].copy()
    X = build_anomaly_features(df)
    X["asset_id"], X["ts"], X["level"] = df.asset_id.to_numpy(), df.ts.to_numpy(), df.sim_fault_level.to_numpy()
    return X.reset_index(drop=True)


def labelled(X: pd.DataFrame) -> pd.DataFrame:
    keep = (X.level == 0) | (X.level >= LABEL_LEVEL)  # drop ambiguous onset ramp
    out = X[keep].copy()
    out["y"] = (out.level >= LABEL_LEVEL).astype(int)
    out["peak"] = X.groupby("asset_id")["level"].transform("max")[keep]
    return out


def fit_family(family: str, Zh: np.ndarray, seed: int = 0):
    if family == "isolation_forest":
        return IsolationForest(n_estimators=300, max_samples=512, contamination="auto", random_state=seed, n_jobs=8).fit(Zh)
    if family == "one_class_svm":
        idx = np.random.default_rng(seed).choice(len(Zh), min(5000, len(Zh)), replace=False)
        return OneClassSVM(kernel="rbf", gamma="scale", nu=0.02).fit(Zh[idx])
    if family == "autoencoder":
        # MLP reconstruction autoencoder with a 3-unit bottleneck (scikit-learn; identical objective to a dense AE)
        return MLPRegressor(hidden_layer_sizes=(10, 3, 10), activation="tanh", max_iter=600, random_state=seed, early_stopping=True, n_iter_no_change=20).fit(Zh, Zh)
    raise ValueError(family)


def alarm_rule(score: np.ndarray, asset: np.ndarray) -> np.ndarray:
    """Training-time evaluation rule (>= 3 of the last 5 readings score >= 0.5). Kept unchanged so stored model evaluations stay comparable; the *runtime* alarm rule is
    configured in core/config.py (alarm_hits_k / alarm_window_n / alarm_score_cut) and measured in scripts/tune_alarm_rule.py – see docs/ML.md."""
    s = pd.Series((score >= 0.5).astype(float))
    return (s.groupby(asset).transform(lambda x: x.rolling(5, min_periods=3).sum()) >= 3).to_numpy()


def detection_delays(X: pd.DataFrame, alarm: np.ndarray) -> dict:
    delays, missed = [], 0
    X = X.assign(alarm=alarm)
    for a, g in X.groupby("asset_id"):
        g = g.sort_values("ts")
        onset = g[g.level > 0]
        if onset.empty:
            continue
        t_on = onset.ts.iloc[0]  # true fault start (not the label threshold)
        hits = g[(g.ts >= t_on) & g.alarm]
        if hits.empty:
            missed += 1
        else:
            delays.append(float(hits.ts.iloc[0] - t_on))
    return {"faults": len(delays) + missed, "detected": len(delays), "median_delay_s": float(np.median(delays)) if delays else None,
            "p90_delay_s": float(np.percentile(delays, 90)) if delays else None}


def main(promote: bool = True) -> dict:
    t0 = time.time()
    Xh = prep(generate_frame(2400, seed=11))
    Xhv = prep(generate_frame(1500, seed=12))
    Xval = labelled(prep(generate_frame(1900, seed=14, faults=fault_plan(1))))
    Xte = labelled(prep(generate_frame(1900, seed=13, faults=fault_plan(0, 0.0))))
    Xte_all = prep(generate_frame(1900, seed=13, faults=fault_plan(0, 0.0)))  # for the persistence-rule / delay evaluation
    Xhealthy_test = prep(generate_frame(1900, seed=15))

    scaler = StandardScaler().fit(Xh[ANOM_FEATURES])
    Zh = scaler.transform(Xh[ANOM_FEATURES])
    med = Xh[ANOM_FEATURES].median().to_numpy()
    mad = (1.4826 * (Xh[ANOM_FEATURES] - med).abs().median()).clip(lower=1e-3).to_numpy()

    results, arts = {}, {}
    for fam in ("isolation_forest", "one_class_svm", "autoencoder"):
        det = fit_family(fam, Zh)
        proto = AnomalyArtifact(fam, scaler, det, 0.0, 1.0, ANOM_FEATURES, med, mad, QUANTILE)
        hv = proto.raw(Xhv)
        thr = float(np.quantile(hv, QUANTILE))
        scale = float(max(hv.std(), 1e-6))
        art = AnomalyArtifact(fam, scaler, det, thr, scale, ANOM_FEATURES, med, mad, QUANTILE)
        arts[fam] = art
        sv, st = art.score(Xval[ANOM_FEATURES]), art.score(Xte[ANOM_FEATURES])
        rep = binary_report(Xte.y.to_numpy(), st, 0.5)
        sa = art.score(Xte_all[ANOM_FEATURES])
        alarm = alarm_rule(sa, Xte_all.asset_id.to_numpy())
        healthy_alarm = alarm_rule(art.score(Xhealthy_test[ANOM_FEATURES]), Xhealthy_test.asset_id.to_numpy())
        bins = pd.cut(Xte.peak[Xte.y == 1], [0.1, 0.4, 0.7, 1.01], labels=["mild (<0.4)", "moderate (0.4-0.7)", "severe (>=0.7)"])
        pred_pos = (st >= 0.5)
        rec_sev = {str(b): float(pred_pos[(Xte.y == 1).to_numpy()][(bins == b).to_numpy()].mean()) for b in bins.cat.categories if (bins == b).any()}
        results[fam] = {"recall_by_severity": rec_sev,
            "val_pr_auc": float(average_precision_score(Xval.y, sv)), "val_roc_auc": float(roc_auc_score(Xval.y, sv)),
            "test_per_tick": rep, "threshold_raw": thr,
            "test_alarm_rule": {**detection_delays(Xte_all, alarm), "false_alarms_per_1000_healthy_ticks": float(1000 * healthy_alarm.mean())},
        }
        print(f"  {fam}: val PR-AUC {results[fam]['val_pr_auc']:.3f}  test F1 {rep['f1']:.3f}  delay {results[fam]['test_alarm_rule']['median_delay_s']}")

    for fam, a in arts.items():  # validation F1 at the operating point = tie-breaker when PR-AUCs are equal to 3 d.p.
        results[fam]["val_f1"] = binary_report(Xval.y.to_numpy(), a.score(Xval[ANOM_FEATURES]), 0.5)["f1"]
    selected = max(results, key=lambda k: (round(results[k]["val_pr_auc"], 3), results[k]["val_f1"]))

    # ---- secondary benchmark on AI4I (real-dataset sanity check, different feature space) --------------------
    tr, te = load_split("ai4i2020", "train"), load_split("ai4i2020", "test")
    normal = tr[tr.machine_failure == 0]
    nv = normal.sample(frac=0.2, random_state=1)
    nt = normal.drop(nv.index)
    sc2 = StandardScaler().fit(nt[PDM_FEATURES])
    ai4i = {}
    for fam in results:
        det = fit_family(fam, sc2.transform(nt[PDM_FEATURES]))
        tmp = AnomalyArtifact(fam, sc2, det, 0.0, 1.0, PDM_FEATURES, np.zeros(len(PDM_FEATURES)), np.ones(len(PDM_FEATURES)))
        thr = float(np.quantile(tmp.raw(nv), 0.99))
        raw = tmp.raw(te)
        ai4i[fam] = {k: v for k, v in binary_report(te.machine_failure.to_numpy(), raw, thr).items() if k not in ("brier", "threshold")}
    metrics = {
        "task": "unsupervised anomaly detection on rated-value-normalised telemetry", "training_data": "SIMULATED healthy telemetry (seed 11)",
        "selected_family": selected, "selection_criterion": "best PR-AUC on validation fault run (seed 14); ties broken by validation F1",
        "false_alarm_budget": f"threshold at the {QUANTILE:.1%} quantile of healthy validation scores", "families": results,
        "selected_test": results[selected]["test_per_tick"], "selected_alarm_rule": results[selected]["test_alarm_rule"],
        "ai4i_benchmark": ai4i, "features": ANOM_FEATURES, "train_rows": len(Xh), "train_seconds": round(time.time() - t0, 1),
        "limitations": "Trained and evaluated on SIMULATED data whose fault physics were written by the same authors; results show the pipeline works, "
                       "NOT that it will detect real machine faults. Re-train on authorised customer baselines before operational use.",
    }
    md = [f"# Anomaly detection – evaluation (`{NAME}`)", "", f"Selected family: **{selected}**. Training data: simulated healthy telemetry ({len(Xh)} running rows).", "",
          "## Per-tick evaluation on held-out simulated fault run (seed 13)", "",
          "| Family | Val PR-AUC | Test precision | Test recall | Test F1 | Test ROC-AUC | Test PR-AUC |", "|---|---|---|---|---|---|---|"]
    for k, r in results.items():
        t = r["test_per_tick"]
        md.append(f"| {k} | {r['val_pr_auc']:.3f} | {fmt(t['precision'])} | {fmt(t['recall'])} | {fmt(t['f1'])} | {fmt(t['roc_auc'])} | {fmt(t['pr_auc'])} |")
    md += ["", "## Recall by fault severity (per tick, test run) – mild faults are intentionally hard", "", "| Family | mild (<0.4) | moderate (0.4-0.7) | severe (>=0.7) |", "|---|---|---|---|"]
    for k, r in results.items():
        rs = r["recall_by_severity"]
        md.append(f"| {k} | " + " | ".join(fmt(rs.get(b)) for b in ("mild (<0.4)", "moderate (0.4-0.7)", "severe (>=0.7)")) + " |")
    md += ["", "## Runtime alarm rule (>=3 of last 5 ticks above threshold) – delay from true fault start & false alarms", "",
           "| Family | Faults | Detected | Median delay (s) | P90 delay (s) | False alarms / 1000 healthy ticks |", "|---|---|---|---|---|---|"]
    for k, r in results.items():
        a = r["test_alarm_rule"]
        md.append(f"| {k} | {a['faults']} | {a['detected']} | {fmt(a['median_delay_s'], 1)} | {fmt(a['p90_delay_s'], 1)} | {a['false_alarms_per_1000_healthy_ticks']:.2f} |")
    md += ["", "## Secondary benchmark: AI4I 2020 (train on non-failures only, detect failures)", "", "| Family | Precision | Recall | F1 | ROC-AUC | PR-AUC |", "|---|---|---|---|---|---|"]
    for k, r in ai4i.items():
        md.append(f"| {k} | {fmt(r['precision'])} | {fmt(r['recall'])} | {fmt(r['f1'])} | {fmt(r['roc_auc'])} | {fmt(r['pr_auc'])} |")
    md += ["", "## Caveats", "", metrics["limitations"], ""]
    version = registry.new_version("sim" + str(11))
    registry.register(NAME, arts[selected], version=version, metrics=metrics, report_md="\n".join(md), promote=promote, kind="baseline",
                      meta={"family": selected, "dataset": "simulated healthy telemetry", "features": ANOM_FEATURES, "task": "anomaly_detection", "drift_reference": reference_from_frame(Xh, ANOM_FEATURES),
                            "headline": {k: metrics["selected_test"][k] for k in ("precision", "recall", "f1", "roc_auc", "pr_auc")},
                            "note": "development baseline trained on simulated data"})
    print(f"registered {NAME}:{version} selected={selected}")
    return metrics


if __name__ == "__main__":
    ap = argparse.ArgumentParser()
    ap.add_argument("--no-promote", action="store_true")
    main(promote=not ap.parse_args().no_promote)
