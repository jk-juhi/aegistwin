"""Shared data-engineering utilities: paths, hashing, dataset versioning, validation and quality reports."""
from __future__ import annotations

import hashlib
import json
from dataclasses import dataclass, field
from datetime import UTC, datetime
from pathlib import Path
from typing import Any

import numpy as np
import pandas as pd

PIPELINE_VERSION = "1.0.0"  # bump when cleaning / feature logic changes -> new dataset version hash

REPO_ROOT = Path(__file__).resolve().parents[4]
DATA_RAW = REPO_ROOT / "data" / "raw"
DATA_PROCESSED = REPO_ROOT / "data" / "processed"
DATA_REPORTS = REPO_ROOT / "data" / "reports"
MODELS_DIR = REPO_ROOT / "models"


def sha256_file(path: Path, chunk: int = 1 << 20) -> str:
    h = hashlib.sha256()
    with open(path, "rb") as f:
        while block := f.read(chunk):
            h.update(block)
    return h.hexdigest()


def sha256_text(text: str) -> str:
    return hashlib.sha256(text.encode()).hexdigest()


def utcnow_iso() -> str:
    return datetime.now(UTC).isoformat(timespec="seconds")


@dataclass
class Check:
    name: str
    passed: bool
    detail: str = ""

    def as_dict(self) -> dict[str, Any]:
        return {"name": self.name, "passed": bool(self.passed), "detail": self.detail}


@dataclass
class Validation:
    checks: list[Check] = field(default_factory=list)

    def add(self, name: str, passed: bool, detail: str = "") -> bool:
        self.checks.append(Check(name, bool(passed), detail))
        return bool(passed)

    @property
    def ok(self) -> bool:
        return all(c.passed for c in self.checks)

    def raise_if_failed(self) -> None:
        bad = [c for c in self.checks if not c.passed]
        if bad:
            raise ValueError("Data validation failed: " + "; ".join(f"{c.name} ({c.detail})" for c in bad))


def outlier_analysis(df: pd.DataFrame, columns: list[str]) -> dict[str, dict[str, float]]:
    """IQR (1.5x) and |z|>4 outlier counts per numeric column. Outliers are reported, not removed:
    in condition-monitoring data extreme values often *are* the failure signal."""
    out: dict[str, dict[str, float]] = {}
    for c in columns:
        s = pd.to_numeric(df[c], errors="coerce").dropna()
        if s.empty:
            continue
        q1, q3 = s.quantile([0.25, 0.75])
        iqr = q3 - q1
        lo, hi = q1 - 1.5 * iqr, q3 + 1.5 * iqr
        n_iqr = int(((s < lo) | (s > hi)).sum())
        std = s.std(ddof=0)
        n_z = int((np.abs((s - s.mean()) / std) > 4).sum()) if std > 0 else 0
        out[c] = {
            "iqr_lower": float(lo), "iqr_upper": float(hi),
            "iqr_outliers": n_iqr, "iqr_outlier_pct": round(100 * n_iqr / len(s), 3),
            "z4_outliers": n_z,
        }
    return out


def column_profile(df: pd.DataFrame) -> dict[str, dict[str, Any]]:
    prof: dict[str, dict[str, Any]] = {}
    for c in df.columns:
        s = df[c]
        p: dict[str, Any] = {"dtype": str(s.dtype), "missing": int(s.isna().sum()), "unique": int(s.nunique(dropna=True))}
        if pd.api.types.is_numeric_dtype(s) and not pd.api.types.is_bool_dtype(s):
            p.update(min=float(s.min()), max=float(s.max()), mean=round(float(s.mean()), 5), std=round(float(s.std(ddof=0)), 5))
        prof[c] = p
    return prof


