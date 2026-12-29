#!/usr/bin/env bash
# Runs ON the Docker host (called by .github/workflows/deploy.yml, or by hand). Pulls the published images and restarts the stack.
#   bash infra/scripts/deploy_host.sh ghcr.io/<owner>/aegistwin <tag>
# Requires: Docker + compose plugin, a filled-in .env next to docker-compose.yml. Takes a database backup first.
set -euo pipefail
PREFIX="${1:?image prefix, e.g. ghcr.io/owner/aegistwin}"
TAG="${2:?image tag}"
cd "$(dirname "$0")/../.."
[ -f .env ] || { echo ".env is missing - copy .env.example and fill it in" >&2; exit 1; }

if docker compose ps --status running --services 2>/dev/null | grep -qx db; then
  echo "== backup before deploy"
  bash infra/scripts/backup_db.sh
fi

echo "== pull ${PREFIX}-{api,web}:${TAG}"
docker pull "${PREFIX}-api:${TAG}"
docker pull "${PREFIX}-web:${TAG}"
docker tag "${PREFIX}-api:${TAG}" aegistwin-api:local
docker tag "${PREFIX}-web:${TAG}" aegistwin-web:local

echo "== restart (no rebuild: compose uses the tagged local images)"
docker compose up -d --no-build --remove-orphans

echo "== wait for readiness"
for i in $(seq 1 60); do
  if docker compose exec -T backend python -c "import urllib.request,sys; sys.exit(0 if urllib.request.urlopen('http://127.0.0.1:8000/readyz', timeout=4).status==200 else 1)" 2>/dev/null; then
    echo "ready"; exit 0
  fi
  sleep 3
done
echo "API did not become ready; recent logs:" >&2
docker compose logs --no-color --tail=100 backend >&2
exit 1
