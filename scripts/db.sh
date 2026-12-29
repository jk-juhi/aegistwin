#!/usr/bin/env bash
# Local development PostgreSQL (user-level, no root). Usage: scripts/db.sh {start|stop|status|reset}
set -euo pipefail
source "$(dirname "$0")/env.sh"
PGDATA="$AEGIS_ROOT/.pgdata"; PORT="${AEGIS_PG_PORT:-54329}"
case "${1:-status}" in
  start)
    if [ ! -d "$PGDATA" ]; then
      initdb -D "$PGDATA" -U aegis --auth=trust --encoding=UTF8 >/dev/null
      echo "unix_socket_directories = '/tmp'" >> "$PGDATA/postgresql.conf"
    fi
    pg_ctl -D "$PGDATA" -o "-p $PORT -c listen_addresses=127.0.0.1" -l "$AEGIS_ROOT/.run/postgres.log" -w start || true
    ;;
  stop) pg_ctl -D "$PGDATA" -m fast stop ;;
  status) pg_ctl -D "$PGDATA" status || true ;;
  reset) pg_ctl -D "$PGDATA" -m immediate stop 2>/dev/null || true; rm -rf "$PGDATA"; "$0" start ;;
esac
