"""Model 4 – Defensive cybersecurity detection.

4a. `cyber_event_classifier`: multi-class network-connection classification (normal / dos / probe / r2l / u2r) on KDD Cup 99
    (deduplicated, stratified split). Plus an Isolation-Forest novelty detector trained on normal traffic only.
4b. `auth_anomaly_detector`: abnormal-authentication detection (Isolation Forest, trained on SIMULATED benign auth logs; evaluated on
    simulated attack episodes: brute force, off-hours login from a new IP, lateral movement).
Rule-based detections (with MITRE ATT&CK mapping) live in `aegistwin.detection.rules` and are combined with these models at runtime.
"""
from __future__ import annotations

import argparse
import time

import numpy as np
import pandas as pd
from sklearn.compose import ColumnTransformer
from sklearn.ensemble import IsolationForest, RandomForestClassifier
from sklearn.metrics import (
    accuracy_score,
    average_precision_score,
    classification_report,
    confusion_matrix,
    f1_score,
    roc_auc_score,
)
from sklearn.model_selection import StratifiedKFold, cross_val_predict
from sklearn.pipeline import Pipeline
from sklearn.preprocessing import OrdinalEncoder, StandardScaler

from ..detection.auth import AUTH_FEATURES, AuthTracker
from ..sim.events import AuthLogSimulator, RawEvent
from . import registry
from .artifacts import AuthArtifact, CyberArtifact, SampleWeightedXGB
from .common import load_manifest, load_split
from .features import KDD_CATEGORICAL, KDD_COLUMNS
from .metrics import binary_report, fmt

SEED = 42
CLASSES = ["normal", "dos", "probe", "r2l", "u2r"]
NUM = [c for c in KDD_COLUMNS if c not in KDD_CATEGORICAL]


def preproc() -> ColumnTransformer:
    return ColumnTransformer([("cat", OrdinalEncoder(handle_unknown="use_encoded_value", unknown_value=-1), KDD_CATEGORICAL)], remainder="passthrough")


