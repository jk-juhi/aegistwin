from __future__ import annotations

from datetime import UTC, datetime
from typing import Any

from sqlalchemy.ext.asyncio import AsyncSession

from ..db.models import AuditLog, Notification


def dt(ts: float) -> datetime:
    return datetime.fromtimestamp(ts, tz=UTC)


def epoch(d: datetime) -> float:
    return d.timestamp()


async def audit(session: AsyncSession, action: str, *, user: Any = None, resource_type: str | None = None, resource_id: str | None = None,
                result: str = "ok", ip: str | None = None, detail: dict[str, Any] | None = None, email: str | None = None) -> None:
    session.add(AuditLog(user_id=getattr(user, "id", None), email=getattr(user, "email", None) or email, action=action, resource_type=resource_type,
                         resource_id=resource_id, result=result, ip=ip, detail=detail or {}))


async def notify(session: AsyncSession, title: str, body: str = "", level: str = "info", link: str | None = None, user_id: str | None = None) -> Notification:
    n = Notification(title=title[:200], body=body, level=level, link=link, user_id=user_id)
    session.add(n)
    return n
