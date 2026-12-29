"""Password hashing, opaque session tokens and small security helpers."""
from __future__ import annotations

import hashlib
import hmac
import re
import secrets

import bcrypt

PASSWORD_MIN_LEN = 10


def hash_password(pw: str) -> str:
    return bcrypt.hashpw(pw.encode()[:72], bcrypt.gensalt(rounds=12)).decode()


def verify_password(pw: str, hashed: str) -> bool:
    try:
        return bcrypt.checkpw(pw.encode()[:72], hashed.encode())
    except ValueError:
        return False


# a fixed bcrypt hash used to equalise timing when the e-mail does not exist (prevents account enumeration by timing)
DUMMY_HASH = bcrypt.hashpw(b"dummy-password-for-timing", bcrypt.gensalt(rounds=12)).decode()


def new_token() -> str:
    return secrets.token_urlsafe(32)


def token_hash(token: str) -> str:
    return hashlib.sha256(token.encode()).hexdigest()


def constant_time_eq(a: str, b: str) -> bool:
    return hmac.compare_digest(a.encode(), b.encode())


def password_problems(pw: str) -> list[str]:
    issues = []
    if len(pw) < PASSWORD_MIN_LEN:
        issues.append(f"at least {PASSWORD_MIN_LEN} characters")
    if not re.search(r"[A-Za-z]", pw) or not re.search(r"\d", pw):
        issues.append("a mix of letters and digits")
    if pw.lower() in {"password123", "1234567890", "qwerty12345", "aegistwin123"}:
        issues.append("not a commonly used password")
    return issues
