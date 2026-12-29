#!/usr/bin/env bash
# Logical PostgreSQL backup (custom format, compressed) into ./backups, keeping the newest N (default 14). Run from the repo directory of a running stack.
#   bash infra/scripts/backup_db.sh            # manual
#   0 3 * * * cd /opt/aegistwin && bash infra/scripts/backup_db.sh >> backups/backup.log 2>&1     # cron example
# Restore with infra/scripts/restore_db.sh. Copy the files off the host (object storage, another machine): a backup on the same disk is not a disaster-recovery plan.
set -euo pipefail
cd "$(dirname "$0")/../.."
KEEP="${KEEP:-14}"
mkdir -p backups
stamp="$(date -u +%Y%m%dT%H%M%SZ)"
out="backups/aegistwin-${stamp}.dump"
docker compose exec -T db sh -c 'pg_dump -U "$POSTGRES_USER" -d "$POSTGRES_DB" --format=custom --compress=6' > "${out}.part"
mv "${out}.part" "${out}"
size="$(wc -c < "${out}")"
[ "${size}" -gt 1024 ] || { echo "backup suspiciously small (${size} bytes): ${out}" >&2; exit 1; }
echo "backup written: ${out} (${size} bytes)"
# retention
ls -1t backups/aegistwin-*.dump 2>/dev/null | tail -n +"$((KEEP + 1))" | while read -r old; do echo "pruning ${old}"; rm -- "${old}"; done
