"""Request dependencies: DB session, authenticated user, permission checks, client IP, CSRF guard."""
from __future__ import annotations

from dataclasses import dataclass
from datetime import UTC, datetime

from fastapi import Depends, HTTPException, Request
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from ..core.config import Settings, get_settings
from ..core.permissions import can, perms
from ..core.security import token_hash
from ..db.models import AuthSession, User
from ..db.session import get_session
from ..services.common import audit

CSRF_HEADER = "x-requested-with"
CSRF_VALUE = "aegistwin"


@dataclass
class Principal:
    id: str
    email: str
    name: str
    role: str
    is_demo: bool

    @property
    def permissions(self) -> list[str]:
        return sorted(perms(self.role))


def client_ip(request: Request) -> str:
    fwd = request.headers.get("x-forwarded-for")
    return (fwd.split(",")[0].strip() if fwd else (request.client.host if request.client else "unknown"))[:64]


async def optional_user(request: Request, session: AsyncSession = Depends(get_session), cfg: Settings = Depends(get_settings)) -> Principal | None:
    tok = request.cookies.get(cfg.cookie_name)
    if not tok:
        return None
    row = (await session.execute(select(AuthSession, User).join(User, User.id == AuthSession.user_id).where(AuthSession.token_hash == token_hash(tok)))).first()
    if not row:
        return None
    sess, user = row
    if sess.revoked_at is not None or sess.expires_at < datetime.now(UTC) or not user.is_active:
        return None
    return Principal(user.id, user.email, user.name, user.role, user.is_demo)


async def current_user(user: Principal | None = Depends(optional_user)) -> Principal:
    if user is None:
        raise HTTPException(401, "Not authenticated")
    return user


def require(permission: str):
    async def dep(request: Request, user: Principal = Depends(current_user), session: AsyncSession = Depends(get_session)) -> Principal:
        if not can(user.role, permission):
            await audit(session, "permission_denied", user=user, resource_type="api", resource_id=request.url.path, result="denied", ip=client_ip(request), detail={"needed": permission})
            await session.commit()
            raise HTTPException(403, f"Your role ({user.role}) does not have permission '{permission}'")
        return user
    dep.required_permission = permission  # type: ignore[attr-defined]  # introspected by scripts/gen_api_docs.py
    return dep


def csrf_guard(request: Request) -> None:
    """State-changing requests must carry a custom header: a cross-site form/`fetch(no-cors)` cannot set it, which (together with SameSite=Lax) blocks CSRF."""
    if request.method not in ("GET", "HEAD", "OPTIONS") and request.headers.get(CSRF_HEADER) != CSRF_VALUE:
        raise HTTPException(403, "Missing CSRF header")
