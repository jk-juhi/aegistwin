"""AI analyst: Claude tool-use loop (scripted fake, no network), RBAC on tools, citation checking, retrieval permissions, entity extraction.

The real Anthropic API is never called: `llm._create` is replaced by a scripted fake that records each request, so we can assert the
request shape (tool_choice, effort, echoed assistant content, one user message with all tool_results) and every stop_reason branch."""
from __future__ import annotations

from types import SimpleNamespace

import anthropic
import pytest

from aegistwin.api.deps import Principal
from aegistwin.assistant import fallback, llm
from aegistwin.assistant import knowledge as K
from aegistwin.assistant.tools import TOOLS, ToolContext, render_result, run_tool, tool_defs
from aegistwin.core.config import Settings
from aegistwin.core.permissions import perms


# ------------------------------------------------------------------------------------------------------------------ helpers
def cfg(**kw) -> Settings:
    return Settings(anthropic_api_key=kw.pop("key", "test-key-not-real"), env="test", **kw)


def user(role: str) -> Principal:
    return Principal(id=f"u-{role}", email=f"{role}@example.test", name=role, role=role, is_demo=False)


def ctx(role: str = "analyst") -> ToolContext:
    return ToolContext(user(role), session=None, engine=None, models=None)  # type: ignore[arg-type]


def msg(stop, blocks, usage=(100, 20), stop_details=None):
    return SimpleNamespace(stop_reason=stop, content=blocks, model="claude-sonnet-5-6", stop_details=stop_details,
                           usage=SimpleNamespace(input_tokens=usage[0], output_tokens=usage[1], cache_read_input_tokens=0, cache_creation_input_tokens=0))


def tool_use(i, name, inp):
    return SimpleNamespace(type="tool_use", id=i, name=name, input=inp)


def text(t):
    return SimpleNamespace(type="text", text=t)


def thinking():
    return SimpleNamespace(type="thinking", thinking="", signature="sig-123")


@pytest.fixture(autouse=True)
def _fresh_budget():
    llm.budget.used = 0
    yield
    llm.budget.used = 0


def script(monkeypatch, responses):
    calls = []
    it = iter(responses)

    async def fake_create(client, cfg_, **kw):
        calls.append({**kw, "messages": list(kw["messages"])})
        r = next(it)
        if isinstance(r, Exception):
            raise r
        return r

    monkeypatch.setattr(llm, "_create", fake_create)
    return calls


# ------------------------------------------------------------------------------------------------------------------ the loop
async def test_tool_round_trip_request_shape(monkeypatch):
    c = ctx("analyst")
    first = msg("tool_use", [thinking(), tool_use("tu1", "search_knowledge", {"query": "alarm rule persistence", "scope": "docs"}), tool_use("tu2", "get_incident", {"incident_id": "bad id!"})])
    calls = script(monkeypatch, [first, msg("end_turn", [text("The alarm needs 3 of 5 anomalous ticks [S1].")])])
    res = await llm.run_llm(c, cfg(), "How does the alarm rule work?", [{"role": "user", "content": "hi"}, {"role": "assistant", "content": "hello"}], "/app/dashboard")

    assert res.text.startswith("The alarm needs 3 of 5") and res.steps == 2 and res.stop_reason == "end_turn"
    k0 = calls[0]
    assert k0["model"] == "claude-sonnet-5-6" and k0["output_config"] == {"effort": "medium"}
    assert "thinking" not in k0 and "temperature" not in k0 and "tool_choice" not in k0     # thinking always on, no sampling params, no forced tool_choice
    assert {t["name"] for t in k0["tools"]} == {t["name"] for t in tool_defs("analyst")}
    assert "analyst" in k0["system"] and k0["messages"][-1]["role"] == "user" and "/app/dashboard" in k0["messages"][-1]["content"]
    # second request: assistant content echoed UNCHANGED (thinking block included), then ONE user message with BOTH tool_results
    m = calls[1]["messages"]
    assert m[-2] == {"role": "assistant", "content": first.content}
    assert m[-1]["role"] == "user" and [b["tool_use_id"] for b in m[-1]["content"]] == ["tu1", "tu2"]
    assert all(b["type"] == "tool_result" for b in m[-1]["content"])
    assert "is_error" not in m[-1]["content"][0] and m[-1]["content"][1].get("is_error") is True      # invalid id -> error result the model can read, not an exception
    assert any(u["name"] == "search_knowledge" and u["ok"] for u in c.used) and any(u["name"] == "get_incident" and not u["ok"] for u in c.used)
    assert res.input_tokens == 200 and res.output_tokens == 40 and llm.budget.used == 240


