"""In-process WebSocket fan-out hub with bounded per-client queues (slow clients are dropped instead of blocking the engine)."""
from __future__ import annotations

import asyncio
import itertools
import secrets
import time
from typing import Any


class Hub:
    def __init__(self) -> None:
        self._clients: dict[int, tuple[asyncio.Queue, dict[str, Any]]] = {}
        self._ids = itertools.count(1)
        self._tokens: dict[str, tuple[dict[str, Any], float]] = {}
        self.dropped = 0
        self.sent = 0

    # short-lived, single-purpose tokens so the browser can open a WebSocket without exposing the session cookie to JS or a cross-origin proxy
    def issue_token(self, user: dict[str, Any], ttl_s: int) -> str:
        now = time.time()
        for k in [k for k, (_, exp) in self._tokens.items() if exp < now]:
            self._tokens.pop(k, None)
        tok = secrets.token_urlsafe(24)
        self._tokens[tok] = (user, now + ttl_s)
        return tok

    def redeem(self, token: str) -> dict[str, Any] | None:
        item = self._tokens.pop(token, None)  # single use
        if not item or item[1] < time.time():
            return None
        return item[0]

    def subscribe(self, user: dict[str, Any]) -> tuple[int, asyncio.Queue]:
        cid = next(self._ids)
        q: asyncio.Queue = asyncio.Queue(maxsize=200)
        self._clients[cid] = (q, user)
        return cid, q

    def unsubscribe(self, cid: int) -> None:
        self._clients.pop(cid, None)

    @property
    def client_count(self) -> int:
        return len(self._clients)

    def broadcast(self, msg: dict[str, Any], permission: str | None = None, permissions_of=None) -> None:
        for cid, (q, user) in list(self._clients.items()):
            if permission and permissions_of and permission not in permissions_of(user["role"]):
                continue
            try:
                q.put_nowait(msg)
                self.sent += 1
            except asyncio.QueueFull:
                self.dropped += 1
                self._clients.pop(cid, None)
