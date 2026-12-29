#!/usr/bin/env bash
# Restore a dump made by backup_db.sh into the RUNNING stack's database. DESTRUCTIVE: replaces the current database contents.
#   bash infra/scripts/restore_db.sh backups/aegistwin-20260101T030000Z.dump
# Procedure: stop the API (so nothing writes), drop and recreate the schema, restore, start the API (it re-applies migrations on start).
set -euo pipefail
cd "$(dirname "$0")/../.."
FILE="${1:?path to a .dump file made by backup_db.sh}"
[ -s "${FILE}" ] || { echo "no such file: ${FILE}" >&2; exit 1; }
if [ "${CONFIRM:-}" != "yes" ]; then
  echo "This REPLACES the current database with ${FILE}. Re-run with CONFIRM=yes to proceed." >&2
  exit 2
fi
docker compose stop backend
docker compose exec -T db sh -c 'psql -v ON_ERROR_STOP=1 -U "$POSTGRES_USER" -d "$POSTGRES_DB" -c "DROP SCHEMA public CASCADE; CREATE SCHEMA public;"'
docker compose exec -T db sh -c 'pg_restore -U "$POSTGRES_USER" -d "$POSTGRES_DB" --no-owner --exit-on-error' < "${FILE}"
docker compose start backend
echo "restored ${FILE}; waiting for the API..."
for i in $(seq 1 60); do
  docker compose exec -T backend python -c "import urllib.request,sys; sys.exit(0 if urllib.request.urlopen('http://127.0.0.1:8000/readyz', timeout=4).status==200 else 1)" 2>/dev/null && { echo "ready"; exit 0; }
  sleep 3
done
echo "API not ready after restore - check: docker compose logs backend" >&2
exit 1
