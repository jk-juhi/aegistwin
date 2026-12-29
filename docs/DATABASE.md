# Database schema

Generated from the SQLAlchemy models by `scripts/gen_db_docs.py` – do not edit by hand. PostgreSQL 17, managed with Alembic (`backend/alembic/versions/`; apply with `alembic upgrade head`; the container entrypoint does this on start). 21 tables.

## `asset_links`

Topology edges between assets (controls, network, material_flow…).

| Column | Type | Null | Key / default |
|---|---|---|---|
| `id` | INTEGER | no | PK |
| `source_id` | VARCHAR(40) | no | FK → `assets.id`, indexed |
| `target_id` | VARCHAR(40) | no | FK → `assets.id`, indexed |
| `relation` | VARCHAR(40) | no |  |

## `assets`

The simulated plant: machines, PLCs, network devices, servers, cloud services (position, zone, criticality).

| Column | Type | Null | Key / default |
|---|---|---|---|
| `id` | VARCHAR(40) | no | PK |
| `name` | VARCHAR(120) | no |  |
| `kind` | VARCHAR(20) | no | indexed |
| `zone` | VARCHAR(40) | no |  |
| `pos_x` | FLOAT | no |  |
| `pos_z` | FLOAT | no |  |
| `profile` | VARCHAR(30) | yes |  |
| `quality` | VARCHAR(1) | yes |  |
| `criticality` | INTEGER | no |  |
| `rated` | JSON | no |  |
| `tags` | JSON | no |  |
| `simulated` | BOOLEAN | no |  |

## `audit_logs`

Security-relevant actions (logins, permission denials, role changes, model promotions, containment actions…).

| Column | Type | Null | Key / default |
|---|---|---|---|
| `id` | BIGINT | no | PK |
| `ts` | DATETIME | no | indexed |
| `user_id` | VARCHAR(36) | yes | indexed |
| `email` | VARCHAR(254) | yes |  |
| `action` | VARCHAR(60) | no | indexed |
| `resource_type` | VARCHAR(40) | yes |  |
| `resource_id` | VARCHAR(80) | yes |  |
| `result` | VARCHAR(10) | no |  |
| `ip` | VARCHAR(64) | yes |  |
| `detail` | JSON | no |  |

## `cloud_metrics`

Simulated cloud service metrics (CPU, memory, egress, ingest, API error rate).

| Column | Type | Null | Key / default |
|---|---|---|---|
| `id` | BIGINT | no | PK |
| `ts` | DATETIME | no |  |
| `asset_id` | VARCHAR(40) | no | FK → `assets.id` |
| `cpu_pct` | FLOAT | no |  |
| `mem_pct` | FLOAT | no |  |
| `egress_mbps` | FLOAT | no |  |
| `ingest_msgs_s` | FLOAT | no |  |
| `api_error_rate` | FLOAT | no |  |
| `simulated` | BOOLEAN | no |  |

Indexes: `ix_cloud_asset_ts` (asset_id, ts)

## `contact_messages`

Messages from the public contact form.

| Column | Type | Null | Key / default |
|---|---|---|---|
| `id` | INTEGER | no | PK |
| `ts` | DATETIME | no |  |
| `name` | VARCHAR(120) | no |  |
| `email` | VARCHAR(254) | no |  |
| `company` | VARCHAR(120) | yes |  |
| `message` | TEXT | no |  |

## `correlation_results`

Every correlation run per cluster: scores, verdict, graph and explanation.

| Column | Type | Null | Key / default |
|---|---|---|---|
| `id` | VARCHAR(36) | no | PK |
| `created_at` | DATETIME | no | indexed |
| `window_start` | DATETIME | no |  |
| `window_end` | DATETIME | no |  |
| `primary_asset_id` | VARCHAR(40) | yes | indexed |
| `verdict` | VARCHAR(40) | no |  |
| `operational_score` | FLOAT | no |  |
| `security_score` | FLOAT | no |  |
| `combined_risk` | FLOAT | no |  |
| `graph` | JSON | no |  |
| `explanation` | JSON | no |  |
| `incident_id` | VARCHAR(20) | yes | FK → `incidents.id`, indexed |

## `feedback`

In-app feedback.

| Column | Type | Null | Key / default |
|---|---|---|---|
| `id` | INTEGER | no | PK |
| `ts` | DATETIME | no |  |
| `user_id` | VARCHAR(36) | yes |  |
| `rating` | INTEGER | no |  |
| `message` | TEXT | no |  |
| `page` | VARCHAR(200) | yes |  |

## `incident_actions`

Status changes, comments and (simulated) containment actions per incident.

