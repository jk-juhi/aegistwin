"""Model 1 – Predictive maintenance (machine failure risk), trained on AI4I 2020.

Protocol (no test-set peeking):
  1. For each family (RandomForest, GradientBoosting, XGBoost) tune hyper-parameters with RandomizedSearchCV on the TRAIN split
     (stratified 5-fold, scoring = average precision, because failures are only ~3.4 % of rows).
  2. Select the family with the best cross-validated PR-AUC.
  3. Calibrate probabilities (sigmoid, 5-fold) and choose the operating threshold maximising F1 on out-of-fold TRAIN predictions.
  4. Evaluate every family exactly once on the held-out TEST split (selection already frozen) and write the report.
"""
from __future__ import annotations

import argparse
import time

import numpy as np
from scipy.stats import loguniform, randint, uniform
from sklearn.calibration import CalibratedClassifierCV
from sklearn.ensemble import GradientBoostingClassifier, RandomForestClassifier
from sklearn.impute import SimpleImputer
from sklearn.inspection import permutation_importance
from sklearn.model_selection import RandomizedSearchCV, StratifiedKFold, cross_val_predict
from sklearn.pipeline import Pipeline
from sklearn.preprocessing import StandardScaler
from xgboost import XGBClassifier

from . import registry
from .artifacts import PdmArtifact
from .common import load_manifest, load_split
from .drift import reference_from_frame
from .features import PDM_FEATURES
from .metrics import best_f1_threshold, binary_report, binary_table

SEED = 42
NAME = "pdm_failure_risk"


def _pipe(clf) -> Pipeline:
    return Pipeline([("impute", SimpleImputer(strategy="median")), ("scale", StandardScaler()), ("clf", clf)])


def candidates(pos_weight: float) -> dict[str, tuple[Pipeline, dict]]:
    return {
        "random_forest": (_pipe(RandomForestClassifier(class_weight="balanced_subsample", n_jobs=-1, random_state=SEED)), {
            "clf__n_estimators": randint(200, 600), "clf__max_depth": randint(4, 16), "clf__min_samples_leaf": randint(1, 12),
            "clf__max_features": uniform(0.3, 0.7)}),
        "gradient_boosting": (_pipe(GradientBoostingClassifier(random_state=SEED)), {
            "clf__n_estimators": randint(100, 400), "clf__learning_rate": loguniform(0.02, 0.3), "clf__max_depth": randint(2, 5),
            "clf__subsample": uniform(0.6, 0.4)}),
        "xgboost": (_pipe(XGBClassifier(eval_metric="aucpr", n_jobs=8, random_state=SEED, scale_pos_weight=pos_weight, tree_method="hist")), {
            "clf__n_estimators": randint(150, 500), "clf__learning_rate": loguniform(0.02, 0.3), "clf__max_depth": randint(2, 7),
            "clf__subsample": uniform(0.6, 0.4), "clf__colsample_bytree": uniform(0.6, 0.4), "clf__min_child_weight": randint(1, 8)}),
    }


