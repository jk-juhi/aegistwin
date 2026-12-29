#!/usr/bin/env bash
# Starts everything in ONE container: PostgreSQL -> migrations -> API (:8000) -> Next.js (:3000) -> Caddy (:$PORT, the only public port).
# All data is simulated, so the database lives on the container's ephemeral disk (fsync off for speed): it is empty again after a restart.
# Paths default to the container layout; the variables below let the same script run natively for testing.
set -euo pipefail

PORT="${PORT:-7860}"
PG_PORT="${PG_PORT:-5432}"
PGDATA="${PGDATA:-/home/user/pgdata}"
PGBIN="${PGBIN:-$(ls -d /usr/lib/postgresql/*/bin 2>/dev/null | sort -V | tail -1)}"
BACKEND_DIR="${BACKEND_DIR:-/app/backend}"
VENV_BIN="${VENV_BIN:-/app/backend/.venv/bin}"
WEB_DIR="${WEB_DIR:-/app/web}"
CADDYFILE="${CADDYFILE:-/app/infra/hf/Caddyfile}"
export PORT

export AEGIS_ENV="${AEGIS_ENV:-production}"
export AEGIS_COOKIE_SECURE="${AEGIS_COOKIE_SECURE:-true}"
export AEGIS_DATABASE_URL="postgresql+psycopg://aegis@127.0.0.1:${PG_PORT}/aegistwin"
# Hugging Face provides SPACE_HOST (e.g. user-space.hf.space); the browser origin must be allowed for the WebSocket in production.
if [ -n "${SPACE_HOST:-}" ]; then
  export AEGIS_CORS_ORIGINS="https://${SPACE_HOST}" AEGIS_PUBLIC_BASE_URL="https://${SPACE_HOST}"
fi
export XDG_DATA_HOME=/tmp/xdg-data XDG_CONFIG_HOME=/tmp/xdg-config
export PATH="$VENV_BIN:$PATH"

PIDS=()
cleanup() {
  trap - TERM INT EXIT
  echo "[start] shutting down"
  for p in "${PIDS[@]:-}"; do kill "$p" 2>/dev/null || true; done
  "$PGBIN/pg_ctl" -D "$PGDATA" -m fast stop >/dev/null 2>&1 || true
}
trap cleanup TERM INT EXIT

echo "[start] postgres in $PGDATA ($PGBIN)"
if [ ! -s "$PGDATA/PG_VERSION" ]; then
  mkdir -p "$PGDATA"
  "$PGBIN/initdb" -D "$PGDATA" -U aegis --auth=trust -E UTF8 >/dev/null
fi
"$PGBIN/pg_ctl" -D "$PGDATA" -w -t 90 -l /tmp/postgres.log \
  -o "-p $PG_PORT -c listen_addresses=127.0.0.1 -c unix_socket_directories=/tmp -c fsync=off -c synchronous_commit=off -c full_page_writes=off -c shared_buffers=128MB -c max_connections=60" start
# create the application database (psycopg is already installed, so this needs no PostgreSQL client tools)
PG_PORT="$PG_PORT" python - <<'PY'
import os
import psycopg
with psycopg.connect(f"postgresql://aegis@127.0.0.1:{os.environ['PG_PORT']}/postgres", autocommit=True) as c:
    if not c.execute("select 1 from pg_database where datname = 'aegistwin'").fetchone():
        c.execute("create database aegistwin")
        print("[start] created database aegistwin")
PY

echo "[start] migrations"
( cd "$BACKEND_DIR" && alembic upgrade head )


echo "[start] api"
( cd "$BACKEND_DIR" && exec uvicorn aegistwin.main:app --host 127.0.0.1 --port 8000 --workers 1 --proxy-headers --forwarded-allow-ips='*' --no-server-header ) &
PIDS+=($!)
echo "[start] web"
( cd "$WEB_DIR" && PORT=3000 HOSTNAME=127.0.0.1 exec node server.js ) &
PIDS+=($!)
echo "[start] proxy on :$PORT"
caddy run --config "$CADDYFILE" --adapter caddyfile &
PIDS+=($!)

# if any component dies the container exits, so the platform restarts the whole thing
wait -n
echo "[start] a component exited; stopping" >&2
exit 1
