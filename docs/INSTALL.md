# Local installation (development)

Two ways: the container stack (closest to production, see [DEPLOYMENT.md](DEPLOYMENT.md)) or running the pieces directly. The direct route below is what was used to develop and test the project.

## Prerequisites

* Python ≥ 3.12 and [uv](https://docs.astral.sh/uv/)
* Node.js ≥ 22 and npm
* PostgreSQL 17 (any 16+ should work) reachable from your machine
* ~1.5 GB disk for the Python environment, ~150 MB for the datasets and `node_modules`

## 1. Database

Create an empty database and user (names are up to you):

```sql
CREATE USER aegis;                       -- add a password in any shared environment
CREATE DATABASE aegistwin OWNER aegis;
```

Then tell the API where it is (default shown; override with an environment variable or `backend/.env`):

```bash
export AEGIS_DATABASE_URL="postgresql+psycopg://aegis@127.0.0.1:5432/aegistwin"
```

*(The development machine used a user-space PostgreSQL started by `scripts/db.sh start` on port 54329; the default `AEGIS_DATABASE_URL` in `core/config.py` matches that setup.)*

## 2. Backend

```bash
cd backend
uv sync                                   # creates .venv from uv.lock
uv run alembic upgrade head               # creates the 21 tables
```

### Data and models

The repository ships the trained model artefacts (`models/`, 4 MB) and the dataset quality reports. The processed datasets are needed at runtime (KDD99 replay pool, C-MAPSS engine explorer) but are not committed:

```bash
cd /tmp && /path/to/aegistwin/backend/.venv/bin/python -I -m aegistwin.ml.ingest --dataset all
```
This downloads the AI4I 2020, NASA C-MAPSS FD001 and KDD Cup 99 files, verifies and versions them (`data/raw/`, `data/processed/`, `data/reports/`). To retrain the models instead of using the shipped artefacts see [ML.md](ML.md).

### Run

```bash
export AEGIS_BOOTSTRAP_ADMIN_EMAIL=admin@aegistwin.local
export AEGIS_BOOTSTRAP_ADMIN_PASSWORD='choose-a-long-password'     # dev only; ≥ 12 characters is required in production
cd backend && uv run uvicorn aegistwin.main:app --port 8000
```

`/readyz` returns 200 when the database, the five models and the engine are up. Interactive API docs: <http://localhost:8000/api/docs>. The simulation starts immediately; give it a minute before expecting history in charts.

## 3. Frontend

```bash
cd frontend
npm ci
npm run dev                               # http://localhost:3000, proxies /api to http://localhost:8000
```

Environment: `BACKEND_URL` (default `http://localhost:8000`, used by the `/api` proxy) and `NEXT_PUBLIC_WS_URL` (default `ws://<host>:8000/ws` when the page is served from port 3000; in production the reverse proxy serves `/ws` on the same origin).

Open <http://localhost:3000> and choose **Explore Live Demo** (guest analyst, no sign-up), or sign in with the administrator you created.

## 4. Try the end-to-end demo

1. Dashboard: all machines healthy, "SIMULATED DATA" badge visible.
2. **Simulation Lab → Unauthorised PLC change + abnormal machine behaviour → CNC-01 → Launch.**
3. Watch the Dashboard / Digital Twin: security evidence appears first, then CNC-01 deviates (alarm after ~20–40 s).
4. **Incidents →** the new incident: verdict *possible security incident*, score breakdown, evidence graph, hypotheses (including "coincidence"), safe actions, caveats.
5. **AI Analyst →** "Explain the latest incident" (rules-based mode unless an API key is configured).

## One-link demo (the whole product behind one address)

`scripts/demo.sh` runs PostgreSQL, the API, the web app and a reverse proxy together in production mode (the same stack as the container image, natively) and serves everything at **<http://localhost:7860>**. Open it as `localhost` (the session cookie is `Secure`, which browsers only accept on `localhost` or https).

```bash
bash scripts/demo.sh start    # first run builds the web app (~1 min), then prints the link
bash scripts/demo.sh status   # what is running + the link(s)
bash scripts/demo.sh stop     # stops only the processes the script started
bash scripts/demo.sh reset    # stop and delete the demo database (accounts, incidents)
bash scripts/demo.sh public   # also open a temporary public https link through a localhost.run tunnel
```

Needs the venv from step 2, node and PostgreSQL on `PATH` (`scripts/env.sh`), plus `caddy` and `rsync`. There is no administrator in this mode: use **Explore Live Demo** (shared guest analyst) or register a viewer. The data lives in `.run/demo-pg`, so accounts survive a restart until you `reset`.

`public` is only a demo aid: the anonymous localhost.run link is **temporary** (it rotated every few minutes when tested, new names can take a minute to become reachable, and the free tier is throttled) and it works only while this machine is on. The app does not need restarting when the link changes (the WebSocket accepts the page's own origin). For a link that never changes you need an account-based tunnel with a reserved name, or a real host ([DEPLOYMENT.md](DEPLOYMENT.md)).

## Helper scripts (`scripts/`)

| Script | Purpose |
|---|---|
| `env.sh` | puts user-level toolchains on `PATH` (development machine only) |
| `db.sh start\|stop\|status\|reset` | user-space PostgreSQL for development |
| `demo.sh start\|public\|status\|stop\|reset` | one-link production-mode demo on <http://localhost:7860> (see above) |
| `api.sh start\|stop\|status\|restart\|logs` | background dev API; `AEGIS_API_PORT=8001` runs a second instance |
| `reset_runtime_data.py` | truncates telemetry/events/incidents (refuses in production) |
| `smoke_e2e.py`, `scenario_matrix.sh` | end-to-end verification – see [TESTING.md](TESTING.md) |
| `tune_alarm_rule.py`, `calibrate_anomaly_severity.py`, `measure_false_alarms.py` | measurements behind the detection settings |
| `gen_api_docs.py`, `gen_db_docs.py` | regenerate `docs/API.md` and `docs/DATABASE.md` |
