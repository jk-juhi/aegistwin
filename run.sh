#!/usr/bin/env bash
# One command: create venv, install Python + web deps if missing, then start the demo at http://localhost:7860
set -euo pipefail
cd "$(dirname "$0")"
[ -x .venv/bin/uvicorn ] || { python3 -m venv .venv && .venv/bin/pip install -r requirements.txt; }
[ -d frontend/node_modules ] || (cd frontend && npm ci)
bash scripts/demo.sh start
