"""Model inference service: loads ACTIVE registry artifacts (checksum-verified) and serves predictions with latency tracking."""
from __future__ import annotations

import threading
import time
from collections import defaultdict, deque
from typing import Any

import numpy as np
import pandas as pd

from ..ml import registry
from ..ml.common import latest_version_dir
from ..ml.features import KDD_COLUMNS, KELVIN, build_anomaly_features, build_pdm_features
from ..sim.topology import ASSET_BY_ID, rated_values

REQUIRED = ["pdm_failure_risk", "anomaly_detector", "cyber_event_classifier", "auth_anomaly_detector", "rul_estimator"]


def readings_to_frame(readings: list[dict[str, Any]]) -> pd.DataFrame:
    df = pd.DataFrame(readings)
    rated = pd.DataFrame({a: rated_values(ASSET_BY_ID[a]) for a in df.asset_id.unique()}).T
    df = df.join(rated, on="asset_id")
    df["type"] = df.asset_id.map(lambda a: ASSET_BY_ID[a].quality or "M")
    df["air_temp_k"] = df["ambient_temp_c"] + KELVIN
    df["process_temp_k"] = df["temperature_c"] + KELVIN
    return df


class ModelService:
    def __init__(self) -> None:
        self.models: dict[str, tuple[Any, dict[str, Any]]] = {}
        self.lat: dict[str, deque] = defaultdict(lambda: deque(maxlen=3000))
        self.counts: dict[str, int] = defaultdict(int)
        self.lock = threading.Lock()
        self._rul_data: tuple[pd.DataFrame, pd.DataFrame] | None = None

    # ---- loading -------------------------------------------------------------------------------------
    def load_all(self) -> dict[str, str]:
        loaded = {}
        for name in registry.list_models():
            self.reload(name)
            loaded[name] = self.models[name][1]["version"]
        return loaded

    def reload(self, name: str) -> None:
        art, man = registry.load(name)
        with self.lock:
            self.models[name] = (art, man)

    def version(self, name: str) -> str:
        return self.models[name][1]["version"] if name in self.models else "unavailable"

    def available(self, name: str) -> bool:
        return name in self.models

    def _timed(self, name: str, fn, n: int = 1):
        t = time.perf_counter()
        out = fn()
        ms = (time.perf_counter() - t) * 1000
        self.lat[name].append(ms / max(n, 1))
        self.counts[name] += n
        return out, ms

    # ---- predictive maintenance ----------------------------------------------------------------------
    def pdm(self, readings: list[dict[str, Any]]) -> list[dict[str, Any]]:
        run = [r for r in readings if r["status"] == "running"]
        if not run or "pdm_failure_risk" not in self.models:
            return []
        art, man = self.models["pdm_failure_risk"]
        df = readings_to_frame(run)
        X = build_pdm_features(df)

        def go():
            return art.risk(X), art.explain(X, top=3)

        (risk, expl), ms = self._timed("pdm_failure_risk", go, len(run))
        return [{"asset_id": r["asset_id"], "ts": r["ts"], "score": float(p), "band": art.band(float(p)), "above_threshold": bool(p >= art.threshold),
                 "contributors": e, "model": "pdm_failure_risk", "version": man["version"], "latency_ms": ms / len(run)} for r, p, e in zip(run, risk, expl, strict=True)]

    # ---- anomaly -------------------------------------------------------------------------------------
    def anomaly(self, readings: list[dict[str, Any]]) -> list[dict[str, Any]]:
        run = [r for r in readings if r["status"] == "running"]
        if not run or "anomaly_detector" not in self.models:
            return []
        art, man = self.models["anomaly_detector"]
        df = readings_to_frame(run)
        X = build_anomaly_features(df)

        def go():
            s = art.score(X)
            return s, art.explain(X)

        (score, expl), ms = self._timed("anomaly_detector", go, len(run))
        return [{"asset_id": r["asset_id"], "ts": r["ts"], "score": float(s), "is_anomaly": bool(s >= 0.5), "explanation": e,
                 "model": "anomaly_detector", "version": man["version"], "latency_ms": ms / len(run)} for r, s, e in zip(run, score, expl, strict=True)]

    # ---- security ------------------------------------------------------------------------------------
    def network(self, feats: dict[str, Any]) -> dict[str, Any] | None:
        if "cyber_event_classifier" not in self.models:
            return None
        art, man = self.models["cyber_event_classifier"]
        X = pd.DataFrame([feats])[KDD_COLUMNS]

        def go():
            labels, P = art.classify(X)
            return labels[0], P[0], float(art.novelty_score(X)[0])

        (label, P, nov), ms = self._timed("cyber_event_classifier", go)
        return {"category": str(label), "probabilities": {c: float(p) for c, p in zip(art.classes, P, strict=True)}, "confidence": float(P.max()),
                "novelty_score": nov, "novelty_flag": bool(nov >= art.novelty_threshold), "version": man["version"], "latency_ms": ms}

    def auth(self, feats: dict[str, float]) -> dict[str, Any] | None:
        if "auth_anomaly_detector" not in self.models:
            return None
        art, man = self.models["auth_anomaly_detector"]
        X = pd.DataFrame([feats])

        def go():
            return float(art.score(X)[0]), art.explain(X)[0]

        (s, expl), ms = self._timed("auth_anomaly_detector", go)
        return {"score": s, "contributors": expl, "version": man["version"], "latency_ms": ms}

    # ---- RUL replay (C-MAPSS FD001 test engines) -------------------------------------------------------
    def _rul_frames(self) -> tuple[pd.DataFrame, pd.DataFrame]:
        if self._rul_data is None:
            d = latest_version_dir("cmapss_fd001")
            self._rul_data = (pd.read_parquet(d / "test.parquet"), pd.read_parquet(d / "test_rul.parquet"))
        return self._rul_data

    def rul_engines(self) -> list[dict[str, Any]]:
        test, rul = self._rul_frames()
        g = test.groupby("unit").cycle.max()
        return [{"unit": int(u), "observed_cycles": int(c), "true_rul_at_last_cycle": int(rul.set_index("unit").loc[u, "rul_true"])} for u, c in g.items()]

    def rul(self, unit: int, upto_cycle: int | None = None) -> dict[str, Any]:
        if "rul_estimator" not in self.models:
            raise RuntimeError("rul_estimator not loaded")
        art, man = self.models["rul_estimator"]
        test, rul = self._rul_frames()
        h = test[test.unit == unit]
        if h.empty:
            raise KeyError(unit)
        last = int(h.cycle.max())
        upto = min(upto_cycle or last, last)
        true_last = int(rul.set_index("unit").loc[unit, "rul_true"])
        traj = []
        sub_all = h[h.cycle <= upto]
        hist_df = sub_all[["unit", "cycle", *art.sensors]]

        def go():
            # trajectory: predict at several cut-points (cheap: single call on increasing prefixes)
            pts = sorted({*range(max(30, upto - 120), upto + 1, 10), upto})
            return [(c, art.predict(hist_df[hist_df.cycle <= c]).iloc[0]) for c in pts]

        res, ms = self._timed("rul_estimator", go)
        for c, row in res:
            traj.append({"cycle": int(c), "rul_pred": float(row.rul_pred), "rul_low": float(row.rul_low), "rul_high": float(row.rul_high),
                         "rul_true": float(min(true_last + (last - c), art.clip))})
        cur = traj[-1]
        return {"unit": unit, "cycle": upto, "last_observed_cycle": last, "rul_pred": cur["rul_pred"], "rul_low": cur["rul_low"], "rul_high": cur["rul_high"],
                "interval_coverage_nominal": art.coverage, "rul_true_clipped": cur["rul_true"], "trajectory": traj, "version": man["version"], "latency_ms": ms,
                "disclosure": "Replay of NASA C-MAPSS FD001 test engines (simulated turbofan data), not factory telemetry."}

    # ---- monitoring ----------------------------------------------------------------------------------
    def latency_stats(self) -> dict[str, dict[str, float]]:
        out = {}
        for k, dq in self.lat.items():
            if dq:
                a = np.array(dq)
                out[k] = {"n_calls": self.counts[k], "p50_ms": float(np.percentile(a, 50)), "p95_ms": float(np.percentile(a, 95)), "mean_ms": float(a.mean())}
        return out