def train_classifier(data_version: str, promote: bool = True) -> dict:
    t0 = time.time()
    tr, te = load_split("kddcup99", "train"), load_split("kddcup99", "test")
    ytr = tr["category"].map(CLASSES.index).to_numpy()
    yte = te["category"].map(CLASSES.index).to_numpy()
    Xtr, Xte = tr[KDD_COLUMNS], te[KDD_COLUMNS]
    cands = {
        "random_forest": Pipeline([("pre", preproc()), ("clf", RandomForestClassifier(n_estimators=250, min_samples_leaf=1, class_weight="balanced_subsample", n_jobs=8, random_state=SEED))]),
        "xgboost": Pipeline([("pre", preproc()), ("clf", SampleWeightedXGB(n_estimators=300, max_depth=7, learning_rate=0.1, subsample=0.9, colsample_bytree=0.8,
                                                                            n_jobs=8, random_state=SEED, tree_method="hist", objective="multi:softprob"))]),
    }
    cv_res, fitted = {}, {}
    cv = StratifiedKFold(3, shuffle=True, random_state=SEED)
    for name, pipe in cands.items():
        oof = cross_val_predict(pipe, Xtr, ytr, cv=cv)
        cv_res[name] = {"cv_macro_f1": float(f1_score(ytr, oof, average="macro")), "cv_accuracy": float(accuracy_score(ytr, oof))}
        fitted[name] = pipe.fit(Xtr, ytr)
        print(f"  {name}: CV macro-F1 {cv_res[name]['cv_macro_f1']:.4f}")
    selected = max(cv_res, key=lambda k: cv_res[k]["cv_macro_f1"])

    test_res = {}
    for name, m in fitted.items():
        pred = m.predict(Xte)
        P = m.predict_proba(Xte)
        rep = classification_report(yte, pred, labels=range(5), target_names=CLASSES, output_dict=True, zero_division=0)
        attack_score = 1 - P[:, 0]
        test_res[name] = {
            "accuracy": float(accuracy_score(yte, pred)), "macro_f1": float(f1_score(yte, pred, average="macro")),
            "per_class": {c: {k: float(rep[c][k]) for k in ("precision", "recall", "f1-score", "support")} for c in CLASSES},
            "confusion_matrix": confusion_matrix(yte, pred, labels=range(5)).tolist(),
            "binary_attack_vs_normal": {"roc_auc": float(roc_auc_score(yte != 0, attack_score)), "pr_auc": float(average_precision_score(yte != 0, attack_score))},
        }

    # novelty detector (normal traffic only) -- evaluated as attack-vs-normal anomaly detection
    normal = tr[tr.category == "normal"]
    nv = normal.sample(frac=0.2, random_state=1)
    nt = normal.drop(nv.index)
    nov = Pipeline([("pre", preproc()), ("scale", StandardScaler()), ("iso", IsolationForest(n_estimators=300, max_samples=1024, random_state=SEED, n_jobs=8))]).fit(nt[KDD_COLUMNS])
    nov_thr = float(np.quantile(-nov.score_samples(nv[KDD_COLUMNS]), 0.99))
    ns = -nov.score_samples(Xte)
    per_cat = {c: float((ns[yte == i] >= nov_thr).mean()) for i, c in enumerate(CLASSES)}
    novelty = {"roc_auc": float(roc_auc_score(yte != 0, ns)), "pr_auc": float(average_precision_score(yte != 0, ns)), "threshold": nov_thr,
               "flag_rate_by_class": per_cat, "note": "threshold = 99th percentile of held-out normal training scores (1 % nominal false-positive rate)"}

    metrics = {"task": "network connection classification (5 classes)", "dataset": "kddcup99", "dataset_version": data_version, "selected_family": selected,
               "selection_criterion": "best 3-fold CV macro-F1 on training split", "cv": cv_res, "test": test_res, "selected_test": test_res[selected],
               "novelty_detector": novelty, "train_rows": len(tr), "test_rows": len(te), "train_seconds": round(time.time() - t0, 1),
               "limitations": "KDD Cup 99 is a 1998-99 simulated benchmark; scores indicate benchmark performance only. u2r/r2l have very few examples; their per-class "
                              "metrics are high-variance. In AEGISTWIN, test-split records are replayed as events on SIMULATED assets (origin: dataset_replay:kddcup99)."}
    md = ["# Cyber event classifier – evaluation (`cyber_event_classifier`)", "", f"Dataset: KDD Cup 99, 10 % (deduplicated; version `{data_version}`, CC BY 4.0). Selected family: **{selected}**.", "",
          "## CV (train)", "", "| Model | CV macro-F1 | CV accuracy |", "|---|---|---|"] + [f"| {k} | {v['cv_macro_f1']:.4f} | {v['cv_accuracy']:.4f} |" for k, v in cv_res.items()]
    md += ["", f"## Held-out test ({len(te)} records) – evaluated once", "", "| Model | Accuracy | Macro-F1 | Attack-vs-normal ROC-AUC | PR-AUC |", "|---|---|---|---|---|"]
    md += [f"| {k} | {v['accuracy']:.4f} | {v['macro_f1']:.4f} | {v['binary_attack_vs_normal']['roc_auc']:.4f} | {v['binary_attack_vs_normal']['pr_auc']:.4f} |" for k, v in test_res.items()]
    sel = test_res[selected]
    md += ["", f"### Per-class ({selected})", "", "| Class | Precision | Recall | F1 | Support |", "|---|---|---|---|---|"]
    md += [f"| {c} | {v['precision']:.3f} | {v['recall']:.3f} | {v['f1-score']:.3f} | {int(v['support'])} |" for c, v in sel["per_class"].items()]
    md += ["", "Confusion matrix (rows = true, cols = predicted; order: " + ", ".join(CLASSES) + ")", "", "```"] + [str(r) for r in sel["confusion_matrix"]] + ["```", "",
           "## Novelty detector (Isolation Forest on normal traffic only)", "", f"ROC-AUC {novelty['roc_auc']:.3f}, PR-AUC {novelty['pr_auc']:.3f}. Flag rate by true class at the 1 % FPR threshold: " + ", ".join(f"{k} {v:.1%}" for k, v in per_cat.items()),
           "", "## Caveats", "", metrics["limitations"], ""]

    art = CyberArtifact(classifier=fitted[selected], classes=CLASSES, features=KDD_COLUMNS, novelty=nov, novelty_threshold=nov_thr, family=selected)
    version = registry.new_version(data_version)
    registry.register("cyber_event_classifier", art, version=version, metrics=metrics, report_md="\n".join(md), kind="trained", promote=promote,
                      meta={"family": selected, "dataset": "kddcup99", "dataset_version": data_version, "task": "security_event_classification",
                            "headline": {"accuracy": sel["accuracy"], "macro_f1": sel["macro_f1"], "attack_roc_auc": sel["binary_attack_vs_normal"]["roc_auc"]}})
    print(f"registered cyber_event_classifier:{version} selected={selected} macro-F1={sel['macro_f1']:.4f}")
    return metrics