def write_dataset_version(
    name: str,
    raw_files: list[Path],
    frames: dict[str, pd.DataFrame],
    meta: dict[str, Any],
    quality: dict[str, Any],
) -> dict[str, Any]:
    """Persist processed splits as parquet under a content-addressed version and write the manifest + quality report."""
    raw_hashes = {p.name: sha256_file(p) for p in raw_files}
    version = sha256_text(json.dumps({"raw": raw_hashes, "pipeline": PIPELINE_VERSION, "meta": meta}, sort_keys=True))[:12]
    out_dir = DATA_PROCESSED / name / version
    out_dir.mkdir(parents=True, exist_ok=True)
    files = {}
    for split, df in frames.items():
        p = out_dir / f"{split}.parquet"
        df.to_parquet(p, index=False)
        files[split] = {"path": str(p.relative_to(REPO_ROOT)), "rows": len(df), "sha256": sha256_file(p)}
    manifest = {
        "dataset": name, "version": version, "pipeline_version": PIPELINE_VERSION, "created_at": utcnow_iso(),
        "raw_sha256": raw_hashes, "splits": files, "meta": meta,
    }
    (out_dir / "manifest.json").write_text(json.dumps(manifest, indent=2))
    (DATA_PROCESSED / name / "LATEST").write_text(version)

    DATA_REPORTS.mkdir(parents=True, exist_ok=True)
    report = {"dataset": name, "version": version, "generated_at": utcnow_iso(), **quality}
    (DATA_REPORTS / f"{name}_quality.json").write_text(json.dumps(report, indent=2, default=str))
    (DATA_REPORTS / f"{name}_quality.md").write_text(render_quality_md(report))
    return manifest


def latest_version_dir(name: str) -> Path:
    ptr = DATA_PROCESSED / name / "LATEST"
    if not ptr.exists():
        raise FileNotFoundError(f"No processed dataset '{name}'. Run: python -m aegistwin.ml.ingest")
    return DATA_PROCESSED / name / ptr.read_text().strip()


def load_split(name: str, split: str) -> pd.DataFrame:
    return pd.read_parquet(latest_version_dir(name) / f"{split}.parquet")


def load_manifest(name: str) -> dict[str, Any]:
    return json.loads((latest_version_dir(name) / "manifest.json").read_text())


def render_quality_md(r: dict[str, Any]) -> str:
    lines = [f"# Data quality report – {r['dataset']} (version `{r['version']}`)", "",
             f"Generated: {r['generated_at']}", "", f"**Source:** {r.get('source', '')}  ", f"**Licence:** {r.get('licence', '')}", ""]
    if r.get("notes"):
        lines += ["## Notes / caveats", ""] + [f"- {n}" for n in r["notes"]] + [""]
    lines += ["## Summary", ""]
    for k, v in r.get("summary", {}).items():
        lines.append(f"- **{k}:** {v}")
    lines += ["", "## Validation checks", "", "| Check | Result | Detail |", "|---|---|---|"]
    for c in r.get("validation", []):
        lines.append(f"| {c['name']} | {'PASS' if c['passed'] else 'FAIL'} | {c['detail']} |")
    if r.get("outliers"):
        lines += ["", "## Outlier analysis (reported, not removed)", "", "| Column | IQR outliers | % | |z|>4 |", "|---|---|---|---|"]
        for col, o in r["outliers"].items():
            lines.append(f"| {col} | {o['iqr_outliers']} | {o['iqr_outlier_pct']} | {o['z4_outliers']} |")
    if r.get("class_balance"):
        lines += ["", "## Class balance", ""] + [f"- {k}: {v}" for k, v in r["class_balance"].items()]
    if r.get("profile"):
        lines += ["", "## Column profile", "", "| Column | dtype | missing | unique | min | max | mean |", "|---|---|---|---|---|---|---|"]
        for col, p in r["profile"].items():
            lines.append(f"| {col} | {p['dtype']} | {p['missing']} | {p['unique']} | {p.get('min', '')} | {p.get('max', '')} | {p.get('mean', '')} |")
    return "\n".join(lines) + "\n"
