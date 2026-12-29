"""Truncate the *runtime* tables (telemetry, predictions, security events, incidents, simulation runs, notifications).

Keeps users, sessions, assets, model_versions, audit_logs and feedback. Used by the scenario matrix so every scenario is judged on its own evidence
(the correlator deliberately merges evidence that overlaps in time/assets into one incident, so back-to-back scenarios contaminate each other).

Refuses to run when AEGIS_ENV=production. Usage:  python -I scripts/reset_runtime_data.py
"""
from __future__ import annotations

import os
import sys

import psycopg

RUNTIME_TABLES = ["sensor_readings", "cloud_metrics", "model_predictions", "security_events", "incidents", "simulation_runs", "notifications"]  # incidents CASCADEs to actions/correlation_results


def main() -> int:
    if os.environ.get("AEGIS_ENV", "development") == "production":
        print("refusing to truncate runtime data in production", file=sys.stderr)
        return 2
    url = os.environ.get("AEGIS_DATABASE_URL", "postgresql+psycopg://aegis@127.0.0.1:54329/aegistwin").replace("+psycopg", "")
    with psycopg.connect(url, autocommit=True) as conn:
        conn.execute(f"TRUNCATE {', '.join(RUNTIME_TABLES)} RESTART IDENTITY CASCADE")
    print("runtime tables truncated:", ", ".join(RUNTIME_TABLES))
    return 0


if __name__ == "__main__":
    sys.exit(main())
