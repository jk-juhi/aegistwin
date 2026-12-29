#!/usr/bin/env bash
# Runs every simulation scenario in ISOLATION against a locally started API and records pass/fail per scenario.
# For each scenario: stop the API (only the process this script started), truncate runtime tables, start a fresh engine, wait for /readyz,
# run scripts/smoke_e2e.py for that scenario. Results -> .run/scenario_matrix.log and .run/scenario_matrix.tsv
# Usage: scripts/scenario_matrix.sh [scenario ...]      (default: all seven)
set -uo pipefail
source "$(dirname "$0")/env.sh"
ROOT="$AEGIS_ROOT"; PY="$ROOT/.venv/bin/python"; RUN="$ROOT/.run"; PORT="${AEGIS_API_PORT:-8000}"; BASE="http://127.0.0.1:$PORT"
mkdir -p "$RUN"

declare -A ASSET=([bearing_degradation]=CNC-02 [cooling_failure]=OVEN-01 [pressure_leak]=COMP-01 [unauthorized_plc_change]=CNC-01
                  [credential_bruteforce]=CNC-01 [cloud_exfiltration]=CNC-01 [coincidental_noise]=CONV-02)
ORDER=(bearing_degradation cooling_failure pressure_leak unauthorized_plc_change credential_bruteforce cloud_exfiltration coincidental_noise)
[ "$#" -gt 0 ] && ORDER=("$@")

stop_api() {
  if [ -f "$RUN/api.pid" ]; then
    pid=$(cat "$RUN/api.pid"); kill "$pid" 2>/dev/null
    for _ in $(seq 1 30); do kill -0 "$pid" 2>/dev/null || break; sleep 1; done
    kill -0 "$pid" 2>/dev/null && { echo "SIGTERM ignored for 30s, sending SIGKILL to $pid" >&2; kill -9 "$pid"; }
    rm -f "$RUN/api.pid"
  fi
}
start_api() {
  # `cd` separated with `;` so that $! is uvicorn's PID (with `cd && cmd &` it would be the wrapper subshell and stop_api would orphan the server)
  if ss -ltn 2>/dev/null | grep -q ":$PORT "; then echo "port $PORT already in use; refusing to test against a stale server" >&2; return 1; fi
  (cd "$ROOT/backend"; nohup "$PY" -I -m uvicorn aegistwin.main:app --host 127.0.0.1 --port "$PORT" > "$RUN/api.log" 2>&1 & echo $! > "$RUN/api.pid")
  for _ in $(seq 1 90); do curl -fs "$BASE/readyz" >/dev/null 2>&1 && return 0; sleep 1; done
  echo "API did not become ready" >&2; return 1
}
trap stop_api EXIT

: > "$RUN/scenario_matrix.log"; printf 'scenario\tasset\tchecks_passed\tchecks_failed\tverdict_line\n' > "$RUN/scenario_matrix.tsv"
for sc in "${ORDER[@]}"; do
  asset="${ASSET[$sc]:-CNC-01}"
  echo "=== $sc on $asset" | tee -a "$RUN/scenario_matrix.log"
  stop_api; "$PY" -I "$ROOT/scripts/reset_runtime_data.py" >> "$RUN/scenario_matrix.log" 2>&1 || exit 1
  start_api || exit 1
  out=$("$PY" -I "$ROOT/scripts/smoke_e2e.py" "$BASE" --scenario "$sc" --asset "$asset" --timeout 200 2>&1)
  echo "$out" | grep -E "incident|verdict|FAIL|passed|expected" | tee -a "$RUN/scenario_matrix.log"
  line=$(echo "$out" | grep -E "verdict=" | head -1 | sed 's/^ *//')
  summ=$(echo "$out" | grep -E "[0-9]+ passed, [0-9]+ failed" | tail -1)
  printf '%s\t%s\t%s\t%s\t%s\n' "$sc" "$asset" "$(echo "$summ" | awk '{print $1}')" "$(echo "$summ" | awk '{print $3}')" "$line" >> "$RUN/scenario_matrix.tsv"
done
echo "done" | tee -a "$RUN/scenario_matrix.log"
