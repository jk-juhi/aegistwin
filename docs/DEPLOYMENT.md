# Deployment

> **Status – read this first.** The deployment artefacts in this repository (Dockerfiles, `docker-compose.yml`, Caddy, CI/CD workflows, backup scripts) are **written but have not been executed**: the development environment had no Docker, no GitHub access and no cloud credentials. **No public deployment exists and no public URL is claimed anywhere in the project.** What *was* run for real: the backend and frontend directly on a development machine (PostgreSQL 17, uvicorn, Next.js), the full test suite, and the scenario matrix against that local stack. Treat the container files as untested until you have built them once.

## What you need

| Need | Notes |
|---|---|
| A Linux host with Docker Engine + compose plugin | A small VM is the intended target. Measured on the dev machine: the API process uses ≈ 0.5 GB RAM and ≈ 0.2–0.3 of one CPU core at 1 Hz with a few clients; PostgreSQL, the Next.js server and Caddy add to that. Plan for 2 vCPU / 4 GB RAM as a starting point and measure (no load test has been done). |
| A DNS name pointing at the host | Required for a public HTTPS certificate (Caddy obtains it from Let's Encrypt automatically; ports 80 and 443 must be reachable). |
| Outbound internet at **image build** time | The API image downloads the three public datasets (UCI / NASA / figshare) and validates their checksums. |
| Secrets | `.env` from `.env.example`: database password, first administrator e-mail + password (≥ 12 chars), optionally `AEGIS_ANTHROPIC_API_KEY` (LLM mode), SMTP settings (password-reset mail), `AEGIS_METRICS_TOKEN` / `GRAFANA_ADMIN_PASSWORD` (observability profile). |
| Optional: a container registry + CI | `.github/workflows/deploy.yml` publishes images to GHCR and deploys over SSH **only if** the repository has the secrets listed at the top of that file. |

Recurring cost = whatever the chosen host and domain cost (not estimated here), plus Anthropic API usage if you enable LLM mode (capped per process per day by `AEGIS_ASSISTANT_DAILY_TOKEN_BUDGET`, default 400 000 tokens).

## Option A – one VM with Docker Compose (recommended)

```bash
git clone <your repository> aegistwin && cd aegistwin
cp .env.example .env            # fill in every REQUIRED value; set AEGIS_DOMAIN and AEGIS_PUBLIC_BASE_URL (https://your.domain)
docker compose up -d --build    # builds both images (the API build downloads the datasets), starts db, api, web, caddy
docker compose ps               # all services healthy?
bash infra/scripts/healthcheck.sh https://your.domain
python scripts/smoke_e2e.py https://your.domain --scenario unauthorized_plc_change --asset CNC-01   # needs: pip install httpx
```

Optional observability: set `AEGIS_METRICS_TOKEN` and `GRAFANA_ADMIN_PASSWORD`, then `docker compose --profile observability up -d`; Grafana is served at `https://your.domain/grafana/` with a provisioned "AEGISTWIN – service health" dashboard (engine tick rate and duration, HTTP latency, inference latency, WebSocket clients, security events, incidents).

What the stack does for you: Caddy terminates TLS (automatic certificates, HSTS, security headers, `/metrics` hidden); only ports 80/443 are published; the API applies Alembic migrations before starting; the first administrator is created from `.env` if absent; containers run as non-root with read-only root filesystems; health checks are defined for every service.

### Updating

```bash
git pull && docker compose up -d --build         # or, with published images:  bash infra/scripts/deploy_host.sh ghcr.io/<owner>/aegistwin <tag>
```
`deploy_host.sh` takes a database backup first. Migrations run automatically on start; they are forward-only (restore a backup to go back).

### Backup and recovery

* `bash infra/scripts/backup_db.sh` – compressed `pg_dump` into `./backups`, newest 14 kept. Schedule it with cron and **copy the files off the host**.
* `CONFIRM=yes bash infra/scripts/restore_db.sh backups/aegistwin-<stamp>.dump` – stops the API, replaces the schema, restores, restarts. Rehearse this once before you need it; it has not been rehearsed here.
* The model registry lives on the `models` volume (promotions and retrained candidates). Back it up with `docker run --rm -v aegistwin_models:/m -v "$PWD/backups":/b alpine tar czf /b/models.tgz -C /m .`. Simulated telemetry is disposable (6-hour retention); users, incidents, audit log and model history are what matter.

## Option B – a container platform (Render, Fly.io, Cloud Run, …)

Possible, not prepared: you need (1) a managed PostgreSQL 17 URL for `AEGIS_DATABASE_URL`, (2) the API as a **single instance** (the engine is a singleton; see ARCHITECTURE.md), (3) the web image with `BACKEND_URL` pointing at the API (the Next.js `/api` rewrite then proxies; WebSockets must reach the API directly, so set `NEXT_PUBLIC_WS_URL` at build time or put both behind one host name with path routing), (4) `AEGIS_COOKIE_SECURE=true`, `AEGIS_CORS_ORIGINS=<https origin>`, `AEGIS_ENV=production`. Platform-specific configuration is not included.

## Environment variables (API)

All settings are `AEGIS_*` (see `backend/src/aegistwin/core/config.py`). The important ones: `ENV`, `DATABASE_URL`, `COOKIE_SECURE`, `CORS_ORIGINS`, `PUBLIC_BASE_URL`, `BOOTSTRAP_ADMIN_EMAIL/PASSWORD`, `ALLOW_REGISTRATION`, `DEMO_ENABLED`, `ANTHROPIC_API_KEY`, `ANTHROPIC_MODEL`, `ASSISTANT_*`, `SMTP_*`, `METRICS_TOKEN`, and the detection tunables `ALARM_HITS_K`, `ALARM_WINDOW_N`, `ALARM_SCORE_CUT`, `WARMUP_INHIBIT_S`.

In production the API refuses to start with insecure settings (non-`Secure` cookies, short or placeholder admin password, non-HTTPS CORS origins).

## Verifying a deployment (the only definition of "deployed")

A deployment counts only after `infra/scripts/healthcheck.sh https://<your domain>` passes **and** the smoke test passes against that URL **and** the page loads in a browser over HTTPS. The deploy workflow's last step performs the first of these against the configured `PUBLIC_URL`.

## What was blocked here (so you know what remains)

| Blocked | Why | What to do |
|---|---|---|
| Building/running the containers | No Docker in the development environment | `docker compose up -d --build` on a Docker host; fix anything the first build reveals |
| Public hosting + HTTPS | No cloud account, credentials or DNS name were available | Provision a host and a DNS record; set `AEGIS_DOMAIN` |
| CI/CD execution | No GitHub repository or authentication | Push the repository, add the secrets listed in `deploy.yml`, run the workflows |
| LLM mode of the AI analyst | No Anthropic API key available | Set `AEGIS_ANTHROPIC_API_KEY`; the assistant switches mode automatically and says so in the UI |
| Password-reset e-mail | No SMTP server | Set `AEGIS_SMTP_*` |


## Split deployment: frontend on Vercel, API + PostgreSQL on Render *(prepared, not executed)*

Vercel runs only the Next.js frontend. The API is a long-running singleton with WebSockets, so it runs on a separate always-on host; `render.yaml` describes that for Render (Docker service + PostgreSQL).

1. Push the repository to GitHub.
2. Render → New → **Blueprint** → select the repository. It creates `aegistwin-api` and `aegistwin-db`. Wait for the first build (it downloads the public datasets) and check `https://<api>/readyz`.
3. Vercel → Add New → Project → import the repository, **Root Directory = `frontend`**, environment variables `BACKEND_URL=https://<api>` and `NEXT_PUBLIC_WS_URL=wss://<api>/ws` (both are read at build time), Deploy.
4. Back in Render set `AEGIS_CORS_ORIGINS` and `AEGIS_PUBLIC_BASE_URL` to the Vercel URL (no trailing slash) and redeploy the API. In production the WebSocket accepts only the configured origins and its own origin (the `Origin` host equals the request's `Host` header, which a cross-site page cannot change); because the WebSocket here connects to the API host directly, the configured origin is what lets the Vercel page in.
5. Verify: open the Vercel URL → Explore Live Demo → the dashboard shows "Live".

REST calls go through Vercel's rewrite (`/api/*` → `BACKEND_URL`), so the session cookie stays first-party. Only the WebSocket connects to the API host directly, authenticated by a single-use token.


## Single-container deployment: Hugging Face Spaces *(prepared; needs a PRO subscription – not free)*

> **Tried 2026-12-29: Hugging Face answered `402 Payment Required` – Docker Spaces on free cpu-basic now require a PRO subscription (Static Spaces are still free but cannot run this backend). Nothing was created or uploaded.** The all-in-one image below still works on any Docker host (a VM, Oracle Cloud Always Free, a PRO Space).

The root `Dockerfile` builds ONE image with PostgreSQL, the API, the Next.js app and Caddy (`infra/hf/start.sh` starts them; Caddy is the only public port, 7860). Hugging Face Spaces (Docker SDK; PRO subscription required at the time of writing) builds and serves it at a public `https://<user>-<space>.hf.space` address.

```
uvx --from huggingface_hub hf auth login          # once; paste a *write* token from huggingface.co/settings/tokens
uv run --no-project --with huggingface_hub python scripts/deploy_hf.py <hf-username>/aegistwin
```

The script creates the public Space, uploads a clean copy of the repository (no secrets or build artefacts) with a Space README, waits for the Docker build, and only prints "verified" if the public URL answers 200 on `/readyz`, `/api/public/status` and `/`.

* **Verified natively:** `start.sh` + the Caddy config were run outside Docker against the real backend/frontend (PostgreSQL → migrations → API → Next.js → Caddy on :7860) and 29 browser tests passed against that stack, including the live WebSocket through the proxy and the scenario → incident flow. **The Docker image itself has never been built** (no Docker here); the Space build is its first real build.
* **Sleep behaviour:** a Space sleeps after a period without visitors and restarts from an empty database (everything is simulated, so nothing is lost). Use the direct `*.hf.space` URL: inside the embedded frame on huggingface.co the login cookie is not sent.
* Optional administrator: add Space *secrets* `AEGIS_BOOTSTRAP_ADMIN_EMAIL` and `AEGIS_BOOTSTRAP_ADMIN_PASSWORD` (at least 12 characters). Without them only the guest demo and self-registration exist.
* `AEGIS_ANTHROPIC_API_KEY` as a Space secret enables the LLM mode of the AI analyst (it has never been exercised against the live API).
