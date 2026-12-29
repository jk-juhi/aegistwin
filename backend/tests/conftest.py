"""Shared test setup.

API tests run the real FastAPI app (real routers, real PostgreSQL) in-process with the simulation switched off.
They never touch the development database: the URL must name a database ending in ``_test``.
"""
from __future__ import annotations

import os
import re
import uuid
from pathlib import Path

import httpx
import pytest
import pytest_asyncio

ADMIN_EMAIL = "admin@aegistwin.local"          # a reserved domain on purpose: login must still accept it
ADMIN_PASSWORD = "Test-Admin-Pass-2026"
LOCAL_TEST_DB = "postgresql+psycopg://aegis@127.0.0.1:54329/aegistwin_test"


def _test_db_url() -> str:
    url = os.environ.get("AEGIS_DATABASE_URL", "")
    if re.search(r"/[^/?]+_test(\?|$)", url):
        return url
    return LOCAL_TEST_DB


# Must happen before anything imports aegistwin.core.config.get_settings() (it is cached).
os.environ["AEGIS_DATABASE_URL"] = _test_db_url()
os.environ["AEGIS_ENV"] = "test"
os.environ["AEGIS_SIM_ENABLED"] = "false"
os.environ["AEGIS_DEMO_ENABLED"] = "true"
os.environ["AEGIS_BOOTSTRAP_ADMIN_EMAIL"] = ADMIN_EMAIL
os.environ["AEGIS_BOOTSTRAP_ADMIN_PASSWORD"] = ADMIN_PASSWORD
os.environ.pop("AEGIS_ANTHROPIC_API_KEY", None)


@pytest.fixture(scope="session")
def migrated_db() -> str:
    """Apply the Alembic migrations to the test database (also proves they run on a clean/updated DB)."""
    from alembic.config import Config

    from alembic import command

    backend = Path(__file__).resolve().parents[1]
    cfg = Config(str(backend / "alembic.ini"))
    cfg.set_main_option("script_location", str(backend / "alembic"))
    try:
        command.upgrade(cfg, "head")
    except Exception as e:  # database not reachable → API tests cannot run here
        pytest.skip(f"test database not available ({type(e).__name__}); start PostgreSQL to run the API tests")
    return os.environ["AEGIS_DATABASE_URL"]


@pytest_asyncio.fixture(scope="session", loop_scope="session")
async def app(migrated_db):
    from aegistwin.main import create_app

    application = create_app()
    async with application.router.lifespan_context(application):
        yield application


class Client:
    """Thin wrapper around httpx with its own cookie jar and the CSRF header on mutations."""

    def __init__(self, app) -> None:
        self.http = httpx.AsyncClient(transport=httpx.ASGITransport(app=app), base_url="http://test")

    async def request(self, method: str, url: str, **kw) -> httpx.Response:
        headers = dict(kw.pop("headers", {}) or {})
        if method not in ("GET", "HEAD") and "no_csrf" not in kw:
            headers.setdefault("X-Requested-With", "aegistwin")
        kw.pop("no_csrf", None)
        return await self.http.request(method, url, headers=headers, **kw)

    get = lambda self, url, **kw: self.request("GET", url, **kw)        # noqa: E731
    post = lambda self, url, **kw: self.request("POST", url, **kw)      # noqa: E731
    patch = lambda self, url, **kw: self.request("PATCH", url, **kw)    # noqa: E731

    async def close(self) -> None:
        await self.http.aclose()


@pytest_asyncio.fixture(loop_scope="session")
async def make_client(app):
    clients: list[Client] = []

    def factory() -> Client:
        c = Client(app)
        clients.append(c)
        return c

    yield factory
    for c in clients:
        await c.close()


@pytest_asyncio.fixture(loop_scope="session", autouse=True)
async def _reset_rate_limits(app):
    from aegistwin.core.ratelimit import limiter

    limiter.reset()
    yield


@pytest_asyncio.fixture(loop_scope="session")
async def admin(make_client) -> Client:
    c = make_client()
    r = await c.post("/api/auth/login", json={"email": ADMIN_EMAIL, "password": ADMIN_PASSWORD})
    assert r.status_code == 200, r.text
    return c


async def register_and_login(make_client, role: str | None = None, admin_client: Client | None = None) -> tuple[Client, dict]:
    """Create a fresh account (viewer), optionally promote it through the admin API, and return a logged-in client."""
    email = f"user-{uuid.uuid4().hex[:10]}@example.com"
    password = "Sufficiently-Long-Pw-1"
    c = make_client()
    r = await c.post("/api/auth/register", json={"email": email, "name": "Test User", "password": password})
    assert r.status_code in (200, 201), r.text
    me = (await c.get("/api/auth/me")).json()
    user = me.get("user", me)
    if role and role != "viewer":
        assert admin_client is not None
        pr = await admin_client.patch(f"/api/users/{user['id']}", json={"role": role})
        assert pr.status_code == 200, pr.text
        c = make_client()
        lr = await c.post("/api/auth/login", json={"email": email, "password": password})
        assert lr.status_code == 200, lr.text
    return c, {"email": email, "password": password, "id": user["id"]}
