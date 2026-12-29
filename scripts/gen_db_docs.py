"""Generates docs/DATABASE.md from the SQLAlchemy metadata (tables, columns, keys, indexes) so the schema documentation cannot drift.
Run from outside the repo:  python -I scripts/gen_db_docs.py"""
from __future__ import annotations

from pathlib import Path

from aegistwin.db import models  # noqa: F401  (registers the tables)
from aegistwin.db.session import Base

PURPOSE = {
    "users": "Accounts (bcrypt password hash, role, active flag, guest-demo flag).",
    "sessions": "Server-side sessions; only the SHA-256 hash of the token is stored; revocable.",
    "password_reset_tokens": "Single-use, expiring reset tokens (hash only).",
    "audit_logs": "Security-relevant actions (logins, permission denials, role changes, model promotions, containment actions…).",
    "assets": "The simulated plant: machines, PLCs, network devices, servers, cloud services (position, zone, criticality).",
    "asset_links": "Topology edges between assets (controls, network, material_flow…).",
    "sensor_readings": "Simulated telemetry, 1 Hz per running machine; pruned after the retention window.",
    "cloud_metrics": "Simulated cloud service metrics (CPU, memory, egress, ingest, API error rate).",
    "model_predictions": "Anomaly scores/labels and failure-risk predictions with explanations and model version.",
    "model_versions": "Registry mirror: which version of each model is active, with metrics.",
    "retraining_jobs": "Background retraining jobs, candidate version, promotion-gate result.",
    "security_events": "Detected events (rules + ML), severity, confidence, MITRE ids, origin (simulated / dataset replay).",
    "correlation_results": "Every correlation run per cluster: scores, verdict, graph and explanation.",
    "incidents": "Incidents with verdict, risk, status and the full explainable report (JSON).",
    "incident_actions": "Status changes, comments and (simulated) containment actions per incident.",
    "simulation_runs": "Scenarios launched from the Simulation Lab and their outcome.",
    "maintenance_records": "Maintenance work orders.",
    "notifications": "In-app notifications (per user or broadcast).",
    "usage_events": "Pseudonymous page-view/usage events for product analytics (random anonymous id; no name or e-mail).",
    "contact_messages": "Messages from the public contact form.",
    "feedback": "In-app feedback.",
}


def main() -> None:
    out = ["# Database schema", "",
           "Generated from the SQLAlchemy models by `scripts/gen_db_docs.py` – do not edit by hand. PostgreSQL 17, managed with Alembic (`backend/alembic/versions/`; apply with `alembic upgrade head`; the container entrypoint does this on start). "
           f"{len(Base.metadata.tables)} tables.", ""]
    for t in sorted(Base.metadata.tables.values(), key=lambda t: t.name):
        out += [f"## `{t.name}`", "", PURPOSE.get(t.name, ""), "", "| Column | Type | Null | Key / default |", "|---|---|---|---|"]
        fks = {c.name: list(c.foreign_keys) for c in t.columns}
        for c in t.columns:
            key = []
            if c.primary_key:
                key.append("PK")
            if fks[c.name]:
                key.append("FK → " + ", ".join(f"`{fk.column.table.name}.{fk.column.name}`" for fk in fks[c.name]))
            if c.unique:
                key.append("unique")
            if c.index:
                key.append("indexed")
            if c.server_default is not None:
                key.append("server default")
            out.append(f"| `{c.name}` | {c.type} | {'yes' if c.nullable else 'no'} | {', '.join(key)} |")
        idx = [f"`{i.name}` ({', '.join(c.name for c in i.columns)})" for i in t.indexes if len(i.columns) > 1 or not any(c.index for c in i.columns)]
        if idx:
            out += ["", "Indexes: " + "; ".join(idx)]
        out.append("")
    path = Path(__file__).resolve().parents[1] / "docs" / "DATABASE.md"
    path.write_text("\n".join(out))
    print(f"wrote {path}")


if __name__ == "__main__":
    main()
