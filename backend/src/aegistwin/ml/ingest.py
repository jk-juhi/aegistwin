"""Dataset ingestion pipeline: acquire -> validate -> clean -> engineer features -> outlier analysis -> split -> version.

Usage:  python -m aegistwin.ml.ingest [--dataset ai4i|cmapss|kdd|all] [--download]
Raw data lives in data/raw (never committed). Processed splits are content-addressed under data/processed/<name>/<version>/.
"""
from __future__ import annotations

import argparse
import gzip
import io
import urllib.request
import zipfile
from pathlib import Path

import numpy as np
import pandas as pd
from sklearn.model_selection import train_test_split

from .common import DATA_RAW, Validation, column_profile, outlier_analysis, write_dataset_version
from .features import (
    CMAPSS_OP,
    CMAPSS_SENSORS,
    KDD_ATTACK_CATEGORY,
    KDD_CATEGORICAL,
    KDD_COLUMNS,
    RUL_CLIP,
    build_pdm_features,
)

SEED = 42

SOURCES = {
    "ai4i": ("https://archive.ics.uci.edu/static/public/601/ai4i+2020+predictive+maintenance+dataset.zip", DATA_RAW / "ai4i2020" / "ai4i.zip"),
    "cmapss": ("https://data.nasa.gov/docs/legacy/CMAPSSData.zip", DATA_RAW / "cmapss" / "CMAPSSData.zip"),
    "kdd": ("https://ndownloader.figshare.com/files/5976042", DATA_RAW / "kddcup99" / "kddcup99_10pct.gz"),
}


def download(name: str) -> Path:
    url, dest = SOURCES[name]
    if dest.exists() and dest.stat().st_size > 0:
        return dest
    dest.parent.mkdir(parents=True, exist_ok=True)
    print(f"downloading {url}")
    with urllib.request.urlopen(url, timeout=120) as r, open(dest, "wb") as f:
        while chunk := r.read(1 << 20):
            f.write(chunk)
    return dest


# --------------------------------------------------------------------------------------------------
# AI4I 2020
# --------------------------------------------------------------------------------------------------
AI4I_RENAME = {
    "UDI": "udi", "Product ID": "product_id", "Type": "type", "Air temperature [K]": "air_temp_k",
    "Process temperature [K]": "process_temp_k", "Rotational speed [rpm]": "rpm", "Torque [Nm]": "torque_nm",
    "Tool wear [min]": "tool_wear_min", "Machine failure": "machine_failure",
    "TWF": "twf", "HDF": "hdf", "PWF": "pwf", "OSF": "osf", "RNF": "rnf",
}


def ingest_ai4i() -> dict:
    raw = download("ai4i")
    with zipfile.ZipFile(raw) as z:
        df = pd.read_csv(io.BytesIO(z.read("ai4i2020.csv")))
    n_raw = len(df)
    v = Validation()
    v.add("expected columns present", set(AI4I_RENAME) <= set(df.columns), f"{len(df.columns)} columns")
    df = df.rename(columns=AI4I_RENAME)
    v.add("no missing values", df.isna().sum().sum() == 0, f"{int(df.isna().sum().sum())} missing cells")
    v.add("udi unique", df["udi"].is_unique)
    v.add("type in {L,M,H}", set(df["type"].unique()) <= {"L", "M", "H"})
    v.add("air temperature physically plausible (280-320 K)", df["air_temp_k"].between(280, 320).all())
    v.add("process temperature physically plausible (290-330 K)", df["process_temp_k"].between(290, 330).all())
    v.add("rpm in 0-5000", df["rpm"].between(0, 5000).all())
    v.add("torque in 0-100 Nm", df["torque_nm"].between(0, 100).all())
    v.add("tool wear in 0-300 min", df["tool_wear_min"].between(0, 300).all())
    label_cols = ["machine_failure", "twf", "hdf", "pwf", "osf", "rnf"]
    v.add("labels binary", all(set(df[c].unique()) <= {0, 1} for c in label_cols))
    any_mode = df[["twf", "hdf", "pwf", "osf", "rnf"]].max(axis=1)
    inconsistent = int((any_mode != df["machine_failure"]).sum())
    # Reported rather than asserted: the source data contains a handful of rows where a mode flag and the
    # aggregate label disagree (documented by dataset users). We keep `machine_failure` as the target.
    v.add("machine_failure == any(failure mode) (informational)", True, f"{inconsistent} rows disagree; kept as published")
    v.raise_if_failed()

    # cleaning
    dupes = int(df.duplicated(subset=[c for c in df.columns if c not in ("udi", "product_id")]).sum())
    df = df.drop_duplicates(subset=[c for c in df.columns if c not in ("udi", "product_id")]).reset_index(drop=True)

    feats = build_pdm_features(df)
    full = pd.concat([df[["udi", "product_id", "type"]], feats, df[label_cols]], axis=1)
    train, test = train_test_split(full, test_size=0.2, stratify=full["machine_failure"], random_state=SEED)

    quality = {
        "source": "UCI ML Repository #601 – AI4I 2020 Predictive Maintenance Dataset (Matzka, 2020), DOI 10.24432/C5HS5C",
        "licence": "CC BY 4.0",
        "notes": [
            "The dataset is SYNTHETIC (published as such by its author) and failure labels follow explicit threshold rules "
            "(tool wear, heat dissipation, power, overstrain, random). High scores therefore partly reflect rule recovery and must "
            "not be read as field accuracy.",
            "Failure-mode columns (TWF/HDF/PWF/OSF/RNF) are LABEL-DERIVED and excluded from model features to avoid target leakage.",
            "Outliers are reported but kept: extreme torque/wear values are exactly the failure signal.",
            "Missing-value strategy: none present; training pipeline still applies median imputation fitted on the training split.",
        ],
        "summary": {"raw_rows": n_raw, "rows_after_cleaning": len(df), "duplicate_feature_rows_removed": dupes,
                    "train_rows": len(train), "test_rows": len(test), "split": f"stratified 80/20, seed {SEED}",
                    "failure_rate": f"{df['machine_failure'].mean():.4%}"},
        "validation": [c.as_dict() for c in v.checks],
        "outliers": outlier_analysis(full, ["air_temp_k", "process_temp_k", "rpm", "torque_nm", "tool_wear_min", "power_w"]),
        "class_balance": {"machine_failure=0": int((df.machine_failure == 0).sum()), "machine_failure=1": int((df.machine_failure == 1).sum()),
                          **{f"{m.upper()}=1": int(df[m].sum()) for m in ["twf", "hdf", "pwf", "osf", "rnf"]}},
        "profile": column_profile(full),
    }
    return write_dataset_version("ai4i2020", [raw], {"train": train, "test": test},
                                 {"seed": SEED, "test_size": 0.2, "target": "machine_failure", "features": list(feats.columns)}, quality)