def main(promote: bool = True) -> dict:
    t0 = time.time()
    train, test = load_split("ai4i2020", "train"), load_split("ai4i2020", "test")
    data_version = load_manifest("ai4i2020")["version"]
    Xtr, ytr = train[PDM_FEATURES], train["machine_failure"].to_numpy()
    Xte, yte = test[PDM_FEATURES], test["machine_failure"].to_numpy()
    cv = StratifiedKFold(5, shuffle=True, random_state=SEED)
    pos_weight = float((ytr == 0).sum() / (ytr == 1).sum())

    search_results, fitted = {}, {}
    for name, (pipe, space) in candidates(pos_weight).items():
        rs = RandomizedSearchCV(pipe, space, n_iter=14, scoring="average_precision", cv=cv, random_state=SEED, n_jobs=1 if name == "xgboost" else 4, refit=True)
        rs.fit(Xtr, ytr)
        search_results[name] = {"cv_pr_auc": float(rs.best_score_), "best_params": {k: (float(v) if isinstance(v, (np.floating, float)) else int(v) if isinstance(v, (np.integer, int)) else v) for k, v in rs.best_params_.items()}}
        fitted[name] = rs.best_estimator_
        print(f"  {name}: CV PR-AUC {rs.best_score_:.4f}")

    selected = max(search_results, key=lambda k: search_results[k]["cv_pr_auc"])

    # calibrated final models for every family (so the test table is apples-to-apples), threshold from OOF train predictions
    test_rows, finals = {}, {}
    for name in search_results:
        cal = CalibratedClassifierCV(fitted[name], method="sigmoid", cv=5)
        oof = cross_val_predict(cal, Xtr, ytr, cv=cv, method="predict_proba")[:, 1]
        thr = best_f1_threshold(ytr, oof)
        cal.fit(Xtr, ytr)
        finals[name] = (cal, thr)
        test_rows[name] = binary_report(yte, cal.predict_proba(Xte)[:, 1], thr)

    cal, thr = finals[selected]
    perm = permutation_importance(cal, Xte, yte, scoring="average_precision", n_repeats=10, random_state=SEED, n_jobs=4)
    importance = sorted(({"feature": f, "pr_auc_drop": float(m), "std": float(s)} for f, m, s in zip(PDM_FEATURES, perm.importances_mean, perm.importances_std, strict=True)), key=lambda d: -d["pr_auc_drop"])

    metrics = {
        "task": "binary classification – machine failure within the AI4I operating record", "dataset": "ai4i2020", "dataset_version": data_version,
        "selected_family": selected, "selection_criterion": "best 5-fold CV PR-AUC on the training split",
        "cv": search_results, "test": test_rows, "selected_test": test_rows[selected], "permutation_importance": importance,
        "train_rows": len(train), "test_rows": len(test), "seed": SEED, "train_seconds": round(time.time() - t0, 1),
        "limitations": "AI4I is a synthetic dataset whose failure labels follow explicit threshold rules; scores reflect rule recovery, not field accuracy. "
                       "Inference on AEGISTWIN's SIMULATED telemetry applies the model outside its training distribution (domain gap).",
    }
    md = [f"# Predictive maintenance – evaluation (`{NAME}`)", "", f"Dataset: AI4I 2020 (version `{data_version}`, CC BY 4.0). Selected family: **{selected}** (best CV PR-AUC).", "",
          "## Cross-validated model selection (train split, 5-fold, scoring = PR-AUC)", "", "| Family | CV PR-AUC |", "|---|---|"]
    md += [f"| {k} | {v['cv_pr_auc']:.4f} |" for k, v in search_results.items()]
    md += ["", f"## Held-out test results ({len(test)} rows, {int(yte.sum())} failures) – evaluated once, after selection", "", binary_table(test_rows), "",
           f"Operating threshold (selected model): {thr:.3f}, chosen on out-of-fold training predictions.", "", "## Permutation importance (test, PR-AUC drop)", "",
           "| Feature | Δ PR-AUC |", "|---|---|"] + [f"| {d['feature']} | {d['pr_auc_drop']:.4f} |" for d in importance]
    md += ["", "## Caveats", "", metrics["limitations"], ""]

    art = PdmArtifact(model=cal, features=PDM_FEATURES, threshold=thr, medians=Xtr.median().to_dict(), family=selected)
    version = registry.new_version(data_version)
    registry.register(NAME, art, version=version, metrics=metrics, report_md="\n".join(md), promote=promote, kind="trained",
                      meta={"family": selected, "dataset": "ai4i2020", "dataset_version": data_version, "features": PDM_FEATURES, "seed": SEED,
                            "task": "failure_risk", "drift_reference": reference_from_frame(Xtr, PDM_FEATURES), "headline": {k: metrics["selected_test"][k] for k in ("precision", "recall", "f1", "roc_auc", "pr_auc")}})
    print(f"registered {NAME}:{version}  selected={selected}  test PR-AUC={metrics['selected_test']['pr_auc']:.4f} F1={metrics['selected_test']['f1']:.4f}")
    return metrics


if __name__ == "__main__":
    ap = argparse.ArgumentParser()
    ap.add_argument("--no-promote", action="store_true")
    main(promote=not ap.parse_args().no_promote)
