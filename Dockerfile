# syntax=docker/dockerfile:1.7
# AEGISTWIN – ALL-IN-ONE image (PostgreSQL + API + Next.js + Caddy in one container). Built for Hugging Face Spaces (Docker SDK, port 7860),
# but it runs anywhere:  docker build -t aegistwin . && docker run -p 7860:7860 aegistwin
# For a normal multi-container setup use docker-compose.yml and infra/docker/*.Dockerfile instead.
# The database is ephemeral by design (every record is simulated); see infra/hf/start.sh.

FROM python:3.13-slim AS base
ENV PYTHONDONTWRITEBYTECODE=1 PYTHONUNBUFFERED=1 PIP_NO_CACHE_DIR=1 UV_LINK_MODE=copy UV_COMPILE_BYTECODE=1 UV_PYTHON_DOWNLOADS=never
WORKDIR /app

# ---- Python dependencies (locked) ---------------------------------------------------------------------------------------------------------------
FROM base AS deps
RUN pip install "uv>=0.9,<1"
COPY backend/pyproject.toml backend/uv.lock /app/backend/
RUN cd /app/backend && uv sync --frozen --no-dev --no-install-project
COPY backend/src /app/backend/src
RUN cd /app/backend && uv sync --frozen --no-dev

# ---- public datasets: downloaded, checksummed and validated at build time (network needed) ------------------------------------------------------
FROM deps AS data
RUN mkdir -p /app/data /tmp/run && cd /tmp/run && /app/backend/.venv/bin/python -I -m aegistwin.ml.ingest --dataset all

# ---- frontend (Next.js standalone). /api is proxied by Caddy; the rewrite target is only the fallback ---------------------------------------------
FROM node:22-slim AS web
WORKDIR /web
ENV NEXT_TELEMETRY_DISABLED=1 BACKEND_URL=http://127.0.0.1:8000
COPY frontend/package.json frontend/package-lock.json ./
RUN npm ci
COPY frontend/ ./
RUN npm run build

# ---- runtime ----------------------------------------------------------------------------------------------------------------------------------------
FROM base AS runtime
# no default cluster: start.sh creates one in the user's home (Hugging Face runs the container as UID 1000, not root)
RUN mkdir -p /etc/postgresql-common && printf 'create_main_cluster = false\n' > /etc/postgresql-common/createcluster.conf \
 && apt-get update && apt-get install -y --no-install-recommends postgresql caddy ca-certificates bash \
 && rm -rf /var/lib/apt/lists/*
COPY --from=web /usr/local/bin/node /usr/local/bin/node
RUN useradd -m -u 1000 user
COPY --from=deps /app/backend /app/backend
COPY --from=data /app/data/processed /app/data/processed
COPY --from=data /app/data/reports /app/data/reports
COPY backend/alembic.ini /app/backend/alembic.ini
COPY backend/alembic /app/backend/alembic
COPY models /app/models
COPY docs /app/docs
COPY --from=web /web/.next/standalone /app/web
COPY --from=web /web/.next/static /app/web/.next/static
COPY --from=web /web/public /app/web/public
COPY infra/hf /app/infra/hf
RUN chmod 0755 /app/infra/hf/start.sh && chown -R user:user /app/models /app/data /app/web
USER user
ENV HOME=/home/user PATH="/app/backend/.venv/bin:$PATH" PORT=7860 AEGIS_ENV=production
WORKDIR /app/backend
EXPOSE 7860
CMD ["/app/infra/hf/start.sh"]
