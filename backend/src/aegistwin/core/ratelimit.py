from __future__ import annotations

import time
from collections import defaultdict, deque

from fastapi import HTTPException


class RateLimiter:
    """Sliding-window limiter (per process). For multi-replica production deployments back this with Redis/the edge; documented in docs/SECURITY.md."""

    def __init__(self) -> None:
        self.hits: dict[str, deque] = defaultdict(deque)

    def check(self, key: str, limit: int, window_s: float, what: str = "requests") -> None:
        now = time.time()
        dq = self.hits[key]
        while dq and now - dq[0] > window_s:
            dq.popleft()
        if len(dq) >= limit:
            raise HTTPException(429, f"Too many {what}. Please wait a few minutes and try again.", headers={"Retry-After": str(int(window_s))})
        dq.append(now)

    def reset(self) -> None:
        self.hits.clear()


limiter = RateLimiter()
