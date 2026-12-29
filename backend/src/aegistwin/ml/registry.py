"""File-based model registry (the DB `model_versions` table mirrors it for the UI).

Layout:  models/<name>/<version>/{model.joblib, manifest.json, evaluation.json, evaluation.md}
         models/<name>/ACTIVE    -> version currently serving (promotion / rollback = rewrite this pointer)
         models/<name>/history.jsonl -> append-only audit trail of registrations, promotions, rollbacks

Artifacts are joblib pickles: they must only ever be loaded from this trusted directory, and every load verifies the
sha256 recorded in the manifest first. (In production the directory is replaced by an object-store prefix with the same layout.)
"""
from __future__ import annotations

import json
import shutil
from datetime import UTC, datetime
from pathlib import Path
from typing import Any

import joblib

from .common import MODELS_DIR, sha256_file, utcnow_iso


def _dir(name: str) -> Path:
    return MODELS_DIR / name


def new_version(data_version: str) -> str:
    return f"{datetime.now(UTC):%Y%m%d%H%M%S}-{data_version[:6]}"


def register(name: str, artifact: Any, *, version: str, metrics: dict[str, Any], report_md: str, meta: dict[str, Any],
             promote: bool = True, kind: str = "baseline") -> Path:
    """Persist an artifact + evaluation. `kind`: 'trained' (real ML artifact) | 'baseline' (clearly-labelled dev baseline)."""
    d = _dir(name) / version
    d.mkdir(parents=True, exist_ok=True)
    joblib.dump(artifact, d / "model.joblib", compress=3)
    (d / "evaluation.json").write_text(json.dumps(metrics, indent=2, default=str))
    (d / "evaluation.md").write_text(report_md)
    manifest = {"name": name, "version": version, "kind": kind, "created_at": utcnow_iso(),
                "artifact_sha256": sha256_file(d / "model.joblib"), "artifact_bytes": (d / "model.joblib").stat().st_size, **meta}
    (d / "manifest.json").write_text(json.dumps(manifest, indent=2, default=str))
    _log(name, {"event": "registered", "version": version})
    if promote or not (_dir(name) / "ACTIVE").exists():
        promote_version(name, version, reason="initial registration" if promote else "first version")
    return d


def _log(name: str, rec: dict[str, Any]) -> None:
    with open(_dir(name) / "history.jsonl", "a") as f:
        f.write(json.dumps({"at": utcnow_iso(), **rec}) + "\n")


def list_versions(name: str) -> list[dict[str, Any]]:
    base = _dir(name)
    if not base.exists():
        return []
    active = active_version(name)
    out = []
    for d in sorted(p for p in base.iterdir() if p.is_dir()):
        mf = d / "manifest.json"
        if mf.exists():
            m = json.loads(mf.read_text())
            m["active"] = d.name == active
            m["metrics"] = json.loads((d / "evaluation.json").read_text()) if (d / "evaluation.json").exists() else {}
            out.append(m)
    return out


def list_models() -> list[str]:
    return sorted(p.name for p in MODELS_DIR.iterdir() if p.is_dir() and (p / "ACTIVE").exists()) if MODELS_DIR.exists() else []


def active_version(name: str) -> str | None:
    p = _dir(name) / "ACTIVE"
    return p.read_text().strip() if p.exists() else None


def promote_version(name: str, version: str, reason: str = "") -> None:
    if not (_dir(name) / version / "manifest.json").exists():
        raise FileNotFoundError(f"{name}:{version} not found")
    prev = active_version(name)
    (_dir(name) / "ACTIVE").write_text(version)
    _log(name, {"event": "promoted" if prev != version else "re-promoted", "version": version, "previous": prev, "reason": reason})


def rollback(name: str, reason: str = "manual rollback") -> str:
    """Re-activate the version that was active immediately before the current one (from the audit trail)."""
    cur = active_version(name)
    hist = [json.loads(line) for line in (_dir(name) / "history.jsonl").read_text().splitlines()]
    prev = next((h["previous"] for h in reversed(hist) if h.get("event") == "promoted" and h.get("version") == cur and h.get("previous")), None)
    if not prev:
        raise RuntimeError("no previous version to roll back to")
    promote_version(name, prev, reason=reason)
    _log(name, {"event": "rollback", "from": cur, "to": prev, "reason": reason})
    return prev


def load(name: str, version: str | None = None) -> tuple[Any, dict[str, Any]]:
    version = version or active_version(name)
    if not version:
        raise FileNotFoundError(f"model '{name}' has no active version; run the training script")
    d = _dir(name) / version
    manifest = json.loads((d / "manifest.json").read_text())
    if sha256_file(d / "model.joblib") != manifest["artifact_sha256"]:
        raise RuntimeError(f"artifact checksum mismatch for {name}:{version} – refusing to load")
    return joblib.load(d / "model.joblib"), manifest


def delete_version(name: str, version: str) -> None:
    if version == active_version(name):
        raise RuntimeError("cannot delete the active version")
    shutil.rmtree(_dir(name) / version)
