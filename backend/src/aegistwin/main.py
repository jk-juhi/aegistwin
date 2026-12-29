"""AEGISTWIN API application factory."""
from __future__ import annotations

import time
from contextlib import asynccontextmanager

from fastapi import FastAPI, HTTPException, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse, Response
from prometheus_client import CONTENT_TYPE_LATEST, generate_latest
from sqlalchemy import text

from .api import analytics, auth, data, incidents, intelligence, misc, security, sim, ws
from .api import models as models_api
from .api.deps import CSRF_HEADER, CSRF_VALUE
from .core import metrics as M
from .core.config import get_settings
from .core.logging import configure_logging, get_logger
from .db.session import dispose_engine
from .db.session import get_engine as db_engine
from .services.engine import Engine
from .services.hub import Hub
from .services.inference import ModelService

log = get_logger("app")


@asynccontextmanager
async def lifespan(app: FastAPI):
    cfg = get_settings()
    configure_logging(cfg.env)
    if cfg.env == "production":
        problems = []
        if not cfg.cookie_secure:
            problems.append("AEGIS_COOKIE_SECURE must be true (cookies are only sent over HTTPS)")
        if cfg.bootstrap_admin_password is not None and (len(cfg.bootstrap_admin_password) < 12 or cfg.bootstrap_admin_password.lower() in ("changeme", "password", "admin")):
            problems.append("AEGIS_BOOTSTRAP_ADMIN_PASSWORD must be at least 12 characters and not a placeholder")
        if any(o.strip().startswith("http://") and "localhost" not in o for o in cfg.cors_origins.split(",") if o.strip()):
            problems.append("AEGIS_CORS_ORIGINS must use https:// origins in production")
        if problems:
            raise RuntimeError("Refusing to start in production: " + "; ".join(problems))
    models = ModelService()
    loaded = models.load_all()
    log.info("models loaded", models=loaded)
    hub = Hub()
    engine = Engine(cfg, models, hub)
    app.state.models, app.state.hub, app.state.engine = models, hub, engine
    await engine.start()
    yield
    await engine.stop()
    await dispose_engine()


def create_app() -> FastAPI:
    cfg = get_settings()
    app = FastAPI(title="AEGISTWIN API", version="0.1.0", lifespan=lifespan, docs_url="/api/docs", openapi_url="/api/openapi.json", redoc_url=None,
                  description="Industrial digital twin, predictive maintenance, defensive security and cross-domain correlation. All data in this deployment is simulated or replayed from public datasets.")
    app.add_middleware(CORSMiddleware, allow_origins=[o.strip() for o in cfg.cors_origins.split(",") if o.strip()], allow_credentials=True,
                       allow_methods=["GET", "POST", "PATCH", "DELETE"], allow_headers=["content-type", CSRF_HEADER])

    @app.middleware("http")
    async def guards(request: Request, call_next):
        t0 = time.perf_counter()
        if request.url.path.startswith("/api/") and request.method not in ("GET", "HEAD", "OPTIONS") and request.headers.get(CSRF_HEADER) != CSRF_VALUE:
            return JSONResponse({"detail": "Missing CSRF header"}, status_code=403)
        try:
            response = await call_next(request)
        except Exception:
            log.error("unhandled error", path=request.url.path, exc_info=True)
            response = JSONResponse({"detail": "Internal server error"}, status_code=500)
        route = request.scope.get("route")
        ms = (time.perf_counter() - t0) * 1000
        name = getattr(route, "path", None) or "unmatched"
        if request.url.path.startswith("/api/"):
            analytics.record_route(f"{request.method} {name}", ms)
            M.HTTP_LAT.labels(request.method, name, str(response.status_code)).observe(ms / 1000)
        response.headers.update({"X-Content-Type-Options": "nosniff", "X-Frame-Options": "DENY", "Referrer-Policy": "no-referrer", "Permissions-Policy": "geolocation=(), camera=(), microphone=()",
                                 "Cache-Control": "no-store"} | ({"Content-Security-Policy": "default-src 'none'; frame-ancestors 'none'"} if not request.url.path.startswith("/api/docs") else {}))
        if cfg.cookie_secure:
            response.headers["Strict-Transport-Security"] = "max-age=31536000; includeSubDomains"
        return response

    for r in (auth.router, auth.admin, data.router, security.router, incidents.router, sim.router, models_api.router, intelligence.router, analytics.router, misc.router, ws.router):
        app.include_router(r)
    try:
        from .assistant import api as assistant_api
        app.include_router(assistant_api.router)
    except ImportError:
        pass

    @app.get("/healthz", tags=["ops"])
    async def healthz():
        return {"status": "ok"}

    @app.get("/readyz", tags=["ops"])
    async def readyz(request: Request):
        checks: dict[str, object] = {}
        try:
            async with db_engine().connect() as c:
                await c.execute(text("select 1"))
            checks["database"] = "ok"
        except Exception as e:
            checks["database"] = f"error: {e.__class__.__name__}"
        m: ModelService = request.app.state.models
        checks["models_loaded"] = len(m.models)
        checks["models_expected"] = 5
        eng: Engine = request.app.state.engine
        checks["engine"] = eng.status() if cfg.sim_enabled else "disabled"
        ok = checks["database"] == "ok" and checks["models_loaded"] == 5 and (not cfg.sim_enabled or not eng.leader or eng.tick_no > 0)
        return JSONResponse({"status": "ready" if ok else "not_ready", "checks": checks}, status_code=200 if ok else 503)

    @app.get("/metrics", tags=["ops"])
    async def metrics(request: Request):
        tok = request.headers.get("authorization", "")
        import os
        expected = os.environ.get("AEGIS_METRICS_TOKEN")
        local = request.client and request.client.host in ("127.0.0.1", "::1")
        if not ((expected and tok == f"Bearer {expected}") or (not expected and local)):
            raise HTTPException(403, "metrics are restricted")
        return Response(generate_latest(), media_type=CONTENT_TYPE_LATEST)

    return app


app = create_app()
