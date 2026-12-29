from __future__ import annotations

import logging
from datetime import UTC, datetime, timedelta

from fastapi import APIRouter, Depends, HTTPException, Request, Response
from pydantic import BaseModel, EmailStr, Field
from sqlalchemy import select, update
from sqlalchemy.ext.asyncio import AsyncSession

from ..core.config import Settings, get_settings
from ..core.permissions import perms
from ..core.ratelimit import limiter
from ..core.security import (
    DUMMY_HASH,
    hash_password,
    new_token,
    password_problems,
    token_hash,
    verify_password,
)
from ..db.models import AuthSession, PasswordResetToken, User
from ..db.session import get_session
from ..services.bootstrap import DEMO_EMAIL
from ..services.common import audit
from .deps import Principal, client_ip, current_user, require

router = APIRouter(prefix="/api/auth", tags=["auth"])
log = logging.getLogger("aegistwin.auth")
MAX_FAILS, LOCK_MIN = 5, 5


class RegisterIn(BaseModel):
    email: EmailStr
    name: str = Field(min_length=1, max_length=120)
    password: str = Field(min_length=1, max_length=200)


class LoginIn(BaseModel):
    # Deliberately a plain string: existing accounts (e.g. a bootstrap admin on a reserved/internal
    # domain) must always be able to sign in; address syntax is enforced at registration only.
    email: str = Field(min_length=3, max_length=254)
    password: str = Field(max_length=200)


def public_user(u: User | Principal) -> dict:
    p = perms(u.role)
    return {"id": u.id, "email": u.email, "name": u.name, "role": u.role, "is_demo": u.is_demo, "permissions": sorted(p)}


async def _start_session(response: Response, request: Request, session: AsyncSession, user: User, cfg: Settings) -> None:
    tok = new_token()
    session.add(AuthSession(user_id=user.id, token_hash=token_hash(tok), expires_at=datetime.now(UTC) + timedelta(hours=cfg.session_ttl_hours),
                            user_agent=(request.headers.get("user-agent") or "")[:300], ip=client_ip(request)))
    user.last_login_at = datetime.now(UTC)
    response.set_cookie(cfg.cookie_name, tok, httponly=True, secure=cfg.cookie_secure, samesite="lax", max_age=cfg.session_ttl_hours * 3600, path="/")


@router.post("/register", status_code=201)
async def register(body: RegisterIn, request: Request, response: Response, session: AsyncSession = Depends(get_session), cfg: Settings = Depends(get_settings)):
    if not cfg.allow_registration:
        raise HTTPException(403, "Registration is disabled on this deployment")
    ip = client_ip(request)
    limiter.check(f"reg:{ip}", 10, 3600, "registration attempts")
    problems = password_problems(body.password)
    if problems:
        raise HTTPException(422, "Password must have " + ", ".join(problems))
    email = body.email.strip().lower()
    if (await session.execute(select(User).where(User.email == email))).scalar_one_or_none():
        raise HTTPException(409, "An account with this e-mail already exists")
    user = User(email=email, name=body.name.strip(), password_hash=hash_password(body.password), role="viewer")  # least privilege; admins promote users
    session.add(user)
    await session.flush()
    await audit(session, "user_registered", user=user, resource_type="user", resource_id=user.id, ip=ip)
    await _start_session(response, request, session, user, cfg)
    await session.commit()
    return {"user": public_user(user)}


@router.post("/login")
async def login(body: LoginIn, request: Request, response: Response, session: AsyncSession = Depends(get_session), cfg: Settings = Depends(get_settings)):
    ip = client_ip(request)
    limiter.check(f"login:{ip}", 30, 600, "login attempts")
    email = body.email.strip().lower()
    user = (await session.execute(select(User).where(User.email == email))).scalar_one_or_none()
    now = datetime.now(UTC)
    if user is None:
        verify_password(body.password, DUMMY_HASH)  # equalise timing
        await audit(session, "login_failed", email=email, result="denied", ip=ip, detail={"reason": "unknown_user"})
        await session.commit()
        raise HTTPException(401, "Invalid e-mail or password")
    if user.is_demo:
        raise HTTPException(401, "Invalid e-mail or password")  # the demo account is reachable only through /demo
    if user.locked_until and user.locked_until > now:
        await audit(session, "login_blocked_locked", user=user, result="denied", ip=ip)
        await session.commit()
        raise HTTPException(423, f"Account temporarily locked after repeated failures. Try again after {user.locked_until:%H:%M} UTC.")
    if not user.is_active or not verify_password(body.password, user.password_hash):
        user.failed_logins += 1
        if user.failed_logins >= MAX_FAILS:
            user.locked_until, user.failed_logins = now + timedelta(minutes=LOCK_MIN), 0
        await audit(session, "login_failed", user=user, result="denied", ip=ip, detail={"reason": "bad_password_or_inactive"})
        await session.commit()
        raise HTTPException(401, "Invalid e-mail or password")
    user.failed_logins, user.locked_until = 0, None
    await _start_session(response, request, session, user, cfg)
    await audit(session, "login", user=user, ip=ip)
    await session.commit()
    return {"user": public_user(user)}