| Column | Type | Null | Key / default |
|---|---|---|---|
| `id` | INTEGER | no | PK |
| `incident_id` | VARCHAR(20) | no | FK → `incidents.id`, indexed |
| `ts` | DATETIME | no |  |
| `user_id` | VARCHAR(36) | yes |  |
| `user_name` | VARCHAR(120) | yes |  |
| `action` | VARCHAR(40) | no |  |
| `detail` | TEXT | no |  |
| `simulated` | BOOLEAN | no |  |

## `incidents`

Incidents with verdict, risk, status and the full explainable report (JSON).

| Column | Type | Null | Key / default |
|---|---|---|---|
| `id` | VARCHAR(20) | no | PK |
| `title` | VARCHAR(200) | no |  |
| `status` | VARCHAR(20) | no | indexed |
| `severity` | VARCHAR(10) | no |  |
| `verdict` | VARCHAR(40) | no |  |
| `risk_score` | FLOAT | no |  |
| `primary_asset_id` | VARCHAR(40) | yes | indexed |
| `summary` | TEXT | no |  |
| `report` | JSON | no |  |
| `scenario_id` | VARCHAR(60) | yes | indexed |
| `assigned_to` | VARCHAR(36) | yes |  |
| `created_at` | DATETIME | no | indexed |
| `updated_at` | DATETIME | no |  |
| `simulated` | BOOLEAN | no |  |

## `maintenance_records`

Maintenance work orders.

| Column | Type | Null | Key / default |
|---|---|---|---|
| `id` | INTEGER | no | PK |
| `asset_id` | VARCHAR(40) | no | FK → `assets.id`, indexed |
| `kind` | VARCHAR(20) | no |  |
| `status` | VARCHAR(20) | no |  |
| `scheduled_for` | DATETIME | yes |  |
| `completed_at` | DATETIME | yes |  |
| `notes` | TEXT | no |  |
| `source` | VARCHAR(30) | no |  |
| `created_by` | VARCHAR(36) | yes |  |
| `created_at` | DATETIME | no |  |

## `model_predictions`

Anomaly scores/labels and failure-risk predictions with explanations and model version.

| Column | Type | Null | Key / default |
|---|---|---|---|
| `id` | BIGINT | no | PK |
| `ts` | DATETIME | no |  |
| `asset_id` | VARCHAR(40) | no | indexed |
| `model_name` | VARCHAR(60) | no |  |
| `model_version` | VARCHAR(60) | no |  |
| `task` | VARCHAR(30) | no |  |
| `score` | FLOAT | no |  |
| `label` | VARCHAR(60) | no |  |
| `details` | JSON | no |  |
| `latency_ms` | FLOAT | no |  |

Indexes: `ix_pred_ts` (ts); `ix_pred_asset_task_ts` (asset_id, task, ts)

## `model_versions`

Registry mirror: which version of each model is active, with metrics.

| Column | Type | Null | Key / default |
|---|---|---|---|
| `id` | INTEGER | no | PK |
| `name` | VARCHAR(60) | no | indexed |
| `version` | VARCHAR(60) | no |  |
| `kind` | VARCHAR(20) | no |  |
| `family` | VARCHAR(40) | yes |  |
| `task` | VARCHAR(40) | yes |  |
| `is_active` | BOOLEAN | no |  |
| `artifact_sha256` | VARCHAR(64) | no |  |
| `headline` | JSON | no |  |
| `manifest` | JSON | no |  |
| `created_at` | DATETIME | no |  |

## `notifications`

In-app notifications (per user or broadcast).

| Column | Type | Null | Key / default |
|---|---|---|---|
| `id` | BIGINT | no | PK |
| `ts` | DATETIME | no | indexed |
| `user_id` | VARCHAR(36) | yes | indexed |
| `level` | VARCHAR(10) | no |  |
| `title` | VARCHAR(200) | no |  |
| `body` | TEXT | no |  |
| `link` | VARCHAR(200) | yes |  |
| `read_by` | JSON | no |  |

## `password_reset_tokens`

Single-use, expiring reset tokens (hash only).

| Column | Type | Null | Key / default |
|---|---|---|---|
| `id` | VARCHAR(36) | no | PK |
| `user_id` | VARCHAR(36) | no | FK → `users.id`, indexed |
| `token_hash` | VARCHAR(64) | no | unique, indexed |
| `expires_at` | DATETIME | no |  |
| `used_at` | DATETIME | yes |  |

## `retraining_jobs`

Background retraining jobs, candidate version, promotion-gate result.

| Column | Type | Null | Key / default |
|---|---|---|---|
| `id` | INTEGER | no | PK |
| `model_name` | VARCHAR(60) | no |  |
| `requested_by` | VARCHAR(36) | yes |  |
| `status` | VARCHAR(30) | no |  |
| `started_at` | DATETIME | no |  |
| `finished_at` | DATETIME | yes |  |
| `candidate_version` | VARCHAR(60) | yes |  |
| `gate` | JSON | no |  |
| `log` | TEXT | no |  |

