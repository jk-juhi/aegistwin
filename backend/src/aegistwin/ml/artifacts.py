"""Serialisable model artifact wrappers. They live in an importable module (not __main__) so joblib can reload them
in the API process. Each wrapper bundles preprocessing + model + operating threshold + explanation metadata."""
from __future__ import annotations

from dataclasses import dataclass, field
from typing import Any

import numpy as np
import pandas as pd
from sklearn.utils.class_weight import compute_sample_weight
from xgboost import XGBClassifier

# =====================================================================================================
# Predictive maintenance (failure risk)
# =====================================================================================================


@dataclass
class PdmArtifact:
    model: Any                       # fitted, calibrated sklearn estimator exposing predict_proba
    features: list[str]
    threshold: float                 # operating threshold on calibrated probability (max-F1 on out-of-fold train predictions)
    medians: dict[str, float]        # training medians for occlusion-based explanations
    family: str
    risk_bands: dict[str, float] = field(default_factory=lambda: {"medium": 0.15, "high": 0.5})

    def risk(self, X: pd.DataFrame) -> np.ndarray:
        return self.model.predict_proba(X[self.features])[:, 1]

    def band(self, p: float) -> str:
        return "high" if p >= self.risk_bands["high"] else ("medium" if p >= self.risk_bands["medium"] else "low")

    def explain(self, X: pd.DataFrame, top: int = 3) -> list[list[dict[str, Any]]]:
        """Model-agnostic local attribution by occlusion: risk drop when a feature is replaced by its training median."""
        X = X[self.features].reset_index(drop=True)
        base = self.risk(X)
        deltas = np.zeros((len(X), len(self.features)))
        for j, f in enumerate(self.features):
            Xo = X.copy()
            Xo[f] = self.medians[f]
            deltas[:, j] = base - self.risk(Xo)
        out = []
        for i in range(len(X)):
            order = np.argsort(-np.abs(deltas[i]))[:top]
            out.append([{"feature": self.features[j], "value": float(X.iloc[i, j]), "effect": float(deltas[i, j]),
                         "direction": "raises risk" if deltas[i, j] > 0 else "lowers risk"} for j in order if abs(deltas[i, j]) > 1e-4])
        return out


# =====================================================================================================
# Anomaly detection
# =====================================================================================================

# Direction signatures (in robust-z space) of the simulated fault physics – used ONLY for a transparent pattern *hint*.
FAULT_SIGNATURES: dict[str, dict[str, float]] = {
    "bearing wear pattern": {"vibration_ratio": 1.0, "temp_rise_ratio": 0.4, "energy_ratio": 0.3, "torque_ratio": 0.2},
    "overheating / cooling loss": {"temp_rise_ratio": 1.0, "energy_ratio": 0.1, "pressure_ratio": -0.1},
    "pressure loss / leak": {"pressure_ratio": -1.0, "energy_ratio": 0.5, "rpm_ratio": -0.2},
    "overload / jam": {"torque_ratio": 1.0, "rpm_ratio": -0.6, "energy_ratio": 0.7, "temp_rise_ratio": 0.5, "vibration_ratio": 0.4},
}


@dataclass
class AnomalyArtifact:
    family: str                      # isolation_forest | one_class_svm | autoencoder
    scaler: Any
    detector: Any
    threshold: float                 # raw-score operating threshold (healthy-validation quantile)
    score_scale: float
    features: list[str]
    z_center: np.ndarray
    z_scale: np.ndarray
    threshold_quantile: float = 0.995

    def raw(self, X: pd.DataFrame) -> np.ndarray:
        Z = self.scaler.transform(X[self.features])
        if self.family == "isolation_forest":
            return -self.detector.score_samples(Z)
        if self.family == "one_class_svm":
            return -self.detector.decision_function(Z)
        if self.family == "autoencoder":
            return ((self.detector.predict(Z) - Z) ** 2).mean(axis=1)
        raise ValueError(self.family)

    def score(self, X: pd.DataFrame) -> np.ndarray:
        """Normalised anomaly score in (0,1); 0.5 == operating threshold."""
        s = (self.raw(X) - self.threshold) / max(self.score_scale, 1e-9)
        return 1.0 / (1.0 + np.exp(-np.clip(3.0 * s, -30, 30)))

    def robust_z(self, X: pd.DataFrame) -> np.ndarray:
        return (X[self.features].to_numpy() - self.z_center) / self.z_scale

    def explain(self, X: pd.DataFrame, top: int = 3) -> list[dict[str, Any]]:
        out = []
        Z = self.robust_z(X)
        for i in range(len(X)):
            z = Z[i]
            order = np.argsort(-np.abs(z))[:top]
            tot = float(np.abs(z).sum()) or 1.0
            contrib = [{"feature": self.features[j], "value": float(X.iloc[i][self.features[j]]), "robust_z": float(z[j]),
                        "share": float(abs(z[j]) / tot), "direction": "high" if z[j] > 0 else "low"} for j in order if abs(z[j]) > 1.0]
            hint, sim = self.pattern_hint(z)
            out.append({"contributing_features": contrib, "pattern_hint": hint, "pattern_similarity": sim})
        return out

    def pattern_hint(self, z: np.ndarray) -> tuple[str | None, float]:
        zi = dict(zip(self.features, z, strict=True))
        best, best_sim = None, 0.0
        for name, sig in FAULT_SIGNATURES.items():
            a = np.array([zi.get(k, 0.0) for k in sig])
            b = np.array(list(sig.values()))
            denom = np.linalg.norm(a) * np.linalg.norm(b)
            sim = float(a @ b / denom) if denom > 0 else 0.0
            if sim > best_sim:
                best, best_sim = name, sim
        return (best, round(best_sim, 3)) if best_sim >= 0.5 else (None, round(best_sim, 3))


