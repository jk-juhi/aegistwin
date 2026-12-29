from __future__ import annotations

import asyncio
import json
from urllib.parse import urlsplit

from fastapi import APIRouter, WebSocket, WebSocketDisconnect

from ..core import metrics as M
from ..core.config import get_settings
from ..core.permissions import perms

router = APIRouter()


def origin_allowed(origin: str | None, host: str | None, allowed: set[str]) -> bool:
    """Cross-site WebSocket hijacking guard. A browser always sends Origin; accept it when it is configured explicitly
    or is the same origin as the page that was served (its host equals the request's Host header, which a cross-site
    page cannot change). The same-origin rule keeps the app working behind a proxy or tunnel whose public hostname
    changes, without opening the socket to other sites."""
    if not origin or origin in allowed:
        return True
    try:
        o = urlsplit(origin)
    except ValueError:
        return False
    return bool(host) and o.scheme in ("http", "https") and o.netloc.lower() == host.strip().lower()


@router.websocket("/ws")
async def ws(websocket: WebSocket, token: str = ""):
    app = websocket.app
    cfg = get_settings()
    origin = websocket.headers.get("origin")
    allowed = {o.strip() for o in cfg.cors_origins.split(",") if o.strip()}
    if cfg.env == "production" and not origin_allowed(origin, websocket.headers.get("host"), allowed):
        await websocket.close(code=4403)
        return
    user = app.state.hub.redeem(token)
    if not user:
        await websocket.close(code=4401)
        return
    await websocket.accept()
    cid, q = app.state.hub.subscribe(user)
    M.WS_CLIENTS.set(app.state.hub.client_count)
    eng = app.state.engine
    try:
        await websocket.send_text(json.dumps({"type": "hello", "role": user["role"], "permissions": sorted(perms(user["role"])), "simulated": True, "tick": eng.tick_no}))

        async def reader():
            while True:
                await websocket.receive_text()  # ignore client messages; detects disconnect

        rt = asyncio.create_task(reader())
        while True:
            get = asyncio.create_task(q.get())
            done, _ = await asyncio.wait({get, rt}, return_when=asyncio.FIRST_COMPLETED, timeout=30)
            if rt in done:
                get.cancel()
                break
            if get in done:
                await websocket.send_text(json.dumps(get.result(), default=str))
            else:
                get.cancel()
                await websocket.send_text('{"type":"ping"}')
    except WebSocketDisconnect:
        pass
    except Exception:
        pass
    finally:
        app.state.hub.unsubscribe(cid)
        M.WS_CLIENTS.set(app.state.hub.client_count)
