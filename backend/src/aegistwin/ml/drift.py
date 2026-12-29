"""Data-drift monitoring: Population Stability Index (PSI) of live feature distributions vs. the training reference stored in the model manifest."""
from __future__ import annotations

from typing import Any

import numpy as np
import pandas as pd


def reference_from_frame(df: pd.DataFrame, features: list[str], bins: int = 10) -> dict[str, dict[str, Any]]:
    ref: dict[str, dict[str, Any]] = {}
    for f in features:
        s = pd.to_numeric(df[f], errors="coerce").dropna().to_numpy()
        edges = np.unique(np.quantile(s, np.linspace(0, 1, bins + 1)[1:-1]))
        counts = np.histogram(s, bins=np.concatenate([[-np.inf], edges, [np.inf]]))[0]
        ref[f] = {"edges": [float(e) for e in edges], "probs": [float(c / counts.sum()) for c in counts], "n": len(s),
                  "mean": float(s.mean()), "std": float(s.std())}
    return ref


def psi(ref: dict[str, Any], values: np.ndarray, eps: float = 1e-4) -> float:
    edges = np.array(ref["edges"])
    cur = np.histogram(values, bins=np.concatenate([[-np.inf], edges, [np.inf]]))[0].astype(float)
    cur = np.clip(cur / max(cur.sum(), 1), eps, None)
    base = np.clip(np.array(ref["probs"]), eps, None)
    return float(np.sum((cur - base) * np.log(cur / base)))


def status(v: float) -> str:
    return "stable" if v < 0.1 else "moderate" if v < 0.25 else "significant"


def drift_report(reference: dict[str, dict[str, Any]], frame: pd.DataFrame, min_rows: int = 50) -> dict[str, Any]:
    if len(frame) < min_rows:
        return {"status": "insufficient_data", "rows": len(frame), "features": {}}
    feats = {f: {"psi": (p := psi(reference[f], frame[f].to_numpy(dtype=float))), "status": status(p), "live_mean": float(frame[f].mean()), "ref_mean": reference[f]["mean"]}
             for f in reference if f in frame.columns}
    worst = max((v["psi"] for v in feats.values()), default=0.0)
    return {"status": status(worst), "max_psi": worst, "rows": len(frame), "features": feats,
            "interpretation": "PSI < 0.1 stable, 0.1-0.25 moderate shift, > 0.25 significant shift (retraining review recommended)"}
