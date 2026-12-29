# AEGISTWIN – Development Checklist

Legend: `[x]` done **and verified by running it** · `[~]` done, but only partly verified (note says what is missing) · `[ ]` not done · `[!]` blocked (reason given)

Last updated: 2026-12-29. Environment: one WSL2 machine, no Docker, no GitHub access, no cloud credentials, no LLM API key.

## Environment findings

| Item | Finding |
|---|---|
| OS | WSL2 Linux, 16 cores, 15 GB RAM, no root / sudo |
| Toolchains | Python 3.14 via `uv`; Node 26 and PostgreSQL 17.12 installed in user space (checksums verified) |
| Docker | **not installed, no root to install** → container files written but never built |
| `gh` CLI / GitHub auth | **absent** → no repository, no Actions runs |
| Cloud credentials | **none present** |
| LLM API key | **none** → LLM mode of the analyst untested live |

## Phases

- [x] **P1 Research, requirements, architecture** – dataset licences read from source pages; `docs/ARCHITECTURE.md`, `docs/DATASETS.md`
- [x] **P2 Repo + dev infra** – backend/frontend layout, `uv`, Alembic migrations (21 tables), helper scripts, `.env.example`. *Git repository exists locally with no commits (none were requested).*
- [x] **P3 Data engineering** – ingest + validation + quality reports for AI4I 2020, C-MAPSS FD001, KDD99; deterministic splits; 23-asset telemetry/security simulator with fault and attack injection
- [x] **P4 ML** – 5 models trained with held-out evaluation, versioned registry, promotion gate, rollback, drift monitoring, retraining job (`docs/ML.md`). *No LSTM: not justified for FD001; a gradient-boosted model was used and documented.*
- [x] **P5 Backend + DB + inference** – FastAPI, PostgreSQL, 71 API operations, WebSocket live frames, engine with leader election
- [x] **P6 Frontend + public site** – 11 public routes + 16 app routes built; production build passes (30 routes)
- [x] **P7 Digital twin** – Three.js scene with WebSocket updates and a 2D fallback (verified with software WebGL only, not on a real GPU)
- [x] **P8 Cyber console + simulation lab** – rule + ML detections, MITRE ATT&CK mapping, 7 scenarios, containment simulated only
- [x] **P9 Correlation engine** – verdicts R1–R5, evidence graph, hypotheses incl. coincidence, calibration regressions
- [~] **P10 AI analyst** – rules-based mode verified live; **LLM mode tested only against a scripted fake client** (no API key)
- [x] **P11 Auth, RBAC, audit, hardening** – 4 roles, server-side sessions, CSRF header, lockout, rate limits, audit log, production start-up checks. *No external security audit.*
- [x] **P12 Automated tests** – pytest 80 passed (incl. 32 DB-backed API tests and the WebSocket origin guard), vitest 15 passed, Playwright suite (see below), 26-check end-to-end smoke script
- [~] **P13 Deployment config + CI/CD** – Dockerfiles, compose, Caddy TLS proxy, Prometheus/Grafana, backup/restore/health scripts, GitHub Actions CI + deploy workflows **written; none of them executed** (no Docker, no GitHub)
- [!] **P14 Cloud deployment + public URL verification** – blocked: needs a hosting account/VM, a domain or IP, GitHub repo + secrets. **No permanent public URL exists and none is claimed.** (A temporary localhost.run tunnel to a development machine was used for a live demo; it rotates and is not a deployment.) `scripts/demo.sh` runs the one-link stack locally. Steps: `docs/DEPLOYMENT.md`
- [x] **P15 Docs** – README, INSTALL, ARCHITECTURE, ML, DATASETS, CORRELATION, SECURITY, DEPLOYMENT, TESTING, LIMITATIONS, FUTURE, API (generated), DATABASE (generated), screenshots

## Verification record

| Check | Result |
|---|---|
| `pytest` (backend) | 80 passed |
| `ruff check src tests` | clean |
| `vitest run` | 15 passed |
| `tsc --noEmit` (strict) | clean |
| `next build` | passes, 30 routes; standalone server served and proxied `/api` correctly |
| Playwright (public desktop + mobile, auth, app, scenario) | 74 tests, all passing on the last run (production build served by the Next.js standalone server, proxying to the sandbox backend). One local-only caveat: the scenario spec on a long-lived sandbox relies on the engine merging into an existing open incident of the same asset; on a fresh stack it creates a new one |
| 7-scenario matrix (earlier code state) | 7/7 scenarios, 26/26 checks each (`data/reports/scenario_matrix.md`). The correlation engine was changed afterwards (see below); afterwards `credential_bruteforce` and `cloud_exfiltration` were re-run on reset data (26/26 each) and the PLC-change scenario passed the browser e2e; the full matrix was **not** repeated |
| Healthy-fleet false alarms | offline: 0.093 alarm episodes per machine-hour (194 h). Live check on a 19 min window found one false *incident* from two weak auth-model flags → fixed by the corroboration rule (unit-tested); not re-measured live |

Changes made after the matrix run (unit-tested, live-checked on three scenarios, full matrix not repeated): verdicts do not downgrade while an incident is open; weak model-only security evidence cannot open an incident alone; lone weak single-domain signals are alerts, not incidents.

## Not done / blocked (needs the user)

1. **Public deployment** – needs a host (VM or PaaS), DNS/IP, GitHub repository with secrets. Nothing was deployed; no URL is claimed.
2. **Docker images / compose / CI** – never executed. Expect small fixes on first run.
3. **LLM-backed analyst** – needs `AEGIS_ANTHROPIC_API_KEY`; fallback mode is labelled in the UI.
4. **Password-reset e-mail** – needs SMTP; in development the link is logged.
5. **Licence** – MIT was chosen as a default; confirm or change `LICENSE`.
