# Architecture

AEGISTWIN is a three-tier web application plus a simulation/ML engine that runs inside the API process.

```
                         ┌────────────────────────────────────────────────────────────┐
 Browser ── HTTPS ──►    │ Caddy reverse proxy (automatic TLS, security headers)      │
 (Next.js UI,            └──────────┬──────────────────────────────┬──────────────────┘
  Three.js twin,                    │ /api  /ws  /healthz /readyz   │ everything else
  WebSocket)                        ▼                              ▼
                         ┌──────────────────────┐        ┌─────────────────────┐
                         │ FastAPI API (1 proc) │        │ Next.js web (SSR/CSR)│
                         │  ┌────────────────┐  │        └─────────────────────┘
                         │  │ Engine (1 Hz)  │  │
                         │  │ sim → detect → │  │──────► Prometheus /metrics (bearer token)
                         │  │ score → alarm →│  │
                         │  │ correlate      │  │
                         │  └────────────────┘  │
                         └──────────┬───────────┘
                                    ▼
                         PostgreSQL 17 (21 tables, Alembic migrations)
                         model registry on a volume (models/<name>/<version>/…)
```

## Components

| Component | Where | Responsibility |
|---|---|---|
| Web UI | `frontend/` | Next.js 16 (App Router), TypeScript, Tailwind v4, Recharts, react-three-fiber. Public site + authenticated app. All browser calls are same-origin `/api/*`; live data arrives on one WebSocket. |
| API | `backend/src/aegistwin/api/` | FastAPI routers (auth, data, security, incidents, simulation, models, intelligence, analytics, misc, assistant, ws). Opaque server-side sessions, role-based permissions, CSRF header, rate limiting, audit log. |
| Engine | `services/engine.py` | One tick per second: advance the plant simulator, replay public-dataset traffic and simulated auth/OT/cloud events, run detection and ML scoring, update alarms, persist, broadcast on the WebSocket, and (debounced) run the correlation engine. Leader election with a PostgreSQL advisory lock so only one process ticks. |
| Simulator | `sim/` | 23 simulated assets (12 machines, PLCs, network and IT assets, cloud services) with first-order thermal dynamics, wear, idle/changeover cycles and injectable faults; benign auth traffic; attack scenario scripts. Everything it emits is labelled `simulated`. |
| Detection | `detection/` | Rule engine (R-AUTH-001…004, R-CFG-001/002, R-OT-001, R-NET-001, R-CLD-001, mapped to MITRE ATT&CK for Enterprise/ICS technique ids), an authentication anomaly model, and a KDD99-trained network classifier applied to replayed connection records. |
| ML | `ml/` | Training scripts, artifact classes and a file-based model registry (versions, ACTIVE pointer, history, metrics, evaluation report). Five models, see [ML.md](ML.md). |
| Correlation | `correlation/engine.py`, `services/evidence.py`, `services/incidents.py` | Turns anomaly episodes, failure-risk predictions and security events into evidence nodes, links them with an explainable weight, scores clusters and issues a verdict with hypotheses and safe actions. See [CORRELATION.md](CORRELATION.md). |
| Assistant | `assistant/` | Read-only analyst: 12 permission-filtered tools, a TF-IDF retrieval index over the product docs/model cards/incidents, an optional Claude tool loop and a rules-based fallback that is always available. |
| Persistence | `db/`, `alembic/` | SQLAlchemy 2 (async, psycopg 3). See [DATABASE.md](DATABASE.md). |

## Data flow for one second of operation

1. Simulator produces a reading per machine (and cloud metrics); event simulators may emit auth/network/config/OT events.
2. **Start-up inhibit:** for 20 s after a machine returns to `running`, readings are flagged `warming_up` and not scored (the thermal state is still converging).
3. Anomaly model (one-class SVM on rated-value-normalised features) scores each running machine; the failure-risk model (gradient boosting on AI4I-style features) runs every 5 s.
4. **Alarm rule:** an alarm starts when at least 8 of the last 12 one-second decisions score ≥ 0.8 (chosen by measurement – [alarm_rule_tuning](../data/reports/alarm_rule_tuning.md)) and ends when none of the last 12 do.
5. Security events pass through rules + ML; each carries severity, confidence, MITRE ids and an `origin` (`simulated` or `dataset_replay:kddcup99`).
6. Predictions, events and readings are persisted; the WebSocket hub pushes a frame to every client, filtered by the client's permissions.
7. When an alarm starts (and periodically while one is active) the correlation engine rebuilds evidence for the last 5 minutes and upserts incidents.

## Realtime

`POST /api/auth/ws-token` returns a single-use 120 s token; the browser opens `/ws?token=…`. The hub keeps a bounded queue per client and drops clients that cannot keep up (counted in analytics). Frames are filtered by permission (a viewer never receives `security_event` frames).

## Security design (summary – see [SECURITY.md](SECURITY.md))

Opaque session tokens (SHA-256 hashed at rest) in `httpOnly`, `SameSite=Lax`, `Secure` (production) cookies; CSRF header on mutations; bcrypt password hashing; per-route permission checks enforced on the server; audit log for sensitive actions; strict security headers; production start-up refuses insecure settings.

## Scaling notes (honest)

The API is deliberately a single process: the simulation engine is a singleton, and the rate limiter and the assistant's token budget are in-process. Additional API replicas would start as followers (advisory lock) and serve reads, but rate limits would then be per replica. A multi-replica deployment would move the limiter/budget to Redis and run the engine as a separate worker. The database is the only stateful component besides the model registry volume.
