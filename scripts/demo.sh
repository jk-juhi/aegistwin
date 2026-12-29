#!/usr/bin/env bash
# One-link demo: the whole product (PostgreSQL + API + web + reverse proxy) behind a single address, http://localhost:7860.
# It runs the same production-mode stack as the container image (infra/hf/start.sh), natively, with simulated data only.
#
#   scripts/demo.sh start     build the web app if needed, start everything, print the link
#   scripts/demo.sh public    start (if needed) and also open a temporary public https link (localhost.run tunnel)
#   scripts/demo.sh status    show what is running and the link(s)
#   scripts/demo.sh logs      tail the stack log (add a number of lines as 2nd argument)
#   scripts/demo.sh stop      stop the tunnel and the stack (only the processes this script started)
#   scripts/demo.sh reset     stop and delete the demo database (accounts, incidents) so the next start is empty
#   scripts/demo.sh build     force a rebuild of the web app
#
# Needs: the Python venv (.venv), node + PostgreSQL on PATH (scripts/env.sh), caddy, rsync; ssh for `public`.
# Open the link as http://localhost:7860 (not an IP address): the session cookie is Secure and browsers only accept that on localhost/https.
set -uo pipefail
source "$(dirname "$0")/env.sh"
ROOT="$AEGIS_ROOT"; RUN="$ROOT/.run"
PORT="${DEMO_PORT:-7860}"; PG_PORT="${DEMO_PG_PORT:-54339}"
PGDATA="$RUN/demo-pg"; WEBCOPY="$RUN/web-build"; WEBDIR="$WEBCOPY/.next/standalone"
STACK_PID="$RUN/demo-stack.pid"; STACK_LOG="$RUN/demo-stack.log"
TUN_PID="$RUN/demo-tunnel.pid"; TUN_LOG="$RUN/demo-tunnel.log"
mkdir -p "$RUN"

alive() { [ -f "$1" ] && kill -0 "$(cat "$1")" 2>/dev/null; }
need() { command -v "$1" >/dev/null 2>&1 || { echo "missing required tool: $1 ($2)" >&2; exit 1; }; }
tunnel_url() { grep 'tunneled with tls termination' "$TUN_LOG" 2>/dev/null | tail -1 | grep -o 'https://[^ ]*'; }
stop_pid() {  # SIGTERM, wait up to 30 s, then SIGKILL; only for a pid this script recorded
  [ -f "$1" ] || return 0
  local pid; pid=$(cat "$1")
  if kill -0 "$pid" 2>/dev/null; then
    kill "$pid"
    for _ in $(seq 1 30); do kill -0 "$pid" 2>/dev/null || break; sleep 1; done
    kill -0 "$pid" 2>/dev/null && { echo "pid $pid ignored SIGTERM for 30 s, sending SIGKILL" >&2; kill -9 "$pid"; }
  fi
  rm -f "$1"
}

web_is_stale() {
  [ ! -f "$WEBDIR/server.js" ] && return 0
  [ -n "$(find "$ROOT/frontend/src" "$ROOT/frontend/public" "$ROOT/frontend/package.json" "$ROOT/frontend/next.config.ts" -newer "$WEBDIR/server.js" -print -quit)" ]
}

