from __future__ import annotations

import asyncio
import json

from fastapi import APIRouter, WebSocket, WebSocketDisconnect

from ..core import metrics as M
from ..core.config import get_settings
from ..core.permissions import perms

router = APIRouter()


@router.websocket("/ws")
async def ws(websocket: WebSocket, token: str = ""):
    app = websocket.app
    cfg = get_settings()
    origin = websocket.headers.get("origin")
    allowed = {o.strip() for o in cfg.cors_origins.split(",") if o.strip()}
    if origin and origin not in allowed and cfg.env == "production":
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
