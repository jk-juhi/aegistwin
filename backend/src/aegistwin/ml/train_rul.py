"""Model 3 – Remaining useful life (RUL) on NASA C-MAPSS FD001.

Candidates: Ridge (baseline), RandomForest, GradientBoosting, XGBoost on causal rolling-window features (the window features make the
model sequence-aware without a recurrent network). Selection: GroupKFold(5) by engine on TRAIN. Test: official FD001 test set,
last observed cycle per engine vs RUL_FD001.txt (evaluated once). Uncertainty: Mondrian split-conformal intervals (per predicted-RUL
bin) calibrated on 20 held-out TRAIN engines; empirical coverage on the official test set is reported rather than assumed.
"""
from __future__ import annotations

import argparse
import time

import numpy as np
from sklearn.ensemble import GradientBoostingRegressor, RandomForestRegressor
from sklearn.linear_model import Ridge
from sklearn.model_selection import GroupKFold
from sklearn.preprocessing import MinMaxScaler
from xgboost import XGBRegressor

from . import registry
from .artifacts import RulArtifact
from .common import load_manifest, load_split
from .features import RUL_CLIP, build_rul_features

NAME = "rul_estimator"
SEED = 42
WINDOW = 30
BINS = [30.0, 70.0, 110.0]
COVERAGE = 0.80


def nasa_score(pred: np.ndarray, true: np.ndarray) -> float:
    d = pred - true
    return float(np.sum(np.where(d < 0, np.exp(-d / 13) - 1, np.exp(d / 10) - 1)))


def rmse(a, b) -> float:
    return float(np.sqrt(np.mean((np.asarray(a) - np.asarray(b)) ** 2)))


def models() -> dict:
    return {
        "ridge": Ridge(alpha=3.0),
        "random_forest": RandomForestRegressor(n_estimators=300, min_samples_leaf=5, max_features=0.5, n_jobs=8, random_state=SEED),
        "gradient_boosting": GradientBoostingRegressor(n_estimators=300, learning_rate=0.05, max_depth=4, subsample=0.8, random_state=SEED),
        "xgboost": XGBRegressor(n_estimators=500, learning_rate=0.04, max_depth=5, subsample=0.8, colsample_bytree=0.7, n_jobs=8, random_state=SEED, tree_method="hist"),
    }


