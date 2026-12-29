#!/bin/sh
# Waits for PostgreSQL, applies migrations, then starts the API. One worker on purpose: the simulation engine is a singleton (leader election uses a
# PostgreSQL advisory lock, so extra replicas would simply stay followers) and the rate limiter / token budget are per process (see docs/SECURITY.md).
set -eu
python - <<'PY'
import os, sys, time
import psycopg
url = os.environ.get("AEGIS_DATABASE_URL", "").replace("postgresql+psycopg", "postgresql")
if not url:
    sys.exit("AEGIS_DATABASE_URL is not set")
for i in range(60):
    try:
        psycopg.connect(url, connect_timeout=3).close()
        break
    except Exception as e:  # noqa: BLE001
        print(f"waiting for database ({i + 1}/60): {type(e).__name__}", flush=True)
        time.sleep(2)
else:
    sys.exit("database never became reachable")
PY
alembic upgrade head
exec uvicorn aegistwin.main:app --host 0.0.0.0 --port 8000 --workers 1 --proxy-headers --forwarded-allow-ips='*' --no-server-header
