"""Generates docs/API.md from the FastAPI app itself (routes, methods, summaries, required permission, auth/CSRF rules) so the reference cannot drift.
Run from outside the repo:  python -I scripts/gen_api_docs.py"""
from __future__ import annotations

from collections import defaultdict
from pathlib import Path

from fastapi.routing import APIRoute

from aegistwin.api.deps import CSRF_HEADER, CSRF_VALUE
from aegistwin.core.permissions import PERMISSIONS as ROLE_PERMISSIONS
from aegistwin.main import create_app


def perm_of(route: APIRoute) -> str:
    stack = list(route.dependant.dependencies)
    while stack:
        d = stack.pop()
        p = getattr(d.call, "required_permission", None)
        if p:
            return f"`{p}`"
        stack.extend(d.dependencies)
    return "–"


def iter_routes(app):
    """FastAPI >= 0.12x wraps included routers in `_IncludedRouter` objects; look inside them."""
    for r in app.routes:
        if isinstance(r, APIRoute):
            yield r
        elif hasattr(r, "original_router"):
            yield from (x for x in r.original_router.routes if isinstance(x, APIRoute))


def main() -> None:
    app = create_app()
    groups: dict[str, list[tuple[str, str, str, str]]] = defaultdict(list)
    for r in iter_routes(app):
        if r.path in ("/api/openapi.json",):
            continue
        tag = (r.tags or ["other"])[0]
        summary = (r.summary or r.name.replace("_", " ")).strip()
        doc = (r.endpoint.__doc__ or "").strip().split("\n")[0]
        for m in sorted(r.methods - {"HEAD", "OPTIONS"}):
            groups[tag].append((m, r.path, perm_of(r), doc or summary))
    out = ["# API reference", "",
           "Generated from the running application by `scripts/gen_api_docs.py` – do not edit by hand. Interactive OpenAPI (Swagger UI) is served at `/api/docs` and the schema at `/api/openapi.json`.", "",
           "## Conventions", "",
           "* **Authentication:** an opaque session token in an `httpOnly` cookie (`aegis_session`), issued by `POST /api/auth/login`, `/register` or `/demo`. The server stores only a SHA-256 hash of the token.",
           f"* **CSRF:** every state-changing request (`POST`/`PATCH`/`DELETE`) must carry the header `{CSRF_HEADER}: {CSRF_VALUE}`; browsers cannot add it cross-site. Cookies are `SameSite=Lax`.",
           "* **WebSocket:** call `POST /api/auth/ws-token` for a single-use, short-lived token, then connect to `/ws?token=…`. Frames: `hello`, `telemetry` (1 Hz), `alarm`, `security_event`, `incident`, `scenario`.",
           "* **Errors:** JSON `{\"detail\": …}` with 401 (not signed in), 403 (missing permission, or missing CSRF header), 404, 409 (conflict, e.g. promotion gate failed), 422 (validation), 429 (rate limited).",
           "* **Rate limits** (per process, sliding window): login/registration/password reset, assistant chat (20 per 5 min per user and IP), contact/feedback.",
           "* **All data is simulated or replayed from public datasets.** Machine-affecting actions are simulated; the API never scans or contacts external systems.", "",
           "## Roles and permissions", "", "| Role | Permissions |", "|---|---|"]
    for role, ps in ROLE_PERMISSIONS.items():
        out.append(f"| `{role}` | " + ", ".join(f"`{p}`" for p in sorted(ps)) + " |")
    out += [""]
    for tag in sorted(groups):
        out += [f"## {tag}", "", "| Method | Path | Permission | Purpose |", "|---|---|---|---|"]
        out += [f"| {m} | `{p}` | {perm} | {doc} |" for m, p, perm, doc in sorted(groups[tag], key=lambda x: (x[1], x[0]))]
        out += [""]
    path = Path(__file__).resolve().parents[1] / "docs" / "API.md"
    path.write_text("\n".join(out))
    print(f"wrote {path} ({sum(len(v) for v in groups.values())} operations)")


if __name__ == "__main__":
    main()