# =====================================================================================================
# Remaining useful life
# =====================================================================================================


@dataclass
class RulArtifact:
    sensors: list[str]
    scaler: Any                      # MinMaxScaler fitted on training sensors
    model: Any                       # point estimator on rolling features
    feature_cols: list[str]
    window: int
    clip: int
    interval_bins: list[float]       # predicted-RUL bin edges for Mondrian conformal intervals
    interval_halfwidth: list[float]  # per-bin absolute-residual quantile (nominal coverage `coverage`)
    coverage: float
    family: str

    def predict(self, engine_history: pd.DataFrame) -> pd.DataFrame:
        """engine_history: columns unit, cycle, raw sensors. Returns prediction with interval for the LAST row of every unit."""
        from .features import build_rul_features

        df = engine_history.copy()
        df[self.sensors] = self.scaler.transform(df[self.sensors])
        F = build_rul_features(df, self.sensors, self.window)
        last = F.groupby("unit").tail(1)
        pred = np.clip(self.model.predict(last[self.feature_cols]), 0, self.clip)
        bins = np.digitize(pred, self.interval_bins)
        hw = np.array(self.interval_halfwidth)[bins]
        return pd.DataFrame({"unit": last["unit"].to_numpy(), "cycle": last["cycle"].to_numpy(), "rul_pred": pred,
                             "rul_low": np.clip(pred - hw, 0, None), "rul_high": np.clip(pred + hw, 0, self.clip + hw)})


# =====================================================================================================
# Cybersecurity
# =====================================================================================================


@dataclass
class CyberArtifact:
    classifier: Any                  # pipeline: ordinal-encode categoricals -> classifier
    classes: list[str]
    features: list[str]
    novelty: Any                     # IsolationForest trained on normal traffic only (pipeline incl. preprocessing)
    novelty_threshold: float
    family: str

    def classify(self, X: pd.DataFrame) -> tuple[np.ndarray, np.ndarray]:
        P = self.classifier.predict_proba(X[self.features])
        idx = P.argmax(axis=1)
        return np.array(self.classes)[idx], P

    def novelty_score(self, X: pd.DataFrame) -> np.ndarray:
        return -self.novelty.score_samples(X[self.features])


@dataclass
class AuthArtifact:
    detector: Any
    scaler: Any
    features: list[str]
    threshold: float
    score_scale: float
    z_center: np.ndarray
    z_scale: np.ndarray

    def score(self, X: pd.DataFrame) -> np.ndarray:
        raw = -self.detector.score_samples(self.scaler.transform(X[self.features]))
        return 1.0 / (1.0 + np.exp(-np.clip(3.0 * (raw - self.threshold) / max(self.score_scale, 1e-9), -30, 30)))

    def explain(self, X: pd.DataFrame, top: int = 3) -> list[list[dict[str, Any]]]:
        Z = (X[self.features].to_numpy() - self.z_center) / self.z_scale
        out = []
        for z, (_, row) in zip(Z, X.iterrows(), strict=True):
            order = np.argsort(-np.abs(z))[:top]
            out.append([{"feature": self.features[j], "value": float(row[self.features[j]]), "robust_z": float(z[j])} for j in order if abs(z[j]) > 1.0])
        return out


class SampleWeightedXGB(XGBClassifier):
    """XGBClassifier applying balanced (sqrt-dampened) sample weights internally so it composes in a sklearn Pipeline.
    Defined here (an importable module) so that pickled artifacts can be loaded by any process."""

    def fit(self, X, y, **kw):
        w = compute_sample_weight("balanced", y) ** 0.5
        return super().fit(X, y, sample_weight=w)
