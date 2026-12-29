"""AI analyst HTTP API: POST /api/assistant/chat, GET /api/assistant/status.

Modes: `llm` (Claude with read-only tools, when ANTHROPIC key configured and healthy) or `rules` (deterministic analyst). The response always says which one answered
and why a fallback happened; it never pretends a rules-based answer came from an LLM.
"""
from __future__ import annotations

import re
from typing import Literal

from fastapi import APIRouter, Depends, Request
from pydantic import BaseModel, Field
from sqlalchemy.ext.asyncio import AsyncSession

from ..api.deps import Principal, client_ip, csrf_guard, require
from ..api.state import get_engine, get_models
from ..core.config import Settings, get_settings
from ..core.logging import get_logger
from ..core.permissions import can
from ..core.ratelimit import limiter
from ..db.session import get_session
from ..services.common import audit
from ..services.engine import Engine
from ..services.inference import ModelService
from . import fallback
from .llm import REASON_TEXT, LLMUnavailable, budget, check_citations, configured, run_llm
from .tools import TOOLS, ToolContext

log = get_logger("assistant.api")
router = APIRouter(prefix="/api/assistant", tags=["assistant"])

DISCLOSURE = ("AI analyst answers are generated from simulated platform data and public-dataset models. The analyst is read-only, cannot take actions, and may be wrong: "
              "verify before acting. Facts cite their source; hypotheses are labelled and not confirmed.")
LLM_PRIVACY = "In LLM mode your question and the tool results it needs (simulated telemetry, incident and event text, documentation excerpts) are sent to Anthropic's API. Your name and email are not sent."


class Turn(BaseModel):
    role: Literal["user", "assistant"]
    content: str = Field(max_length=4000)


class ChatIn(BaseModel):
    message: str = Field(min_length=1, max_length=2000)
    history: list[Turn] = Field(default_factory=list, max_length=20)
    page: str | None = Field(None, max_length=200, pattern=r"^/[A-Za-z0-9_\-./?=&%#]*$")


def _history(turns: list[Turn]) -> list[dict[str, str]]:
    """Last 10 text turns, starting with a user turn, strictly text (no tool/thinking blocks ever come from the client)."""
    out = [{"role": t.role, "content": t.content} for t in turns[-10:] if t.content.strip()]
    while out and out[0]["role"] != "user":
        out.pop(0)
    return out


def suggestions(role: str) -> list[str]:
    s = ["What is the overall status of the factory?", "Which machines need attention?", "How does the correlation engine decide a verdict?"]
    if can(role, "read:incident_summary"):
        s.insert(1, "What incidents are open right now?")
    if can(role, "read:incidents"):
        s.append("Explain the highest-risk incident and what I should check first.")
    if can(role, "read:security"):
        s.append("Summarise security events in the last hour.")
    if can(role, "read:models"):
        s.append("How are the models performing? Is there any drift?")
    return s


@router.get("/status")
async def status(user: Principal = Depends(require("read:ops")), cfg: Settings = Depends(get_settings)):
    llm_ok = configured(cfg) and not budget.exhausted(cfg.assistant_daily_token_budget)
    return {"mode": "llm" if llm_ok else "rules", "llm_configured": configured(cfg), "model": cfg.anthropic_model if llm_ok else None,
            "reason": None if llm_ok else REASON_TEXT["budget_exhausted" if configured(cfg) else "no_api_key"],
            "tools": [t.name for t in TOOLS.values() if can(user.role, t.perm)], "suggestions": suggestions(user.role), "disclosure": DISCLOSURE, "privacy": LLM_PRIVACY if llm_ok else None}


@router.post("/chat", dependencies=[Depends(csrf_guard)])
async def chat(body: ChatIn, request: Request, user: Principal = Depends(require("read:ops")), session: AsyncSession = Depends(get_session), eng: Engine = Depends(get_engine),
               models: ModelService = Depends(get_models), cfg: Settings = Depends(get_settings)):
    ip = client_ip(request)
    limiter.check(f"assistant:{user.id}:{ip}", cfg.assistant_rate_limit, 300, "assistant requests")
    message = body.message.strip()
    history = _history(body.history)
    ctx = ToolContext(user, session, eng, models)
    mode, model_name, notice, reason, usage, intent, text = "llm", cfg.anthropic_model, None, None, None, None, ""
    try:
        res = await run_llm(ctx, cfg, message, history, body.page)
        text, cited, bad = check_citations(res.text, ctx.sources.ids())
        usage = {"input_tokens": res.input_tokens, "output_tokens": res.output_tokens, "tool_rounds": res.steps}
        if res.notes:
            notice = " ".join(res.notes)
    except LLMUnavailable as e:
        reason, mode, model_name, bad = e.reason, "rules", "rules-based analyst (not an LLM)", 0
        if e.detail or e.reason not in ("no_api_key",):
            log.warning("assistant fell back to rules", reason=e.reason, detail=e.detail)
        notice = REASON_TEXT.get(e.reason, "The LLM was unavailable, so this answer was produced by the built-in rules-based analyst.")
        ctx = ToolContext(user, session, eng, models)          # fresh sources/tool log: numbering and citations belong to the answer actually returned
        text, intent = await fallback.answer(ctx, message, body.page)
        cited = [i for i in dict.fromkeys(re.findall(r"\[(S\d+)\]", text)) if i in ctx.sources.ids()]
    sources = [{"id": s.id, "kind": s.kind, "ref": s.ref, "title": s.title, "link": s.link, "origin": s.origin, "cited": s.id in cited} for s in ctx.sources.all()]
    grounded = bool(ctx.sources.all())
    await audit(session, "assistant_query", user=user, resource_type="assistant", ip=ip, detail={"mode": mode, "fallback_reason": reason, "intent": intent, "tools": [u["name"] for u in ctx.used],
                                                                                              "question": message[:200], "n_sources": len(sources)})
    await session.commit()
    return {"mode": mode, "model": model_name, "answer": text, "sources": sources, "tools_used": ctx.used, "grounded": grounded, "notice": notice, "fallback_reason": reason,
            "invalid_citations_removed": bad, "usage": usage, "disclosure": DISCLOSURE, "privacy": LLM_PRIVACY if mode == "llm" else None}