# ----------------------------------------------------------------------------------------------------
def auth_frame(seed: int, n_ticks: int, attacks: bool) -> pd.DataFrame:
    sim = AuthLogSimulator(seed)
    tracker = AuthTracker()
    rng = np.random.default_rng(seed + 100)
    t0 = 1_700_000_000.0
    events: list[RawEvent] = []
    for i in range(n_ticks):
        events += sim.baseline(t0 + i)
    if attacks:
        for k in range(24):
            ts = t0 + float(rng.integers(300, n_ticks - 60))
            kind = k % 3
            events += (sim.brute_force(ts, user=str(rng.choice(["admin.rossi", "eng.chen", "op.martinez"])), attempts=int(rng.integers(8, 20)),
                                       succeed=bool(rng.random() < 0.6), ip=str(rng.choice(["203.0.113.45", "198.51.100.77"])), hour=float(rng.choice([3.0, 12.0, 23.0]))) if kind == 0 else
                       sim.off_hours_new_ip(ts, user=str(rng.choice(["eng.chen", "admin.rossi", "tech.okafor"]))) if kind == 1 else
                       sim.lateral_movement(ts, user=str(rng.choice(["admin.rossi", "eng.chen"]))))
    events.sort(key=lambda e: e.ts)
    rows = []
    for ev in events:
        f = tracker.observe(ev)
        if f is None:
            continue
        if ev.attrs.get("sim_label", 0) == 0:
            tracker.learn(ev)  # training/eval harness only: baseline traffic defines "known" IPs
        rows.append({**f, "y": int(ev.attrs.get("sim_label", 0)), "ts": ev.ts})
    return pd.DataFrame(rows)


def train_auth(promote: bool = True) -> dict:
    t0 = time.time()
    # the benign generator is per-user and paced (see AuthLogSimulator.baseline), so it needs more ticks than before to yield a comparable number of events
    base = auth_frame(21, 40000, attacks=False)
    warm = base.iloc[100:]  # first events lack history -> exclude warm-up
    val = auth_frame(22, 20000, attacks=False).iloc[60:]
    test = auth_frame(23, 25000, attacks=True).iloc[60:]
    scaler = StandardScaler().fit(warm[AUTH_FEATURES])
    iso = IsolationForest(n_estimators=300, contamination="auto", random_state=SEED, n_jobs=8).fit(scaler.transform(warm[AUTH_FEATURES]))
    raw_val = -iso.score_samples(scaler.transform(val[AUTH_FEATURES]))
    thr, scale = float(np.quantile(raw_val, 0.995)), float(max(raw_val.std(), 1e-6))
    med = warm[AUTH_FEATURES].median().to_numpy()
    mad = (1.4826 * (warm[AUTH_FEATURES] - med).abs().median()).clip(lower=0.25).to_numpy()
    art = AuthArtifact(iso, scaler, AUTH_FEATURES, thr, scale, med, mad)
    s = art.score(test[AUTH_FEATURES])
    rep = binary_report(test.y.to_numpy(), s, 0.5)
    fp_rate = float((art.score(val[AUTH_FEATURES]) >= 0.5).mean())
    metrics = {"task": "abnormal authentication event detection (event level)", "training_data": "SIMULATED benign auth logs", "model": "isolation_forest",
               "test": rep, "benign_false_positive_rate": fp_rate, "test_events": len(test), "test_attack_events": int(test.y.sum()), "features": AUTH_FEATURES,
               "train_seconds": round(time.time() - t0, 1),
               "limitations": "Trained and evaluated on simulated auth logs with three attack patterns written by the same authors. Real environments need local baselines; "
                              "rule-based detections run alongside this model."}
    md = ["# Auth anomaly detector – evaluation (`auth_anomaly_detector`)", "", "Isolation Forest trained on SIMULATED benign authentication events; threshold at the 99.5th percentile of benign validation scores.", "",
          "| Precision | Recall | F1 | ROC-AUC | PR-AUC | Benign FPR |", "|---|---|---|---|---|---|",
          f"| {fmt(rep['precision'])} | {fmt(rep['recall'])} | {fmt(rep['f1'])} | {fmt(rep['roc_auc'])} | {fmt(rep['pr_auc'])} | {fp_rate:.4f} |", "",
          f"Test: {len(test)} events, {int(test.y.sum())} attack events (brute force, off-hours new-IP login, lateral movement). Confusion: {rep['confusion_matrix']}", "", "## Caveats", "", metrics["limitations"], ""]
    version = registry.new_version("simauth")
    registry.register("auth_anomaly_detector", art, version=version, metrics=metrics, report_md="\n".join(md), kind="baseline", promote=promote,
                      meta={"family": "isolation_forest", "dataset": "simulated benign auth logs", "task": "auth_anomaly", "note": "development baseline trained on simulated data",
                            "headline": {k: rep[k] for k in ("precision", "recall", "f1", "roc_auc", "pr_auc")}})
    print(f"registered auth_anomaly_detector:{version} P={rep['precision']:.3f} R={rep['recall']:.3f} F1={rep['f1']:.3f} benignFPR={fp_rate:.4f}")
    return metrics


if __name__ == "__main__":
    ap = argparse.ArgumentParser()
    ap.add_argument("--only", choices=["classifier", "auth"])
    ap.add_argument("--no-promote", action="store_true")
    a = ap.parse_args()
    if a.only != "auth":
        train_classifier(load_manifest("kddcup99")["version"], promote=not a.no_promote)
    if a.only != "classifier":
        train_auth(promote=not a.no_promote)
