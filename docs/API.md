# API reference

Generated from the running application by `scripts/gen_api_docs.py` – do not edit by hand. Interactive OpenAPI (Swagger UI) is served at `/api/docs` and the schema at `/api/openapi.json`.

## Conventions

* **Authentication:** an opaque session token in an `httpOnly` cookie (`aegis_session`), issued by `POST /api/auth/login`, `/register` or `/demo`. The server stores only a SHA-256 hash of the token.
* **CSRF:** every state-changing request (`POST`/`PATCH`/`DELETE`) must carry the header `x-requested-with: aegistwin`; browsers cannot add it cross-site. Cookies are `SameSite=Lax`.
* **WebSocket:** call `POST /api/auth/ws-token` for a single-use, short-lived token, then connect to `/ws?token=…`. Frames: `hello`, `telemetry` (1 Hz), `alarm`, `security_event`, `incident`, `scenario`.
* **Errors:** JSON `{"detail": …}` with 401 (not signed in), 403 (missing permission, or missing CSRF header), 404, 409 (conflict, e.g. promotion gate failed), 422 (validation), 429 (rate limited).
* **Rate limits** (per process, sliding window): login/registration/password reset, assistant chat (20 per 5 min per user and IP), contact/feedback.
* **All data is simulated or replayed from public datasets.** Machine-affecting actions are simulated; the API never scans or contacts external systems.

## Roles and permissions

| Role | Permissions |
|---|---|
| `viewer` | `read:incident_summary`, `read:ops` |
| `engineer` | `read:incident_summary`, `read:incidents`, `read:models`, `read:ops`, `simulate:operational`, `write:maintenance` |
| `analyst` | `read:incident_summary`, `read:incidents`, `read:models`, `read:ops`, `read:security`, `simulate:operational`, `simulate:security`, `write:incidents` |
| `admin` | `admin:models`, `admin:users`, `read:analytics_admin`, `read:audit`, `read:incident_summary`, `read:incidents`, `read:models`, `read:ops`, `read:security`, `simulate:operational`, `simulate:security`, `write:incidents`, `write:maintenance` |

## admin

| Method | Path | Permission | Purpose |
|---|---|---|---|
| GET | `/api/users` | `admin:users` | list users |
| PATCH | `/api/users/{user_id}` | `admin:users` | patch user |

## analytics

| Method | Path | Permission | Purpose |
|---|---|---|---|
| GET | `/api/analytics/overview` | `read:ops` | overview |

## assistant

| Method | Path | Permission | Purpose |
|---|---|---|---|
| POST | `/api/assistant/chat` | `read:ops` | chat |
| GET | `/api/assistant/status` | `read:ops` | status |

## auth

| Method | Path | Permission | Purpose |
|---|---|---|---|
| POST | `/api/auth/change-password` | – | change password |
| POST | `/api/auth/demo` | – | One-click guest session for the public demo (analyst-level, simulated data only; cannot administer anything). |
| POST | `/api/auth/forgot-password` | – | forgot password |
| POST | `/api/auth/login` | – | login |
| POST | `/api/auth/logout` | – | logout |
| GET | `/api/auth/me` | – | me |
| PATCH | `/api/auth/me` | – | update me |
| POST | `/api/auth/register` | – | register |
| POST | `/api/auth/reset-password` | – | reset password |

## data

| Method | Path | Permission | Purpose |
|---|---|---|---|
| POST | `/api/anomaly/score` | `read:ops` | anomaly score |
| GET | `/api/assets` | `read:ops` | list assets |
| GET | `/api/assets/{asset_id}` | `read:ops` | asset detail |
| GET | `/api/assets/{asset_id}/predictions` | `read:ops` | predictions |
| GET | `/api/assets/{asset_id}/telemetry` | `read:ops` | telemetry |
| GET | `/api/cloud/metrics` | `read:ops` | cloud metrics |
| GET | `/api/predictive-maintenance` | `read:ops` | pdm overview |
| POST | `/api/predictive-maintenance/predict` | `read:ops` | Inference API: failure risk for an arbitrary operating point (what-if analysis). |
| GET | `/api/rul/engines` | `read:ops` | rul engines |
| GET | `/api/rul/{unit}` | `read:ops` | rul |
| GET | `/api/topology` | `read:ops` | topology |