async def test_refusal_and_schema_failure_fall_back(monkeypatch):
    script(monkeypatch, [msg("refusal", [], stop_details=SimpleNamespace(category="cyber"))])
    with pytest.raises(llm.LLMUnavailable) as e:
        await llm.run_llm(ctx(), cfg(), "q", [], None)
    assert e.value.reason == "refused" and e.value.detail == "category=cyber"
    script(monkeypatch, [msg("schema_enforcement_failed", [text("{broken")])])
    with pytest.raises(llm.LLMUnavailable) as e2:
        await llm.run_llm(ctx(), cfg(), "q", [], None)
    assert e2.value.reason == "bad_response"


async def test_no_key_and_budget_exhausted_never_call_the_api(monkeypatch):
    calls = script(monkeypatch, [])
    with pytest.raises(llm.LLMUnavailable) as e:
        await llm.run_llm(ctx(), Settings(anthropic_api_key=None, env="test"), "q", [], None)
    assert e.value.reason == "no_api_key"
    llm.budget.used = 10_000_000
    with pytest.raises(llm.LLMUnavailable) as e2:
        await llm.run_llm(ctx(), cfg(), "q", [], None)
    assert e2.value.reason == "budget_exhausted" and calls == []


async def test_endless_tool_use_is_cut_off_with_tool_choice_none(monkeypatch):
    loop = [msg("tool_use", [tool_use(f"t{i}", "search_knowledge", {"query": "health index", "scope": "docs"})]) for i in range(llm.MAX_STEPS)]
    calls = script(monkeypatch, loop)
    with pytest.raises(llm.LLMUnavailable) as e:
        await llm.run_llm(ctx(), cfg(), "q", [], None)
    assert e.value.reason == "too_many_steps"
    assert calls[-1].get("tool_choice") == {"type": "none"} and all("tool_choice" not in c for c in calls[:-1])


async def test_max_tokens_returns_partial_text_with_note(monkeypatch):
    script(monkeypatch, [msg("max_tokens", [text("Partial answer")])])
    res = await llm.run_llm(ctx(), cfg(), "q", [], None)
    assert res.text == "Partial answer" and res.notes


async def test_empty_text_is_not_an_answer(monkeypatch):
    script(monkeypatch, [msg("end_turn", [thinking()])])
    with pytest.raises(llm.LLMUnavailable) as e:
        await llm.run_llm(ctx(), cfg(), "q", [], None)
    assert e.value.reason == "bad_response"


@pytest.mark.parametrize("make,reason", [
    (lambda h, req: anthropic.APITimeoutError(request=req), "timeout"),
    (lambda h, req: anthropic.APIConnectionError(request=req), "network"),
    (lambda h, req: anthropic.RateLimitError("slow down", response=h(429, req), body=None), "rate_limited"),
    (lambda h, req: anthropic.AuthenticationError("bad key", response=h(401, req), body=None), "auth_error"),
    (lambda h, req: anthropic.InternalServerError("boom", response=h(500, req), body=None), "provider_error"),
])
async def test_api_errors_map_to_user_safe_reasons(monkeypatch, make, reason):
    import httpx2 as httpx_  # anthropic >= 1.0 is built on httpx2
    req = httpx_.Request("POST", "https://api.anthropic.com/v1/messages")
    script(monkeypatch, [make(lambda code, r: httpx_.Response(code, request=r), req)])
    with pytest.raises(llm.LLMUnavailable) as e:
        await llm.run_llm(ctx(), cfg(), "q", [], None)
    assert e.value.reason == reason and "test-key" not in str(e.value) and reason in llm.REASON_TEXT


# ------------------------------------------------------------------------------------------------------------------ tools / RBAC
def test_tool_visibility_follows_the_permission_matrix():
    names = {r: {t["name"] for t in tool_defs(r)} for r in ("viewer", "engineer", "analyst", "admin")}
    assert "get_incident" not in names["viewer"] and "search_security_events" not in names["viewer"] and "get_model_status" not in names["viewer"]
    assert "get_incident" in names["engineer"] and "search_security_events" not in names["engineer"]
    assert names["analyst"] == names["admin"] == set(TOOLS)
    assert all(t["input_schema"]["additionalProperties"] is False for t in tool_defs("admin"))


