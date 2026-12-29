# AEGISTWIN

**See Beyond the Machine. Predict. Protect. Optimize.**

AEGISTWIN is an industrial-intelligence platform that watches one thing from three angles: the **machines** (predictive maintenance, anomaly detection, remaining-useful-life), the **network / OT / cloud** around them (defensive security monitoring), and the **relationship between the two** (a correlation engine that asks whether a machine problem and a security event belong together – and says plainly when the evidence is not enough to tell).

> **Everything you see running is simulated.** There is no real plant, no real customer and no real attack traffic. The live fleet (23 assets: 12 machines and robots plus 11 PLC, network, server and cloud assets) is produced by a physics-flavoured telemetry simulator; the models are trained on public datasets and on simulated healthy/faulted runs. Every screen that shows simulated data says so. See [docs/LIMITATIONS.md](docs/LIMITATIONS.md).

## What is in the box

| Area | What it does |
|---|---|
| **Data pipeline** | Downloads, verifies and versions three public datasets – AI4I 2020, NASA C-MAPSS FD001, KDD Cup 99 – with quality reports and licence notes ([docs/DATASETS.md](docs/DATASETS.md)). |
| **Simulation** | 23 assets, 1 Hz telemetry, shifts and process coupling, fault injection (bearing wear, cooling failure, pressure leak…), simulated security events, 7 end-to-end scenarios in the *Simulation Lab*. Containment actions are simulated only – nothing is ever scanned, attacked or blocked. |
| **Machine learning** | Five trained models (below) in a versioned file registry with metrics, promotion gate, rollback, drift monitoring and retraining ([docs/ML.md](docs/ML.md)). Nothing is hard-coded or invented: every number shown comes from a held-out evaluation or a live measurement. |
| **Correlation engine** | Combines operational evidence, security evidence and a cross-domain link score into a verdict – *operational issue*, *possible security incident*, *inconclusive* – with a visible score breakdown, an evidence graph, competing hypotheses (including coincidence) and caveats. "Correlation ≠ causation" is built into the output ([docs/CORRELATION.md](docs/CORRELATION.md)). |
| **Defensive SOC view** | Rule-based detections mapped to MITRE ATT&CK, ML-based network/auth scoring, incident workflow (triage → investigating → contained → resolved), audit trail. |
| **Digital twin** | A Three.js plant model updated over WebSocket: machine health colouring, alarms, connections, security overlay. |
| **AI analyst** | Retrieval-augmented assistant with tool access to live data, citations, and fact/hypothesis separation. Uses Claude when `AEGIS_ANTHROPIC_API_KEY` is set; otherwise a deterministic rules-based analyst answers from the same tools. |
| **Platform** | FastAPI + PostgreSQL + Alembic backend; Next.js / TypeScript / Tailwind / Recharts / Three.js frontend; 4 roles (admin, industrial engineer, security analyst, viewer) with server-side sessions, CSRF protection, rate limiting, account lockout, audit log ([docs/SECURITY.md](docs/SECURITY.md)). |
| **Delivery** | Dockerfiles, `docker-compose.yml` (db, backend, web, Caddy TLS proxy, optional Prometheus + Grafana), GitHub Actions CI and deploy workflows, backup/restore/health-check scripts ([docs/DEPLOYMENT.md](docs/DEPLOYMENT.md)). |

### Models

| Model | Task | Held-out result |
|---|---|---|
| `pdm_failure_risk` | failure probability (AI4I 2020) | precision 1.00 · recall 0.78 · ROC-AUC 0.97 (68 failures in test) |
| `anomaly_detector` | multivariate anomaly (one-class SVM, trained on healthy simulated data) | per-tick F1 0.96 on an independent simulated run; runtime alarm rule 8-of-12 s ≥ 0.8 detected 36/36 injected faults at 0.09 false episodes per machine-hour |
| `rul_estimator` | remaining useful life (C-MAPSS FD001, XGBoost) | RMSE 14.5 cycles on the official test set |
| `cyber_event_classifier` | network record classes (KDD99) | accuracy 0.9996 · macro-F1 0.986 |
| `auth_anomaly_detector` | abnormal logins (isolation forest) | precision 0.86 · **recall 0.20** – weak, documented as such |

These are results on public/synthetic datasets. They say nothing about performance on a real plant. Details, splits and caveats: [docs/ML.md](docs/ML.md).

## Architecture

```mermaid
flowchart LR
  subgraph Sim[Simulation]
    T[Telemetry simulator\n23 assets · 1 Hz]
    E[Security event simulator]
    S[Scenario runner]
  end
  subgraph API[FastAPI backend]
    ENG[Engine loop\nleader-elected]
    ML[Model registry\n5 models]
    DET[Detection rules\nMITRE mapping]
    COR[Correlation engine\nverdict · evidence graph]
    AST[AI analyst\nRAG + tools]
    REST[REST + WebSocket]
  end
  DB[(PostgreSQL)]
  subgraph Web[Next.js frontend]
    UI[Dashboard · Twin · PdM\nSOC · Incidents · Lab · Analyst]
  end
  T --> ENG
  E --> DET
  S --> T
  S --> E
  ENG --> ML --> COR
  DET --> COR
  COR --> DB
  ENG --> DB
  AST --> DB
  REST --> UI
  DB --> REST
  AST --> REST
```

More detail: [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md), [docs/DATABASE.md](docs/DATABASE.md) (21 tables), [docs/API.md](docs/API.md) (71 operations).