## `security_events`

Detected events (rules + ML), severity, confidence, MITRE ids, origin (simulated / dataset replay).

| Column | Type | Null | Key / default |
|---|---|---|---|
| `id` | VARCHAR(36) | no | PK |
| `ts` | DATETIME | no | indexed |
| `asset_id` | VARCHAR(40) | no | indexed |
| `source` | VARCHAR(20) | no |  |
| `event_type` | VARCHAR(60) | no |  |
| `severity` | VARCHAR(10) | no | indexed |
| `title` | VARCHAR(200) | no |  |
| `confidence` | FLOAT | no |  |
| `classification` | VARCHAR(60) | yes |  |
| `detector` | VARCHAR(80) | no |  |
| `mitre` | JSON | no |  |
| `attrs` | JSON | no |  |
| `origin` | VARCHAR(40) | no |  |
| `scenario_id` | VARCHAR(60) | yes | indexed |
| `incident_id` | VARCHAR(20) | yes | FK → `incidents.id`, indexed |
| `acknowledged` | BOOLEAN | no |  |

## `sensor_readings`

Simulated telemetry, 1 Hz per running machine; pruned after the retention window.

| Column | Type | Null | Key / default |
|---|---|---|---|
| `id` | BIGINT | no | PK |
| `ts` | DATETIME | no |  |
| `asset_id` | VARCHAR(40) | no | FK → `assets.id` |
| `status` | VARCHAR(20) | no |  |
| `maintenance_status` | VARCHAR(20) | no |  |
| `temperature_c` | FLOAT | no |  |
| `ambient_temp_c` | FLOAT | no |  |
| `humidity_pct` | FLOAT | no |  |
| `vibration_mms` | FLOAT | no |  |
| `pressure_bar` | FLOAT | no |  |
| `rpm` | FLOAT | no |  |
| `energy_kw` | FLOAT | no |  |
| `torque_nm` | FLOAT | no |  |
| `tool_wear_min` | FLOAT | no |  |
| `simulated` | BOOLEAN | no |  |

Indexes: `ix_sensor_asset_ts` (asset_id, ts); `ix_sensor_ts` (ts)

## `sessions`

Server-side sessions; only the SHA-256 hash of the token is stored; revocable.

| Column | Type | Null | Key / default |
|---|---|---|---|
| `id` | VARCHAR(36) | no | PK |
| `user_id` | VARCHAR(36) | no | FK → `users.id`, indexed |
| `token_hash` | VARCHAR(64) | no | unique, indexed |
| `created_at` | DATETIME | no |  |
| `expires_at` | DATETIME | no |  |
| `revoked_at` | DATETIME | yes |  |
| `user_agent` | VARCHAR(300) | yes |  |
| `ip` | VARCHAR(64) | yes |  |

## `simulation_runs`

Scenarios launched from the Simulation Lab and their outcome.

| Column | Type | Null | Key / default |
|---|---|---|---|
| `id` | VARCHAR(60) | no | PK |
| `scenario_key` | VARCHAR(60) | no |  |
| `asset_id` | VARCHAR(40) | yes |  |
| `started_by` | VARCHAR(36) | yes |  |
| `started_at` | DATETIME | no |  |
| `ended_at` | DATETIME | yes |  |
| `status` | VARCHAR(20) | no |  |
| `params` | JSON | no |  |
| `result` | JSON | no |  |

## `usage_events`

Pseudonymous page-view/usage events for product analytics (random anonymous id; no name or e-mail).

| Column | Type | Null | Key / default |
|---|---|---|---|
| `id` | BIGINT | no | PK |
| `ts` | DATETIME | no | indexed |
| `anon_id` | VARCHAR(36) | no | indexed |
| `event` | VARCHAR(60) | no |  |
| `path` | VARCHAR(200) | yes |  |

## `users`

Accounts (bcrypt password hash, role, active flag, guest-demo flag).

| Column | Type | Null | Key / default |
|---|---|---|---|
| `id` | VARCHAR(36) | no | PK |
| `email` | VARCHAR(254) | no | unique, indexed |
| `name` | VARCHAR(120) | no |  |
| `password_hash` | VARCHAR(100) | no |  |
| `role` | VARCHAR(20) | no |  |
| `is_active` | BOOLEAN | no |  |
| `is_demo` | BOOLEAN | no |  |
| `failed_logins` | INTEGER | no |  |
| `locked_until` | DATETIME | yes |  |
| `created_at` | DATETIME | no | server default |
| `last_login_at` | DATETIME | yes |  |
