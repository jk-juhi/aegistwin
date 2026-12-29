#!/usr/bin/env bash
# Black-box health probe of a deployed URL (exit 0 = healthy). Used by humans, cron and uptime checks.
#   bash infra/scripts/healthcheck.sh https://aegistwin.example.org
set -uo pipefail
BASE="${1:?base URL, e.g. https://aegistwin.example.org}"
BASE="${BASE%/}"
fail=0
check() { # name, url, expected substring
  local body code
  body="$(curl -sS --max-time 10 -w '\n%{http_code}' "$2" 2>&1)" || { echo "FAIL $1: $body"; fail=1; return; }
  code="${body##*$'\n'}"; body="${body%$'\n'*}"
  if [ "$code" = "200" ] && printf '%s' "$body" | grep -q "$3"; then echo "ok   $1"; else echo "FAIL $1 (HTTP $code)"; fail=1; fi
}
check "liveness  /healthz" "$BASE/healthz" "ok"
check "readiness /readyz (db + models + engine)" "$BASE/readyz" '"status":"ready"'
check "public status" "$BASE/api/public/status" '"simulated":true'
check "web app" "$BASE/" "AEGISTWIN"
code="$(curl -s -o /dev/null -w '%{http_code}' --max-time 10 "$BASE/metrics")"
if [ "$code" = "404" ] || [ "$code" = "403" ]; then echo "ok   /metrics is not public (HTTP $code)"; else echo "FAIL /metrics is publicly reachable (HTTP $code)"; fail=1; fi
exit "$fail"
