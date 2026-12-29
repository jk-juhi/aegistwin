from __future__ import annotations

from typing import Any

import numpy as np
from sklearn.metrics import (
    average_precision_score,
    brier_score_loss,
    confusion_matrix,
    f1_score,
    precision_recall_curve,
    precision_score,
    recall_score,
    roc_auc_score,
)


def best_f1_threshold(y: np.ndarray, p: np.ndarray) -> float:
    prec, rec, thr = precision_recall_curve(y, p)
    f1 = 2 * prec[:-1] * rec[:-1] / np.clip(prec[:-1] + rec[:-1], 1e-12, None)
    return float(thr[int(np.nanargmax(f1))]) if len(thr) else 0.5


def binary_report(y: np.ndarray, p: np.ndarray, thr: float) -> dict[str, Any]:
    y = np.asarray(y).astype(int)
    yhat = (p >= thr).astype(int)
    tn, fp, fn, tp = confusion_matrix(y, yhat, labels=[0, 1]).ravel()
    return {
        "threshold": float(thr), "n": len(y), "positives": int(y.sum()),
        "precision": float(precision_score(y, yhat, zero_division=0)), "recall": float(recall_score(y, yhat, zero_division=0)),
        "f1": float(f1_score(y, yhat, zero_division=0)),
        "roc_auc": float(roc_auc_score(y, p)) if len(np.unique(y)) > 1 else None,
        "pr_auc": float(average_precision_score(y, p)) if len(np.unique(y)) > 1 else None,
        "brier": float(brier_score_loss(y, np.clip(p, 0, 1))) if p.min() >= 0 and p.max() <= 1 else None,
        "confusion_matrix": {"tn": int(tn), "fp": int(fp), "fn": int(fn), "tp": int(tp)},
    }


def fmt(x: float | None, nd: int = 3) -> str:
    return "n/a" if x is None else f"{x:.{nd}f}"


def binary_table(rows: dict[str, dict[str, Any]]) -> str:
    out = ["| Model | Precision | Recall | F1 | ROC-AUC | PR-AUC | TN | FP | FN | TP |", "|---|---|---|---|---|---|---|---|---|---|"]
    for name, r in rows.items():
        c = r["confusion_matrix"]
        out.append(f"| {name} | {fmt(r['precision'])} | {fmt(r['recall'])} | {fmt(r['f1'])} | {fmt(r['roc_auc'])} | {fmt(r['pr_auc'])} | {c['tn']} | {c['fp']} | {c['fn']} | {c['tp']} |")
    return "\n".join(out)
