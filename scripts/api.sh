#!/usr/bin/env bash
# Local dev API (uvicorn) lifecycle. Usage: scripts/api.sh {start|stop|status|restart|logs}
# Only ever signals the PID this script recorded in .run/api.pid.
set -uo pipefail
source "$(dirname "$0")/env.sh"
ROOT="$AEGIS_ROOT"; RUN="$ROOT/.run"; PORT="${AEGIS_API_PORT:-8000}"; if [ "$PORT" = 8000 ]; then PIDF="$RUN/api.pid"; LOGF="$RUN/api.log"; else PIDF="$RUN/api-$PORT.pid"; LOGF="$RUN/api-$PORT.log"; fi   # extra instances (e.g. a UI sandbox on 8001) get their own pid/log
mkdir -p "$RUN"
running() { [ -f "$PIDF" ] && kill -0 "$(cat "$PIDF")" 2>/dev/null; }
case "${1:-status}" in
  start)
    if running; then echo "already running (pid $(cat "$PIDF"))"; exit 0; fi
    # NB: `cd` must be separated with `;` - in `cd X && cmd &` the `&` backgrounds the whole list and $! would be the wrapper subshell, not uvicorn.
    if ss -ltn 2>/dev/null | grep -q ":$PORT "; then echo "port $PORT is already in use by another process; not starting" >&2; exit 1; fi
    (cd "$ROOT/backend"; nohup "$ROOT/.venv/bin/python" -I -m uvicorn aegistwin.main:app --host 127.0.0.1 --port "$PORT" > "$LOGF" 2>&1 & echo $! > "$PIDF")
    for _ in $(seq 1 90); do curl -fs "http://127.0.0.1:$PORT/readyz" >/dev/null 2>&1 && { echo "ready (pid $(cat "$PIDF"))"; exit 0; }; sleep 1; done
    echo "did not become ready; see $LOGF" >&2; exit 1 ;;
  stop)
    if running; then pid=$(cat "$PIDF"); kill "$pid"; for _ in $(seq 1 30); do kill -0 "$pid" 2>/dev/null || break; sleep 1; done; kill -0 "$pid" 2>/dev/null && { echo "SIGTERM ignored for 30s, sending SIGKILL to $pid" >&2; kill -9 "$pid"; }; fi
    rm -f "$PIDF"; echo stopped ;;
  restart) "$0" stop; "$0" start ;;
  status) if running; then echo "running (pid $(cat "$PIDF"))"; curl -s "http://127.0.0.1:$PORT/readyz"; echo; else echo "not running"; fi ;;
  logs) tail -n "${2:-60}" "$LOGF" ;;
esac