def main(promote: bool = True) -> dict:
    t0 = time.time()
    train, test, test_rul = load_split("cmapss_fd001", "train"), load_split("cmapss_fd001", "test"), load_split("cmapss_fd001", "test_rul")
    man = load_manifest("cmapss_fd001")
    sensors = man["meta"]["sensors"]
    scaler = MinMaxScaler().fit(train[sensors])

    def feats(df):
        d = df.copy()
        d[sensors] = scaler.transform(d[sensors])
        return build_rul_features(d, sensors, WINDOW)

    Ftr = feats(train)
    cols = [c for c in Ftr.columns if c not in ("unit", "cycle")]
    ytr = train.sort_values(["unit", "cycle"]).reset_index(drop=True)["rul_clipped"].to_numpy()
    groups = Ftr["unit"].to_numpy()
    Fte = feats(test)
    Fte_last = Fte.groupby("unit").tail(1).sort_values("unit")
    y_true = test_rul.sort_values("unit")["rul_true"].to_numpy().astype(float)

    # ---- model selection: GroupKFold by engine ------------------------------------------------------
    cv_res, oof_store = {}, {}
    for name, est in models().items():
        oof = np.zeros(len(ytr))
        for tr_i, va_i in GroupKFold(5).split(Ftr, ytr, groups):
            m = models()[name].fit(Ftr.iloc[tr_i][cols], ytr[tr_i])
            oof[va_i] = np.clip(m.predict(Ftr.iloc[va_i][cols]), 0, RUL_CLIP)
        cv_res[name] = {"cv_rmse_all_cycles": rmse(oof, ytr), "cv_mae_all_cycles": float(np.mean(np.abs(oof - ytr)))}
        oof_store[name] = oof
        print(f"  {name}: CV RMSE {cv_res[name]['cv_rmse_all_cycles']:.2f}")
    selected = min(cv_res, key=lambda k: cv_res[k]["cv_rmse_all_cycles"])

    # ---- conformal calibration on 20 held-out engines (selected family) ------------------------------
    rng = np.random.default_rng(SEED)
    units = np.unique(groups)
    cal_units = rng.choice(units, 20, replace=False)
    is_cal = np.isin(groups, cal_units)
    m_cal = models()[selected].fit(Ftr[~is_cal][cols], ytr[~is_cal])
    p_cal = np.clip(m_cal.predict(Ftr[is_cal][cols]), 0, RUL_CLIP)
    res = np.abs(p_cal - ytr[is_cal])
    b = np.digitize(p_cal, BINS)
    halfw = []
    for k in range(len(BINS) + 1):
        r = res[b == k]
        n = len(r)
        halfw.append(float(np.quantile(r, min(1.0, np.ceil((n + 1) * COVERAGE) / n))) if n >= 20 else float(np.quantile(res, COVERAGE)))

    # ---- final model on all train engines; official test evaluation ----------------------------------
    final = models()[selected].fit(Ftr[cols], ytr)
    test_rows = {}
    for name in models():
        m = final if name == selected else models()[name].fit(Ftr[cols], ytr)
        p = np.clip(m.predict(Fte_last[cols]), 0, RUL_CLIP)
        yc = np.minimum(y_true, RUL_CLIP)
        test_rows[name] = {"rmse": rmse(p, y_true), "rmse_vs_clipped_truth": rmse(p, yc), "mae": float(np.mean(np.abs(p - y_true))),
                           "nasa_score": nasa_score(p, y_true), "r2": float(1 - np.sum((p - y_true) ** 2) / np.sum((y_true - y_true.mean()) ** 2))}
    p_sel = np.clip(final.predict(Fte_last[cols]), 0, RUL_CLIP)
    hw = np.array(halfw)[np.digitize(p_sel, BINS)]
    yc = np.minimum(y_true, RUL_CLIP)
    coverage = float(np.mean((yc >= p_sel - hw) & (yc <= p_sel + hw)))
    uncertainty = {"method": "Mondrian split-conformal (absolute residual) per predicted-RUL bin", "nominal_coverage": COVERAGE,
                   "bins": BINS, "halfwidths": halfw, "calibration_engines": 20, "test_empirical_coverage": coverage,
                   "test_mean_interval_width": float(2 * hw.mean())}

    metrics = {"task": "remaining useful life regression (cycles)", "dataset": "cmapss_fd001", "dataset_version": man["version"], "selected_family": selected,
               "selection_criterion": "lowest GroupKFold(5, by engine) RMSE on training engines", "cv": cv_res, "test": test_rows, "selected_test": test_rows[selected],
               "uncertainty": uncertainty, "window": WINDOW, "rul_clip": RUL_CLIP, "train_seconds": round(time.time() - t0, 1),
               "lstm": "Not evaluated in this release: the rolling-window feature models are the reference; a recurrent network is listed under future work. No LSTM claim is made.",
               "limitations": "Simulated turbofan data, single operating condition and fault mode (FD001). Intervals are calibrated on 20 engines only; coverage on the test "
                              "set is reported above and may deviate from nominal."}
    md = [f"# RUL estimation – evaluation (`{NAME}`)", "", f"Dataset: NASA C-MAPSS FD001 (version `{man['version']}`). Selected family: **{selected}**.", "",
          "## Cross-validation (5-fold GroupKFold by engine, all cycles, clipped RUL)", "", "| Model | CV RMSE | CV MAE |", "|---|---|---|"]
    md += [f"| {k} | {v['cv_rmse_all_cycles']:.2f} | {v['cv_mae_all_cycles']:.2f} |" for k, v in cv_res.items()]
    md += ["", "## Official test set (100 engines, last observed cycle) – evaluated once", "", "| Model | RMSE | RMSE vs clipped truth | MAE | NASA score (lower=better) | R² |", "|---|---|---|---|---|---|"]
    md += [f"| {k} | {v['rmse']:.2f} | {v['rmse_vs_clipped_truth']:.2f} | {v['mae']:.2f} | {v['nasa_score']:.0f} | {v['r2']:.3f} |" for k, v in test_rows.items()]
    md += ["", "## Uncertainty", "", f"Method: {uncertainty['method']}. Nominal coverage {COVERAGE:.0%}; **empirical test coverage {coverage:.1%}**, mean interval width {uncertainty['test_mean_interval_width']:.1f} cycles.",
           f"Half-widths per predicted-RUL bin {BINS}: {[round(h, 1) for h in halfw]}.", "", "## Deep learning", "", metrics["lstm"], "", "## Caveats", "", metrics["limitations"], ""]
    art = RulArtifact(sensors=sensors, scaler=scaler, model=final, feature_cols=cols, window=WINDOW, clip=RUL_CLIP, interval_bins=BINS,
                      interval_halfwidth=halfw, coverage=COVERAGE, family=selected)
    version = registry.new_version(man["version"])
    registry.register(NAME, art, version=version, metrics=metrics, report_md="\n".join(md), promote=promote, kind="trained",
                      meta={"family": selected, "dataset": "cmapss_fd001", "dataset_version": man["version"], "task": "rul", "seed": SEED,
                            "headline": {"rmse": test_rows[selected]["rmse"], "mae": test_rows[selected]["mae"], "nasa_score": test_rows[selected]["nasa_score"], "interval_coverage": coverage}})
    print(f"registered {NAME}:{version} selected={selected} test RMSE={test_rows[selected]['rmse']:.2f} coverage={coverage:.1%}")
    return metrics


if __name__ == "__main__":
    ap = argparse.ArgumentParser()
    ap.add_argument("--no-promote", action="store_true")
    main(promote=not ap.parse_args().no_promote)