@router.post("/demo")
async def guest_demo(request: Request, response: Response, session: AsyncSession = Depends(get_session), cfg: Settings = Depends(get_settings)):
    """One-click guest session for the public demo (analyst-level, simulated data only; cannot administer anything)."""
    if not cfg.demo_enabled:
        raise HTTPException(404, "Guest demo is disabled on this deployment")
    ip = client_ip(request)
    limiter.check(f"demo:{ip}", 40, 3600, "demo launches")
    user = (await session.execute(select(User).where(User.email == DEMO_EMAIL))).scalar_one_or_none()
    if not user:
        raise HTTPException(503, "Demo account not provisioned yet")
    await _start_session(response, request, session, user, cfg)
    await audit(session, "demo_session_started", user=user, ip=ip)
    await session.commit()
    return {"user": public_user(user)}


@router.post("/logout")
async def logout(request: Request, response: Response, session: AsyncSession = Depends(get_session), cfg: Settings = Depends(get_settings)):
    tok = request.cookies.get(cfg.cookie_name)
    if tok:
        await session.execute(update(AuthSession).where(AuthSession.token_hash == token_hash(tok)).values(revoked_at=datetime.now(UTC)))
        await session.commit()
    response.delete_cookie(cfg.cookie_name, path="/")
    return {"ok": True}


@router.get("/me")
async def me(user: Principal = Depends(current_user)):
    return {"user": public_user(user)}


class ProfileIn(BaseModel):
    name: str = Field(min_length=1, max_length=120)


@router.patch("/me")
async def update_me(body: ProfileIn, user: Principal = Depends(current_user), session: AsyncSession = Depends(get_session)):
    if user.is_demo:
        raise HTTPException(403, "The guest demo profile is read-only")
    await session.execute(update(User).where(User.id == user.id).values(name=body.name.strip()))
    await audit(session, "profile_updated", user=user, resource_type="user", resource_id=user.id)
    await session.commit()
    return {"ok": True}


class ChangePwIn(BaseModel):
    current_password: str = Field(max_length=200)
    new_password: str = Field(max_length=200)


@router.post("/change-password")
async def change_password(body: ChangePwIn, request: Request, user: Principal = Depends(current_user), session: AsyncSession = Depends(get_session)):
    if user.is_demo:
        raise HTTPException(403, "The guest demo profile is read-only")
    row = (await session.execute(select(User).where(User.id == user.id))).scalar_one()
    if not verify_password(body.current_password, row.password_hash):
        raise HTTPException(400, "Current password is incorrect")
    problems = password_problems(body.new_password)
    if problems:
        raise HTTPException(422, "Password must have " + ", ".join(problems))
    row.password_hash = hash_password(body.new_password)
    tok = request.cookies.get(get_settings().cookie_name)
    await session.execute(update(AuthSession).where(AuthSession.user_id == user.id, AuthSession.token_hash != token_hash(tok or "")).values(revoked_at=datetime.now(UTC)))
    await audit(session, "password_changed", user=user, resource_type="user", resource_id=user.id, ip=client_ip(request))
    await session.commit()
    return {"ok": True, "other_sessions_revoked": True}


class ForgotIn(BaseModel):
    email: str = Field(min_length=3, max_length=254)