build_web() {
  if [ "${1:-}" != force ] && ! web_is_stale; then return 0; fi
  echo "[demo] building the web app (about a minute) ..."
  mkdir -p "$WEBCOPY"
  # a separate copy keeps this build (API proxied to 127.0.0.1:8000) apart from the dev server's .next; node_modules is hard-linked, not copied
  rsync -a --delete --exclude node_modules --exclude .next --exclude '.env*' --exclude test-results --exclude playwright-report "$ROOT/frontend/" "$WEBCOPY/" || return 1
  [ -d "$WEBCOPY/node_modules" ] || cp -al "$ROOT/frontend/node_modules" "$WEBCOPY/node_modules" || return 1
  ( cd "$WEBCOPY" && BACKEND_URL=http://127.0.0.1:8000 NEXT_TELEMETRY_DISABLED=1 npm run build > "$RUN/demo-build.log" 2>&1 ) \
    || { echo "[demo] web build failed; see $RUN/demo-build.log" >&2; return 1; }
  mkdir -p "$WEBDIR/.next" && rm -rf "$WEBDIR/.next/static" "$WEBDIR/public"
  cp -r "$WEBCOPY/.next/static" "$WEBDIR/.next/static" && cp -r "$WEBCOPY/public" "$WEBDIR/public"
}

start_stack() {
  if alive "$STACK_PID"; then return 0; fi
  need caddy "a single static binary from https://github.com/caddyserver/caddy/releases, put it on PATH"
  need rsync "apt install rsync"
  [ -x "$ROOT/.venv/bin/uvicorn" ] || { echo "Python venv missing at $ROOT/.venv (see docs/INSTALL.md)" >&2; exit 1; }
  if ss -ltn 2>/dev/null | grep -q ":$PORT "; then echo "port $PORT is already in use by another process; not starting (set DEMO_PORT to use another)" >&2; exit 1; fi
  build_web || exit 1
  echo "[demo] starting PostgreSQL, API, web and proxy ..."
  (
    cd "$RUN" || exit 1
    export PORT PG_PORT PGDATA
    export PGBIN="$(dirname "$(command -v pg_ctl)")" BACKEND_DIR="$ROOT/backend" VENV_BIN="$ROOT/.venv/bin" WEB_DIR="$WEBDIR" CADDYFILE="$ROOT/infra/hf/Caddyfile"
    nohup bash "$ROOT/infra/hf/start.sh" > "$STACK_LOG" 2>&1 < /dev/null &
    echo $! > "$STACK_PID"
  )
  for _ in $(seq 1 120); do
    curl -fs "http://localhost:$PORT/readyz" >/dev/null 2>&1 && { echo "[demo] ready: http://localhost:$PORT"; return 0; }
    alive "$STACK_PID" || { echo "[demo] the stack exited while starting; last log lines:" >&2; tail -n 20 "$STACK_LOG" >&2; rm -f "$STACK_PID"; exit 1; }
    sleep 1
  done
  echo "[demo] did not become ready within 120 s; see $STACK_LOG" >&2; exit 1
}

start_tunnel() {
  if alive "$TUN_PID"; then return 0; fi
  need ssh "apt install openssh-client"
  : > "$TUN_LOG"
  (
    nohup ssh -o StrictHostKeyChecking=accept-new -o ServerAliveInterval=30 -o ExitOnForwardFailure=yes \
      -R "80:localhost:$PORT" nokey@localhost.run > "$TUN_LOG" 2>&1 < /dev/null &
    echo $! > "$TUN_PID"
  )
  for _ in $(seq 1 45); do
    [ -n "$(tunnel_url)" ] && return 0
    alive "$TUN_PID" || break
    sleep 1
  done
  echo "[demo] the tunnel did not come up; see $TUN_LOG" >&2; stop_pid "$TUN_PID"; exit 1
}

show() {
  echo "Local link : http://localhost:$PORT"
  local u; u=$(tunnel_url); alive "$TUN_PID" && [ -n "$u" ] && echo "Public link: $u   (temporary: localhost.run rotates it, and it only works while this PC is on)"
  return 0
}

case "${1:-status}" in
  start)  start_stack; show ;;
  build)  build_web force ;;
  public) start_stack; start_tunnel; show
          echo "Anyone with the public link can use the guest demo (shared analyst login) or register a viewer account. All data is simulated." ;;
  status) if alive "$STACK_PID"; then echo "stack: running (pid $(cat "$STACK_PID"))"; curl -s "http://localhost:$PORT/readyz"; echo; show; else echo "stack: not running"; fi ;;
  logs)   tail -n "${2:-60}" "$STACK_LOG" ;;
  stop)   stop_pid "$TUN_PID"; stop_pid "$STACK_PID"; echo stopped ;;
  reset)  stop_pid "$TUN_PID"; stop_pid "$STACK_PID"; [ -d "$PGDATA" ] && rm -r "$PGDATA"; echo "demo database deleted" ;;
  *)      sed -n '2,13p' "$0"; exit 2 ;;
esac
