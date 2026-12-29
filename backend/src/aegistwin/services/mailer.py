from __future__ import annotations

import asyncio
import smtplib
from email.message import EmailMessage

from ..core.config import Settings


async def send_mail(cfg: Settings, to: str, subject: str, body: str) -> None:
    def _send() -> None:
        msg = EmailMessage()
        msg["From"], msg["To"], msg["Subject"] = cfg.mail_from, to, subject
        msg.set_content(body)
        with smtplib.SMTP(cfg.smtp_host, cfg.smtp_port, timeout=15) as s:
            s.starttls()
            if cfg.smtp_user:
                s.login(cfg.smtp_user, cfg.smtp_password or "")
            s.send_message(msg)
    await asyncio.to_thread(_send)