## Screenshots

Taken from the running application (production build, guest analyst session, simulated data, one scenario running). More in [docs/screenshots/](docs/screenshots/).

| | |
|---|---|
| ![Landing page](docs/screenshots/public-landing.png) | ![Dashboard](docs/screenshots/app-dashboard.png) |
| Landing page | Dashboard with the live fleet |
| ![Digital twin](docs/screenshots/app-digital-twin.png) | ![Machine detail](docs/screenshots/app-machine-detail.png) |
| 3D digital twin (WebSocket-driven) | Machine detail: sensors, anomaly score, failure risk |
| ![Incident detail](docs/screenshots/app-incident-detail.png) | ![Intelligence](docs/screenshots/app-intelligence.png) |
| Incident: verdict, evidence graph, hypotheses | Cross-domain intelligence |
| ![Cybersecurity](docs/screenshots/app-cybersecurity.png) | ![Simulation lab](docs/screenshots/app-simulation-lab.png) |
| Security console with MITRE ATT&CK mapping | Simulation lab |

## Quick start

See [docs/INSTALL.md](docs/INSTALL.md). In short: PostgreSQL → `uv sync && alembic upgrade head` → `uvicorn aegistwin.main:app` → `npm ci && npm run dev` → open <http://localhost:3000> → **Explore Live Demo**.

One link, no manual steps: `bash scripts/demo.sh start` runs the whole product (database, API, web, proxy) at <http://localhost:7860> ([docs/INSTALL.md](docs/INSTALL.md#one-link-demo-the-whole-product-behind-one-address)).

Container stack: `cp .env.example .env`, fill in the secrets, `docker compose up -d` ([docs/DEPLOYMENT.md](docs/DEPLOYMENT.md)).

## Demo scenario (5 minutes)

1. **Dashboard** – all machines healthy, simulated-data badge visible.
2. **Simulation Lab → "Unauthorised PLC change + abnormal machine behaviour" → CNC-01 → Launch.**
3. **Cybersecurity** – a PLC-programming event and unusual traffic appear first (ATT&CK-mapped).
4. **Digital Twin / Machines → CNC-01** – anomaly score rises; the alarm fires after the 8-of-12 persistence rule is met.
5. **Incidents** – one consolidated incident: verdict *possible security incident*, risk 97/100, breakdown (operational 0.59 · security 1.00 · link 0.60), evidence graph, hypotheses including *coincidence*, safe actions (simulated), caveats.
6. **AI Analyst** – "Explain the latest incident": answer with citations, facts separated from hypotheses.
7. Run **Coincidental weak signals** instead and see the engine answer *inconclusive* (risk 28/100) rather than invent a story.

## What has and has not been verified

Verified by running it (on a single development machine, WSL2):

* Backend: 38 automated tests pass; `ruff` clean.
* Seven simulated scenarios, each run on freshly reset data, pass a 26-check end-to-end script (`scripts/smoke_e2e.py`) – see [data/reports/scenario_matrix.md](data/reports/scenario_matrix.md). The scenarios and expectations were written by the same authors: this tests the pipeline, it is not an accuracy claim.
* The alarm rule was tuned and measured offline ([data/reports/alarm_rule_tuning.md](data/reports/alarm_rule_tuning.md)).

**Not verified / not done** – these need credentials or tools that were not available in the build environment:

* **No public deployment exists.** Docker, GitHub and cloud credentials were not available, so the Dockerfiles, compose file, Caddy config and GitHub Actions workflows were written and syntax-checked but **never executed**. No public URL is claimed. [docs/DEPLOYMENT.md](docs/DEPLOYMENT.md) lists exactly what is missing and the steps to deploy.
* The Claude-backed analyst path was tested only against a scripted fake client (no API key available); the rules-based analyst was tested live.
* SMTP password-reset e-mail was not tested; without SMTP the reset link is logged in development only.

## Repository layout

```
backend/    FastAPI app (src/aegistwin), Alembic migrations, pytest suite
frontend/   Next.js app (public site + /app console), vitest, Playwright
models/     trained model artefacts + metrics + model cards (versioned registry)
data/       dataset quality reports (raw/processed data is downloaded, not committed)
infra/      Dockerfiles, Caddy, Prometheus, Grafana, ops scripts
scripts/    dev helpers, scenario matrix, tuning/calibration, doc generators
docs/       architecture, ML, correlation, security, deployment, testing, limitations, API, DB
```

## Documentation

[Installation](docs/INSTALL.md) · [Architecture](docs/ARCHITECTURE.md) · [ML](docs/ML.md) · [Datasets](docs/DATASETS.md) · [Correlation engine](docs/CORRELATION.md) · [Security](docs/SECURITY.md) · [Deployment](docs/DEPLOYMENT.md) · [Testing](docs/TESTING.md) · [Limitations](docs/LIMITATIONS.md) · [Future work](docs/FUTURE.md) · [API](docs/API.md) · [Database](docs/DATABASE.md) · [Development checklist](DEVELOPMENT_CHECKLIST.md)

## Responsible use

AEGISTWIN is a defensive and educational demonstrator. It contains no exploit code, performs no scanning of real systems, and its "containment" actions are simulations. Do not connect it to production control systems.

## Licence

MIT – see [LICENSE](LICENSE). Datasets keep their own licences ([docs/DATASETS.md](docs/DATASETS.md)).