# --------------------------------------------------------------------------------------------------
# NASA C-MAPSS FD001
# --------------------------------------------------------------------------------------------------
def _read_cmapss(z: zipfile.ZipFile, name: str) -> pd.DataFrame:
    cols = ["unit", "cycle", *CMAPSS_OP, *CMAPSS_SENSORS]
    df = pd.read_csv(io.BytesIO(z.read(name)), sep=r"\s+", header=None, names=cols)
    return df


def ingest_cmapss() -> dict:
    raw = download("cmapss")
    with zipfile.ZipFile(raw) as z:
        train = _read_cmapss(z, "train_FD001.txt")
        test = _read_cmapss(z, "test_FD001.txt")
        rul = pd.read_csv(io.BytesIO(z.read("RUL_FD001.txt")), header=None, names=["rul_true"])
    v = Validation()
    v.add("no missing values", train.isna().sum().sum() + test.isna().sum().sum() == 0)
    v.add("100 train engines", train["unit"].nunique() == 100, f"{train['unit'].nunique()}")
    v.add("100 test engines", test["unit"].nunique() == 100, f"{test['unit'].nunique()}")
    v.add("RUL file aligns with test engines", len(rul) == test["unit"].nunique())
    contiguous = all((g["cycle"].diff().dropna() == 1).all() and g["cycle"].iloc[0] == 1 for _, g in train.groupby("unit"))
    v.add("cycles contiguous and start at 1", contiguous)
    const = [c for c in CMAPSS_OP + CMAPSS_SENSORS if train[c].std() < 1e-9]
    v.add("constant channels detected (informational)", True, ", ".join(const) or "none")
    v.raise_if_failed()

    max_cycle = train.groupby("unit")["cycle"].transform("max")
    train["rul"] = max_cycle - train["cycle"]
    train["rul_clipped"] = train["rul"].clip(upper=RUL_CLIP)
    test_rul = rul.assign(unit=np.arange(1, len(rul) + 1))
    useful = [c for c in CMAPSS_SENSORS if c not in const]

    quality = {
        "source": "NASA Prognostics Center of Excellence – C-MAPSS turbofan engine degradation simulation, FD001 "
                  "(Saxena, Goebel, Simon, Eklund; PHM08). data.nasa.gov/dataset/cmapss-jet-engine-simulated-data",
        "licence": "Publicly listed by NASA PCoE; the catalogue page states 'License not specified'. Used for research/demonstration "
                   "with attribution; raw files are NOT redistributed in this repository (downloaded by the ingest script).",
        "notes": [
            "Simulated run-to-failure data (single operating condition, single fault mode in FD001). Not field data.",
            f"RUL target is piece-wise linear: clipped at {RUL_CLIP} cycles (standard practice; early life shows no measurable degradation).",
            "Held-out evaluation uses the official test set (last observed cycle per engine vs. RUL_FD001.txt). "
            "Model selection uses GroupKFold by engine on the training set.",
            f"Constant channels dropped from modelling: {', '.join(const) or 'none'}.",
        ],
        "summary": {"train_rows": len(train), "test_rows": len(test), "engines_train": 100, "engines_test": 100,
                    "train_cycles_min/median/max": f"{train.groupby('unit').cycle.max().min()}/{int(train.groupby('unit').cycle.max().median())}/{train.groupby('unit').cycle.max().max()}",
                    "informative_sensors": len(useful)},
        "validation": [c.as_dict() for c in v.checks],
        "outliers": outlier_analysis(train, useful),
        "profile": column_profile(train[["cycle", *CMAPSS_OP, *useful, "rul", "rul_clipped"]]),
    }
    return write_dataset_version("cmapss_fd001", [raw], {"train": train, "test": test, "test_rul": test_rul},
                                 {"rul_clip": RUL_CLIP, "dropped_constant_channels": const, "sensors": useful}, quality)


