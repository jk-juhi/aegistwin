"""Feature engineering shared by training AND serving (single code path => no train/serve skew)."""
from __future__ import annotations

import numpy as np
import pandas as pd

KELVIN = 273.15

# ---- Predictive maintenance (AI4I-style schema) -------------------------------------------------
PDM_BASE = ["air_temp_k", "process_temp_k", "rpm", "torque_nm", "tool_wear_min"]
PDM_FEATURES = [
    "air_temp_k", "process_temp_k", "rpm", "torque_nm", "tool_wear_min",
    "temp_diff_k", "power_w", "wear_torque", "type_L", "type_M", "type_H",
]


def build_pdm_features(df: pd.DataFrame) -> pd.DataFrame:
    """Input columns: air_temp_k, process_temp_k, rpm, torque_nm, tool_wear_min, type (L/M/H)."""
    out = pd.DataFrame(index=df.index)
    for c in PDM_BASE:
        out[c] = pd.to_numeric(df[c], errors="coerce")
    out["temp_diff_k"] = out["process_temp_k"] - out["air_temp_k"]
    out["power_w"] = out["torque_nm"] * out["rpm"] * 2 * np.pi / 60.0  # mechanical power
    out["wear_torque"] = out["tool_wear_min"] * out["torque_nm"]       # strain proxy (overstrain failure mode)
    t = df["type"].astype(str).str.upper()
    for k in ("L", "M", "H"):
        out[f"type_{k}"] = (t == k).astype(float)
    return out[PDM_FEATURES]


# ---- Industrial anomaly detection ---------------------------------------------------------------
# Features are ratios to the asset's *rated* values so one model generalises across different machines.
ANOM_FEATURES = [
    "temp_rise_ratio", "humidity_pct", "vibration_ratio", "pressure_ratio", "rpm_ratio", "torque_ratio",
    "energy_ratio", "energy_per_rpm_ratio",
]


def build_anomaly_features(df: pd.DataFrame) -> pd.DataFrame:
    """df needs: temperature_c, ambient_temp_c, humidity_pct, vibration_mms, pressure_bar, rpm, torque_nm, energy_kw and
    the rated_* columns: rated_temp_rise_c, rated_vibration_mms, rated_pressure_bar, rated_rpm, rated_torque_nm, rated_energy_kw."""
    out = pd.DataFrame(index=df.index)
    out["temp_rise_ratio"] = (df["temperature_c"] - df["ambient_temp_c"]) / df["rated_temp_rise_c"]
    out["humidity_pct"] = df["humidity_pct"].astype(float)
    out["vibration_ratio"] = df["vibration_mms"] / df["rated_vibration_mms"]
    out["pressure_ratio"] = df["pressure_bar"] / df["rated_pressure_bar"]
    out["rpm_ratio"] = df["rpm"] / df["rated_rpm"]
    out["torque_ratio"] = df["torque_nm"] / df["rated_torque_nm"]
    out["energy_ratio"] = df["energy_kw"] / df["rated_energy_kw"]
    out["energy_per_rpm_ratio"] = out["energy_ratio"] / out["rpm_ratio"].clip(lower=0.05)
    return out[ANOM_FEATURES].replace([np.inf, -np.inf], np.nan).fillna(0.0)


# ---- Remaining useful life (C-MAPSS) ------------------------------------------------------------
CMAPSS_OP = ["op1", "op2", "op3"]
CMAPSS_SENSORS = [f"s{i}" for i in range(1, 22)]
RUL_CLIP = 125


def build_rul_features(df: pd.DataFrame, sensors: list[str], window: int = 30) -> pd.DataFrame:
    """Per-engine rolling features computed *causally* (only past cycles) so the same function works for
    a live stream. Input must contain `unit`, `cycle` and the (already scaled) sensor columns."""
    df = df.sort_values(["unit", "cycle"]).reset_index(drop=True)
    g = df.groupby("unit", sort=False)
    mean = g[sensors].transform(lambda s: s.rolling(window, min_periods=1).mean())
    std = g[sensors].transform(lambda s: s.rolling(window, min_periods=1).std()).fillna(0.0)
    first = g[sensors].transform("first")  # engine's own first observed cycle (causal reference point)
    out = pd.concat(
        [
            df[["unit", "cycle"]],
            df[sensors].add_suffix("_cur"),
            mean.add_suffix("_mean"),
            std.add_suffix("_std"),
            (df[sensors] - first).add_suffix("_delta"),
            (df[sensors] - mean).add_suffix("_trend"),
        ],
        axis=1,
    )
    out["cycle_norm"] = out["cycle"] / 200.0
    return out


# ---- Cybersecurity (KDD-style connection records) ------------------------------------------------
KDD_COLUMNS = [
    "duration", "protocol_type", "service", "flag", "src_bytes", "dst_bytes", "land", "wrong_fragment", "urgent", "hot",
    "num_failed_logins", "logged_in", "num_compromised", "root_shell", "su_attempted", "num_root", "num_file_creations",
    "num_shells", "num_access_files", "num_outbound_cmds", "is_host_login", "is_guest_login", "count", "srv_count",
    "serror_rate", "srv_serror_rate", "rerror_rate", "srv_rerror_rate", "same_srv_rate", "diff_srv_rate",
    "srv_diff_host_rate", "dst_host_count", "dst_host_srv_count", "dst_host_same_srv_rate", "dst_host_diff_srv_rate",
    "dst_host_same_src_port_rate", "dst_host_srv_diff_host_rate", "dst_host_serror_rate", "dst_host_srv_serror_rate",
    "dst_host_rerror_rate", "dst_host_srv_rerror_rate",
]
KDD_CATEGORICAL = ["protocol_type", "service", "flag"]
KDD_ATTACK_CATEGORY = {
    "normal": "normal",
    **{a: "dos" for a in ["back", "land", "neptune", "pod", "smurf", "teardrop"]},
    **{a: "probe" for a in ["ipsweep", "nmap", "portsweep", "satan"]},
    **{a: "r2l" for a in ["ftp_write", "guess_passwd", "imap", "multihop", "phf", "spy", "warezclient", "warezmaster"]},
    **{a: "u2r" for a in ["buffer_overflow", "loadmodule", "perl", "rootkit"]},
}