@router.post("/forgot-password")
async def forgot_password(body: ForgotIn, request: Request, session: AsyncSession = Depends(get_session), cfg: Settings = Depends(get_settings)):
    ip = client_ip(request)
    limiter.check(f"forgot:{ip}", 8, 3600, "password-reset requests")
    user = (await session.execute(select(User).where(User.email == body.email.strip().lower()))).scalar_one_or_none()
    out: dict = {"ok": True, "message": "If an account with that e-mail exists, a reset link has been sent."}  # identical response either way (no account enumeration)
    if user and user.is_active and not user.is_demo:
        tok = new_token()
        session.add(PasswordResetToken(user_id=user.id, token_hash=token_hash(tok), expires_at=datetime.now(UTC) + timedelta(minutes=30)))
        link = f"{cfg.public_base_url}/reset-password?token={tok}"
        await audit(session, "password_reset_requested", user=user, ip=ip)
        if cfg.smtp_host:
            from ..services.mailer import send_mail
            await send_mail(cfg, user.email, "Reset your AEGISTWIN password", f"Use this link within 30 minutes:\n\n{link}\n\nIf you did not request this, ignore this e-mail.")
        elif cfg.env != "production":
            log.warning("SMTP not configured – password reset link (dev only): %s", link)
            out["dev_reset_link"] = link
    await session.commit()
    return out


class ResetIn(BaseModel):
    token: str = Field(max_length=200)
    password: str = Field(max_length=200)


@router.post("/reset-password")
async def reset_password(body: ResetIn, request: Request, session: AsyncSession = Depends(get_session)):
    limiter.check(f"reset:{client_ip(request)}", 20, 3600, "reset attempts")
    problems = password_problems(body.password)
    if problems:
        raise HTTPException(422, "Password must have " + ", ".join(problems))
    row = (await session.execute(select(PasswordResetToken).where(PasswordResetToken.token_hash == token_hash(body.token)))).scalar_one_or_none()
    now = datetime.now(UTC)
    if not row or row.used_at or row.expires_at < now:
        raise HTTPException(400, "This reset link is invalid or has expired")
    user = (await session.execute(select(User).where(User.id == row.user_id))).scalar_one()
    user.password_hash, user.failed_logins, user.locked_until = hash_password(body.password), 0, None
    row.used_at = now
    await session.execute(update(AuthSession).where(AuthSession.user_id == user.id).values(revoked_at=now))
    await audit(session, "password_reset_completed", user=user, ip=client_ip(request))
    await session.commit()
    return {"ok": True}


# --- admin: user management -----------------------------------------------------------------------------------
admin = APIRouter(prefix="/api/users", tags=["admin"])


@admin.get("")
async def list_users(_: Principal = Depends(require("admin:users")), session: AsyncSession = Depends(get_session)):
    rows = (await session.execute(select(User).order_by(User.created_at))).scalars().all()
    return [{"id": u.id, "email": u.email, "name": u.name, "role": u.role, "is_active": u.is_active, "is_demo": u.is_demo, "created_at": u.created_at, "last_login_at": u.last_login_at} for u in rows]


class UserPatch(BaseModel):
    role: str | None = None
    is_active: bool | None = None


@admin.patch("/{user_id}")
async def patch_user(user_id: str, body: UserPatch, request: Request, actor: Principal = Depends(require("admin:users")), session: AsyncSession = Depends(get_session)):
    u = (await session.execute(select(User).where(User.id == user_id))).scalar_one_or_none()
    if not u:
        raise HTTPException(404, "User not found")
    if u.id == actor.id and (body.is_active is False or (body.role and body.role != "admin")):
        raise HTTPException(400, "Administrators cannot demote or deactivate themselves")
    changes = {}
    if body.role is not None:
        if body.role not in ("admin", "engineer", "analyst", "viewer"):
            raise HTTPException(422, "Unknown role")
        changes["role"] = (u.role, body.role)
        u.role = body.role
    if body.is_active is not None:
        changes["is_active"] = (u.is_active, body.is_active)
        u.is_active = body.is_active
        if not body.is_active:
            await session.execute(update(AuthSession).where(AuthSession.user_id == u.id).values(revoked_at=datetime.now(UTC)))
    await audit(session, "user_updated", user=actor, resource_type="user", resource_id=u.id, ip=client_ip(request), detail={k: list(v) for k, v in changes.items()})
    await session.commit()
    return {"ok": True}
