# syntax=docker/dockerfile:1.7
# AEGISTWIN API image. Build context = repository root:  docker build -f infra/docker/backend.Dockerfile -t aegistwin-api .
# Stages: deps (locked dependencies) -> data (downloads + validates the public datasets, needs network at BUILD time) -> runtime (non-root).
FROM python:3.13-slim AS base
ENV PYTHONDONTWRITEBYTECODE=1 PYTHONUNBUFFERED=1 PIP_NO_CACHE_DIR=1 UV_LINK_MODE=copy UV_COMPILE_BYTECODE=1 UV_PYTHON_DOWNLOADS=never
WORKDIR /app

FROM base AS deps
RUN pip install "uv>=0.9,<1"
COPY backend/pyproject.toml backend/uv.lock /app/backend/
RUN cd /app/backend && uv sync --frozen --no-dev --no-install-project
COPY backend/src /app/backend/src
RUN cd /app/backend && uv sync --frozen --no-dev

FROM deps AS data
# Public datasets (AI4I 2020, NASA C-MAPSS, KDD Cup 99) are downloaded, checksummed and validated by the ingest pipeline; raw files stay in this stage only.
RUN mkdir -p /app/data /tmp/run && cd /tmp/run && /app/backend/.venv/bin/python -I -m aegistwin.ml.ingest --dataset all

FROM base AS runtime
RUN groupadd --system --gid 10001 aegis && useradd --system --uid 10001 --gid aegis --home-dir /app --shell /usr/sbin/nologin aegis
COPY --from=deps /app/backend /app/backend
COPY --from=data /app/data/processed /app/data/processed
COPY --from=data /app/data/reports /app/data/reports
COPY backend/alembic.ini /app/backend/alembic.ini
COPY backend/alembic /app/backend/alembic
COPY models /app/models
COPY docs /app/docs
COPY infra/docker/backend-entrypoint.sh /usr/local/bin/backend-entrypoint
RUN chmod 0755 /usr/local/bin/backend-entrypoint && chown -R aegis:aegis /app/models /app/data
USER aegis
WORKDIR /app/backend
ENV PATH="/app/backend/.venv/bin:$PATH" AEGIS_ENV=production
EXPOSE 8000
HEALTHCHECK --interval=30s --timeout=5s --start-period=60s --retries=3 \
  CMD python -c "import urllib.request,sys; sys.exit(0 if urllib.request.urlopen('http://127.0.0.1:8000/readyz', timeout=4).status==200 else 1)"
ENTRYPOINT ["/usr/local/bin/backend-entrypoint"]