async def test_forbidden_unknown_and_bad_args_are_error_results_not_exceptions():
    out, err = await run_tool(ctx("viewer"), "get_incident", {"incident_id": "INC-000001"})
    assert err and out["error"] == "forbidden"
    out, err = await run_tool(ctx("viewer"), "search_security_events", {})
    assert err and out["error"] == "forbidden"
    out, err = await run_tool(ctx("admin"), "delete_everything", {})
    assert err and "unknown tool" in out["error"]
    out, err = await run_tool(ctx("admin"), "get_asset", {"asset_id": "x; DROP TABLE users"})
    assert err and "identifier" in out["error"]
    out, err = await run_tool(ctx("admin"), "search_security_events", {"min_severity": "apocalyptic"})
    assert err and "must be one of" in out["error"]
    out, err = await run_tool(ctx("admin"), "get_overview", {})          # no DB/engine in this context -> internal failure must be contained
    assert err and "internal error" in out["error"]
    out, err = await run_tool(ctx("admin"), "get_asset", "not-a-dict")  # type: ignore[arg-type]
    assert err


async def test_knowledge_tool_registers_citable_sources_without_db():
    c = ctx("analyst")
    out, err = await run_tool(c, "search_knowledge", {"query": "R-CFG-001 PLC program change", "scope": "docs"})
    assert not err and out["hits"] and out["hits"][0]["source_id"] == "S1"
    assert c.sources.ids() == {h["source_id"] for h in out["hits"]}
    assert any(h["title"].startswith("Detection rule R-CFG-001") for h in out["hits"])


def test_render_result_is_size_capped():
    big = {"rows": ["x" * 100] * 500}
    s = render_result(big)
    assert len(s) <= 12500 and '"truncated": true' in s


# ------------------------------------------------------------------------------------------------------------------ citations
def test_unknown_citations_are_stripped_and_counted():
    t, cited, bad = llm.check_citations("Risk is high [S1]. Also [S9] and [S2, S7].", {"S1", "S2"})
    assert cited == ["S1", "S2"] and bad == 2 and "S9" not in t and "S7" not in t and "[S1]" in t and "[S2]" in t


# ------------------------------------------------------------------------------------------------------------------ retrieval + extraction
def test_retrieval_respects_permissions():
    idx = K.static_index()
    q = "R-CFG-001 PLC program change MITRE T0889"
    assert not any(d.kind in ("rules", "mitre") for d, _ in idx.search(q, perms("viewer"), k=6, min_score=0.0))
    assert any(d.id == "rules/R-CFG-001" for d, _ in idx.search(q, perms("analyst"), k=4))
    assert not any(d.kind == "model" for d, _ in idx.search("pdm failure risk model recall", perms("viewer"), k=6, min_score=0.0))
    assert any(d.kind == "model" for d, _ in idx.search("pdm failure risk model recall", perms("engineer"), k=4))


def test_incident_chunks_for_summary_only_roles_exclude_detail():
    inc = SimpleNamespace(id="INC-000001", title="t", status="open", severity="high", verdict="inconclusive", risk_score=50, primary_asset_id="CNC-01", summary="short",
                          report={"hypotheses": [{"statement": "SECRET-HYPOTHESIS"}], "recommended_actions": ["SECRET-ACTION"], "evidence": [{"label": "SECRET-EVIDENCE"}]})
    assert "SECRET" not in K.incident_docs([inc], detail=False)[0].text
    assert all(x in K.incident_docs([inc], detail=True)[0].text for x in ("SECRET-HYPOTHESIS", "SECRET-ACTION", "SECRET-EVIDENCE"))


@pytest.mark.parametrize("q,assets,incidents,unit", [
    ("Tell me about cnc 1 and OVEN-01", ["CNC-01", "OVEN-01"], [], None),
    ("any scans on sw core 1?", ["SW-CORE-01"], [], None),
    ("explain INC-12 please", [], ["INC-000012"], None),
    ("RUL for engine 5", [], [], 5),
    ("cnc 12", [], [], None),
])
def test_entity_extraction(q, assets, incidents, unit):
    e = fallback.extract(q, None)
    assert e.assets == assets and e.incidents == incidents and e.unit == unit


def test_page_context_resolves_deictic_references_only():
    assert fallback.extract("explain this incident", "/app/incidents/INC-000007").incidents == ["INC-000007"]
    assert fallback.extract("what is the weather", "/app/incidents/INC-000007").incidents == []
    assert fallback.extract("how is this machine doing", "/app/machines/CNC-02").assets == ["CNC-02"]