## incidents

| Method | Path | Permission | Purpose |
|---|---|---|---|
| GET | `/api/incidents` | `read:incident_summary` | list incidents |
| GET | `/api/incidents/{incident_id}` | `read:incidents` | get incident |
| POST | `/api/incidents/{incident_id}/comment` | `write:incidents` | comment |
| POST | `/api/incidents/{incident_id}/containment` | `write:incidents` | SIMULATED containment only. Nothing outside this application is touched; the action is recorded and (if the incident came from a simulation) stops the scenario. |
| GET | `/api/incidents/{incident_id}/report.md` | `read:incidents` | report md |
| POST | `/api/incidents/{incident_id}/status` | `write:incidents` | set status |

## intelligence

| Method | Path | Permission | Purpose |
|---|---|---|---|
| GET | `/api/intelligence/history` | `read:incidents` | history |
| GET | `/api/intelligence/live` | `read:incidents` | On-demand correlation over the last `window_s` seconds (not persisted): evidence graph, scores and verdict per cluster. |
| GET | `/api/intelligence/methodology` | `read:ops` | methodology |
| POST | `/api/intelligence/run` | `read:incidents` | run now |

## misc

| Method | Path | Permission | Purpose |
|---|---|---|---|
| GET | `/api/admin/inbox` | `admin:users` | inbox |
| GET | `/api/audit` | `read:audit` | audit log |
| POST | `/api/auth/ws-token` | – | ws token |
| POST | `/api/contact` | – | contact |
| POST | `/api/feedback` | – | feedback |
| GET | `/api/maintenance` | `read:ops` | list maintenance |
| POST | `/api/maintenance` | `write:maintenance` | create maintenance |
| PATCH | `/api/maintenance/{mid}` | `write:maintenance` | patch maintenance |
| GET | `/api/notifications` | – | notifications |
| POST | `/api/notifications/read-all` | – | read all |
| POST | `/api/notifications/{nid}/read` | – | read one |
| GET | `/api/public/data-quality/{name}` | – | data quality |
| GET | `/api/public/status` | – | public status |
| GET | `/api/public/transparency` | – | transparency |
| POST | `/api/usage` | – | Privacy-preserving analytics: random per-browser id (no cookie, no IP, no user agent stored). |

## models

| Method | Path | Permission | Purpose |
|---|---|---|---|
| GET | `/api/models` | `read:models` | list models |
| GET | `/api/models/jobs` | `admin:models` | jobs |
| GET | `/api/models/monitoring` | `read:models` | Inference latency, volumes, data drift (PSI vs training reference) and live performance vs simulator ground truth. |
| GET | `/api/models/{name}/evaluation` | `read:models` | evaluation |
| POST | `/api/models/{name}/promote` | `admin:models` | promote |
| POST | `/api/models/{name}/retrain` | `admin:models` | Starts a training run on the latest ingested datasets. The result is a *candidate*: it is validated against a promotion gate and |
| POST | `/api/models/{name}/rollback` | `admin:models` | rollback |

## ops

| Method | Path | Permission | Purpose |
|---|---|---|---|
| GET | `/healthz` | – | healthz |
| GET | `/metrics` | – | metrics |
| GET | `/readyz` | – | readyz |

## security

| Method | Path | Permission | Purpose |
|---|---|---|---|
| GET | `/api/security/events` | `read:security` | events |
| GET | `/api/security/events/{event_id}` | `read:security` | event detail |
| POST | `/api/security/events/{event_id}/acknowledge` | `write:incidents` | ack |
| GET | `/api/security/mitre` | `read:security` | mitre |
| GET | `/api/security/rules` | `read:security` | rules |
| GET | `/api/security/summary` | `read:security` | summary |

## simulation

| Method | Path | Permission | Purpose |
|---|---|---|---|
| POST | `/api/simulation/run` | – | run |
| GET | `/api/simulation/runs` | `read:ops` | runs |
| GET | `/api/simulation/runs/{run_id}` | `read:ops` | run detail |
| POST | `/api/simulation/runs/{run_id}/stop` | – | stop |
| GET | `/api/simulation/scenarios` | – | scenarios |