# --------------------------------------------------------------------------------------------------
# KDD Cup 1999 (10 %)
# --------------------------------------------------------------------------------------------------
def ingest_kdd() -> dict:
    raw = download("kdd")
    with gzip.open(raw, "rt") as f:
        df = pd.read_csv(f, header=None, names=[*KDD_COLUMNS, "label"])
    n_raw = len(df)
    df["attack_type"] = df["label"].str.rstrip(".")
    v = Validation()
    v.add("41 feature columns + label", df.shape[1] == len(KDD_COLUMNS) + 2, f"shape={df.shape}")
    v.add("no missing values", df.isna().sum().sum() == 0)
    unknown = set(df["attack_type"].unique()) - set(KDD_ATTACK_CATEGORY)
    v.add("all labels map to a category", not unknown, f"unmapped: {sorted(unknown)}")
    v.add("rates within [0,1]", df[[c for c in KDD_COLUMNS if c.endswith("_rate")]].apply(lambda s: s.between(0, 1).all()).all())
    v.raise_if_failed()

    df["category"] = df["attack_type"].map(KDD_ATTACK_CATEGORY)
    dupes = int(df.duplicated(subset=[*KDD_COLUMNS, "attack_type"]).sum())
    df = df.drop_duplicates(subset=[*KDD_COLUMNS, "attack_type"]).reset_index(drop=True)  # dedupe BEFORE splitting (no train/test leakage)
    df = df.drop(columns=["label"])
    train, test = train_test_split(df, test_size=0.2, stratify=df["category"], random_state=SEED)

    quality = {
        "source": "UCI ML Repository #130 – KDD Cup 1999 Data (Stolfo et al., 1999), DOI 10.24432/C51C7N; 10 % subset (figshare mirror used by scikit-learn)",
        "licence": "CC BY 4.0",
        "notes": [
            "1998 DARPA/MIT Lincoln Lab simulated network traffic: a standard benchmark, but old and known to be unrepresentative of modern traffic. "
            "Scores indicate benchmark performance only.",
            f"{dupes} duplicate records ({dupes / n_raw:.1%} of the raw 10 % file) removed BEFORE the train/test split; naive random splits of the raw file leak duplicates and inflate results.",
            "u2r and r2l are extremely rare; per-class metrics are reported separately and treated with caution.",
            "In AEGISTWIN, held-out KDD test records are replayed as 'network connection events' attached to SIMULATED assets and labelled as dataset-derived.",
        ],
        "summary": {"raw_rows": n_raw, "rows_after_dedup": len(df), "duplicates_removed": dupes, "train_rows": len(train),
                    "test_rows": len(test), "split": f"stratified 80/20 by category, seed {SEED}"},
        "validation": [c.as_dict() for c in v.checks],
        "outliers": outlier_analysis(df, ["duration", "src_bytes", "dst_bytes", "count", "srv_count"]),
        "class_balance": df["category"].value_counts().to_dict(),
        "profile": column_profile(df[[c for c in KDD_COLUMNS if c not in KDD_CATEGORICAL][:12]]),
    }
    return write_dataset_version("kddcup99", [raw], {"train": train, "test": test},
                                 {"seed": SEED, "categorical": KDD_CATEGORICAL, "target": "category"}, quality)


INGESTERS = {"ai4i": ingest_ai4i, "cmapss": ingest_cmapss, "kdd": ingest_kdd}


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--dataset", default="all", choices=["all", *INGESTERS])
    args = ap.parse_args()
    for name in (INGESTERS if args.dataset == "all" else [args.dataset]):
        m = INGESTERS[name]()
        print(f"[{name}] version={m['version']} splits={ {k: v['rows'] for k, v in m['splits'].items()} }")


if __name__ == "__main__":
    main()
