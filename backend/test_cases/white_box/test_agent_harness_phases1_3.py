"""Regression tests for AI Agent Harness Upgrades (Phases 1, 2, and 3)."""
import json
from types import SimpleNamespace
from unittest.mock import AsyncMock, MagicMock, patch

import pytest
from langchain_core.messages import AIMessage, AIMessageChunk, HumanMessage, SystemMessage, ToolMessage

from app.schemas.agent import AgentRequest
from app.services.agent_service import (
    AGENT_SYSTEM_PROMPT,
    AgentService,
    _ThinkStreamFilter,
    create_workspace_tools,
)
from app.services.context_manager import ContextManager
from app.services.harness_context import (
    DoomLoopDetector,
    compact_in_flight_messages,
    format_instructions_block,
    load_workspace_instructions,
    parse_skill_frontmatter,
    prune_stale_tool_messages,
)
from app.services.harness_patcher import (
    PatchError,
    apply_edits_to_text,
    format_head_tail_output,
    format_paginated_file,
)
from app.services.redis_memory import RedisMemory


# ─────────────────────────────────────────────────────────────────────────────
# Phase 1: Prompt Hygiene, Streaming, Routing/Failover & Doom-Loop
# ─────────────────────────────────────────────────────────────────────────────


def test_system_prompt_is_static_and_uses_12_clean_tools():
    assert "Available Tools" not in AGENT_SYSTEM_PROMPT  # cleaned section header
    assert "Workspace Tools (12 tools)" in AGENT_SYSTEM_PROMPT
    assert "apply_patch" in AGENT_SYSTEM_PROMPT
    assert "semantic_search" in AGENT_SYSTEM_PROMPT
    assert "write_file with COMPLETE file contents" not in AGENT_SYSTEM_PROMPT


def test_think_stream_filter_strips_cross_chunk_think_tags():
    f = _ThinkStreamFilter()
    chunks = ["<thi", "nk>secret ", "reasoning</th", "ink>Hello ", "world!"]
    out = "".join(f.feed(c) for c in chunks) + f.flush()
    assert out == "Hello world!"


def test_auto_routing_no_longer_downgrades_to_qwen_above_1500_tokens(monkeypatch):
    monkeypatch.setenv("GEMINI_API_KEY", "fake-gemini-key")
    monkeypatch.setenv("GROQ_API_KEY", "")
    monkeypatch.setenv("OPENROUTER_API_KEY", "")

    mock_gemini = MagicMock()
    monkeypatch.setattr(
        "app.services.gemini_service.get_gemini_langchain_model",
        lambda provider_key="gemini", context_size=0: mock_gemini,
    )
    monkeypatch.setattr(
        AgentService,
        "_ollama_reachable",
        staticmethod(lambda timeout=0.75: pytest.fail("Ollama should not be probed when cloud provider is ready")),
    )

    svc = AgentService(db=MagicMock())
    llm, chosen = svc._get_llm("auto", context_size=12_000)
    assert llm is mock_gemini
    assert chosen == "gemini"


def test_doom_loop_detector_allows_recheck_after_mutation_and_blocks_runaway_repeats():
    detector = DoomLoopDetector(max_consecutive_identical=2, max_stale_repeats=3, max_identical_errors=3)

    # First & second identical reads are allowed; third consecutive is blocked
    assert detector.check_before_call("read_file", {"path": "a.py"}) is None
    assert detector.check_before_call("read_file", {"path": "a.py"}) is None
    blocked = detector.check_before_call("read_file", {"path": "a.py"})
    assert blocked is not None and "Doom-loop guard" in blocked

    # A mutating tool clears stale read counters cleanly
    assert detector.check_before_call("apply_patch", {"path": "a.py", "old_text": "1", "new_text": "2"}) is None
    detector.record_result("apply_patch", "Patched", is_mutating=True)
    assert detector.check_before_call("read_file", {"path": "a.py"}) is None

    # Repeated identical tool errors emit strategy-change nudge at threshold
    assert detector.record_result("run_tests", "[Exit code: 1]\nAssertionError", is_mutating=False) is None
    assert detector.record_result("run_tests", "[Exit code: 1]\nAssertionError", is_mutating=False) is None
    nudge = detector.record_result("run_tests", "[Exit code: 1]\nAssertionError", is_mutating=False)
    assert nudge is not None and "failed 3 times" in nudge


@pytest.mark.asyncio
async def test_stream_agent_streams_real_astream_chunks_and_suppresses_tool_preambles(db, test_user, test_workspace):
    ws_svc = MagicMock()
    ws_svc.get_workspace = AsyncMock(return_value=test_workspace)
    ws_svc.read_file = AsyncMock(return_value={"content": "print('hi')"})

    class StreamingBoundLLM:
        def __init__(self):
            self.call_num = 0

        async def astream(self, _messages):
            self.call_num += 1
            if self.call_num == 1:
                # Preamble + tool call chunk: preamble should NOT be leaked as token events
                yield AIMessageChunk(content="Let me check ")
                yield AIMessageChunk(
                    content="",
                    tool_call_chunks=[{"name": "read_file", "args": '{"path": "app.py"}', "id": "t1", "index": 0}],
                )
            else:
                # Streamed final response > lookahead window should emit incrementally
                long_part1 = "Here is the detailed analysis of `app.py` after reading its source lines carefully: " + ("x" * 70)
                long_part2 = " Everything looks clean."
                yield AIMessageChunk(content=long_part1)
                yield AIMessageChunk(content=long_part2)

    class FakeLLM:
        def bind_tools(self, _tools):
            return StreamingBoundLLM()

    with patch("app.services.workspace_service.docker.from_env", return_value=MagicMock()):
        agent = AgentService(db)
    agent.workspace_service = ws_svc

    with patch.object(agent, "_get_llm", return_value=(FakeLLM(), "fake-stream")), patch(
        "app.services.agent_service.load_workspace_instructions", new=AsyncMock(return_value="")
    ):
        events = [ev async for ev in agent.stream_agent(test_workspace.id, test_user.id, "inspect app.py", provider="gemini")]

    token_chunks = [ev["content"] for ev in events if ev["type"] == "token"]
    assert len(token_chunks) >= 2
    full_streamed = "".join(token_chunks)
    assert "Let me check" not in full_streamed
    assert "Here is the detailed analysis" in full_streamed
    assert "Everything looks clean." in full_streamed


@pytest.mark.asyncio
async def test_auto_provider_failover_on_429_rate_limit(db, test_user, test_workspace):
    class FailingLLM:
        def bind_tools(self, _tools):
            async def ainvoke(_msgs):
                raise RuntimeError("HTTP 429 rate limit exceeded")

            return SimpleNamespace(ainvoke=ainvoke)

    class HealthyFallbackLLM:
        def bind_tools(self, _tools):
            async def ainvoke(_msgs):
                return AIMessage(content="Recovered via fallback provider.", tool_calls=[])

            return SimpleNamespace(ainvoke=ainvoke)

    with patch("app.services.workspace_service.docker.from_env", return_value=MagicMock()):
        agent = AgentService(db)
    agent.workspace_service = MagicMock()
    agent.workspace_service.get_workspace = AsyncMock(return_value=test_workspace)

    with patch.object(agent, "_get_llm", return_value=(FailingLLM(), "gemini")), patch.object(
        agent, "_next_fallback_llm", return_value=(HealthyFallbackLLM(), "groq-gpt-oss-120b")
    ), patch("app.services.agent_service.load_workspace_instructions", new=AsyncMock(return_value="")):
        events = [ev async for ev in agent.stream_agent(test_workspace.id, test_user.id, "explain code", provider="auto")]

    statuses = [ev["status"] for ev in events if ev["type"] == "status"]
    done = [ev for ev in events if ev["type"] == "done"]
    assert any("groq-gpt-oss-120b" in s for s in statuses)
    assert done and done[0]["model_used"] == "groq-gpt-oss-120b"
    assert any(ev["type"] == "token" and "Recovered via fallback provider." in ev["content"] for ev in events)


# ─────────────────────────────────────────────────────────────────────────────
# Phase 2: ACI Consolidation, apply_patch, Pagination, Spooling & RAG Bridge
# ─────────────────────────────────────────────────────────────────────────────


def test_read_file_pagination_never_drops_tail_silently():
    lines = [f"line_{i}" for i in range(1, 601)]
    content = "\n".join(lines)

    page1 = format_paginated_file("big.py", content)
    assert "lines 1-250 of 600" in page1
    assert "offset=251" in page1

    page2 = format_paginated_file("big.py", content, offset=590, limit=20)
    assert "lines 590-600 of 600" in page2
    assert "600: line_600" in page2
    assert "[Truncated:" not in page2


def test_apply_patch_multi_hunk_search_replace_crlf_and_atomic_errors():
    src = "def alpha():\r\n    return 1\r\n\r\ndef beta():\r\n    return 2\r\n"
    updated, count = apply_edits_to_text(
        path="demo.py",
        content=src,
        edits=[
            {"old_text": "def alpha():\n    return 1", "new_text": "def alpha():\n    return 10"},
            {"old_text": "def beta():\n    return 2", "new_text": "def beta():\n    return 20"},
        ],
    )
    assert count == 2
    assert "return 10" in updated and "return 20" in updated

    # SEARCH/REPLACE block format
    updated2, count2 = apply_edits_to_text(
        path="demo.py",
        content="a = 1\nb = 2\n",
        patch="<<<<<<< SEARCH\nb = 2\n=======\nb = 99\n>>>>>>> REPLACE",
    )
    assert count2 == 1
    assert "b = 99" in updated2

    # Missing block provides line hint and raises PatchError before partial writes
    with pytest.raises(PatchError, match="Closest match near line"):
        apply_edits_to_text(
            path="demo.py",
            content="def compute_total(items):\n    return sum(items)\n",
            edits=[{"old_text": "def compute_total(wrong_arg):\n    return 0", "new_text": "x"}],
        )


@pytest.mark.asyncio
async def test_run_command_spools_oversized_output_and_preserves_tail_traceback(monkeypatch):
    service = MagicMock()
    service.get_workspace = AsyncMock(return_value=SimpleNamespace(container_id="c123"))
    tools = {t.name: t for t in create_workspace_tools(service, 1, 1)}

    big_stdout = ("INFO setup...\n" * 400) + "Traceback (most recent call last):\n  File app.py:99\nAssertionError: boom\n"
    captured_cmds: list[str] = []

    class FakeProc:
        def __init__(self, out: bytes, rc: int = 0):
            self._out = out
            self.returncode = rc

        async def communicate(self):
            return self._out, b""

    async def fake_exec(*args, **kwargs):
        cmd = args[5]
        captured_cmds.append(cmd)
        if ".ica/artifacts/" in cmd:
            return FakeProc(b"", rc=0)
        return FakeProc(big_stdout.encode("utf-8"), rc=1)

    monkeypatch.setattr("app.services.agent_service.asyncio.create_subprocess_exec", fake_exec)

    res = await tools["run_command"].ainvoke({"command": "pytest"})
    assert "AssertionError: boom" in res  # tail preserved
    assert "[Exit code: 1]" in res
    assert ".ica/artifacts/cmd_" in res
    assert any("mkdir -p /workspace/.ica/artifacts" in c for c in captured_cmds)


@pytest.mark.asyncio
async def test_semantic_search_tool_uses_rag_when_repo_linked():
    ws = SimpleNamespace(container_id="c1", repo_id=42)
    service = MagicMock()
    service.get_workspace = AsyncMock(return_value=ws)

    rag_svc = MagicMock()
    rag_svc.search = AsyncMock(
        return_value=[
            SimpleNamespace(
                file_path="backend/app/auth.py",
                score=0.91,
                chunk=SimpleNamespace(start_line=10, end_line=25, content="def login(): pass"),
            )
        ]
    )

    tools = {t.name: t for t in create_workspace_tools(service, 1, 9, rag_service=rag_svc)}
    out = await tools["semantic_search"].ainvoke({"query": "authentication login", "top_k": 3})

    rag_svc.search.assert_awaited_once_with(
        query="authentication login", top_k=3, repository_id=42, owner_id=9
    )
    assert "backend/app/auth.py" in out
    assert "def login(): pass" in out


# ─────────────────────────────────────────────────────────────────────────────
# Phase 3: Prompt Cap, AGENTS.md/SKILL.md & Two-Stage Compaction
# ─────────────────────────────────────────────────────────────────────────────


def test_agent_request_accepts_large_prompts_up_to_32000_chars():
    long_prompt = "trace line\n" * 1500  # ~16,500 chars (> old 4000 limit)
    req = AgentRequest(workspace_id=1, prompt=long_prompt, provider="auto")
    assert len(req.prompt) == len(long_prompt)


@pytest.mark.asyncio
async def test_load_workspace_instructions_parses_agents_and_skills(monkeypatch):
    fake_output = (
        "===AGENTS:AGENTS.md===\n"
        "Run tests with pytest -q.\n"
        "===SKILL:.ica/skills/deploy/SKILL.md===\n"
        "---\n"
        "name: deploy-app\n"
        "description: Deploy containers safely\n"
        "---\n"
        "# Instructions\n"
    ).encode("utf-8")

    class FakeProc:
        returncode = 0

        async def communicate(self):
            return fake_output, b""

    monkeypatch.setattr("app.services.harness_context.asyncio.create_subprocess_exec", AsyncMock(return_value=FakeProc()))

    block = await load_workspace_instructions("container_xyz", focus_paths=["src/index.ts"])
    assert "Project Instructions (`AGENTS.md`)" in block
    assert "Run tests with pytest -q." in block
    assert "deploy-app" in block
    assert "Deploy containers safely" in block

    parsed = parse_skill_frontmatter(".ica/skills/my-skill/SKILL.md", "---\nname: s1\ndescription: d1\n---\nbody")
    assert parsed == {"name": "s1", "description": "d1", "path": ".ica/skills/my-skill/SKILL.md"}
    assert format_instructions_block([], []) == ""


@pytest.mark.asyncio
async def test_context_manager_compacts_instead_of_dropping_and_two_stage_compaction_keeps_errors():
    assert RedisMemory.MAX_MESSAGES >= 60

    redis_mem = MagicMock()
    msgs = [
        {"role": "user", "content": "Fix auth CORS bug " + ("a" * 800), "metadata": {}},
        {"role": "tool_summary", "content": "run_tests(pytest) → [Exit code: 1] KeyError: 'CORS'", "metadata": {}},
        {"role": "assistant", "content": "Investigating middleware " + ("b" * 800), "metadata": {}},
        {"role": "user", "content": "Now update server/index.js", "metadata": {}},
    ]
    redis_mem.get_messages = AsyncMock(return_value=msgs)
    mgr = ContextManager(redis_mem, MagicMock())

    compacted = await mgr.get_context_messages(1, token_budget=250)
    assert compacted[0]["role"] == "compaction_summary"
    assert "Prior session checkpoint" in compacted[0]["content"]
    assert "CORS" in compacted[0]["content"]

    # Stage 1 prunes large old read_file while retaining error observations intact
    in_flight = [
        SystemMessage(content="sys"),
        HumanMessage(content="fix it"),
        AIMessage(content="", tool_calls=[{"name": "read_file", "args": {"path": "big.ts"}, "id": "1"}]),
        ToolMessage(content="L1: " + ("x" * 1200), name="read_file", tool_call_id="1"),
        AIMessage(content="", tool_calls=[{"name": "run_tests", "args": {"command": "pytest"}, "id": "2"}]),
        ToolMessage(content="[Exit code: 1]\nTraceback:\n" + ("err " * 200), name="run_tests", tool_call_id="2"),
        HumanMessage(content="please retry"),
    ]
    pruned = prune_stale_tool_messages(in_flight, keep_recent=2, prune_threshold_chars=500)
    assert "Compacted earlier read_file observation" in pruned[3].content
    assert "Traceback:" in pruned[5].content  # error preserved

    # Stage 2 fallback summary preserves ToolMessage pairs cleanly without orphaning
    final_msgs, did_compact = await compact_in_flight_messages(
        in_flight, token_budget=150, llm=None, instructions_block="AGENTS rule: keep types strict"
    )
    assert did_compact is True
    assert isinstance(final_msgs[0], SystemMessage)
    assert any("AGENTS rule: keep types strict" in str(m.content) for m in final_msgs)
    # Never start tail on an orphaned ToolMessage
    assert not isinstance(final_msgs[2], ToolMessage)


def test_format_head_tail_output_preserves_head_and_tail():
    raw = "START-" + ("M" * 4000) + "-END_TRACEBACK"
    out = format_head_tail_output(raw, artifact_path=".ica/artifacts/cmd_123.log", max_chars=500, head_chars=100, tail_chars=120)
    assert out.startswith("START-")
    assert out.endswith("-END_TRACEBACK")
    assert ".ica/artifacts/cmd_123.log" in out


@pytest.mark.asyncio
async def test_plan_actions_uses_unified_loop_and_records_apply_patch_actions(db, test_user, test_workspace):
    ws_svc = MagicMock()
    ws_svc.get_workspace = AsyncMock(return_value=test_workspace)
    ws_svc.read_file = AsyncMock(return_value={"content": "x = 1\n"})
    ws_svc.write_file = AsyncMock(return_value={"status": "written"})

    class BoundLLM:
        def __init__(self):
            self.step = 0

        async def ainvoke(self, _messages):
            self.step += 1
            if self.step == 1:
                return AIMessage(
                    content="",
                    tool_calls=[
                        {
                            "name": "apply_patch",
                            "args": {"path": "cfg.py", "edits": [{"old_text": "x = 1", "new_text": "x = 2"}]},
                            "id": "p1",
                        }
                    ],
                )
            return AIMessage(content="Updated `cfg.py` cleanly.", tool_calls=[])

    class FakeLLM:
        def bind_tools(self, _tools):
            return BoundLLM()

    with patch("app.services.workspace_service.docker.from_env", return_value=MagicMock()):
        agent = AgentService(db)
    agent.workspace_service = ws_svc

    with patch.object(agent, "_get_llm", return_value=(FakeLLM(), "gemini")), patch(
        "app.services.agent_service.load_workspace_instructions", new=AsyncMock(return_value="")
    ):
        resp = await agent.plan_actions(test_workspace.id, test_user.id, "bump x to 2", provider="gemini")

    assert "Updated `cfg.py` cleanly." in resp.explanation
    assert len(resp.actions) == 1
    assert resp.actions[0].type == "file_edit"
    assert resp.actions[0].path == "cfg.py"


@pytest.mark.asyncio
async def test_agent_stream_endpoint_accepts_large_prompt_and_emits_sse_events(
    client, db, test_user, test_workspace, auth_token, monkeypatch
):
    monkeypatch.setattr("app.core.rate_limit.RateLimiter.check", lambda self, key, limit, window: (True, 0))

    async def fake_stream(
        self,
        workspace_id,
        user_id,
        prompt,
        file_paths=None,
        provider="auto",
        conversation_id=None,
        approval_mode="interactive",
    ):
        yield {"type": "status", "status": "thinking", "model": "gemini"}
        yield {"type": "token", "content": f"len={len(prompt)}"}
        yield {
            "type": "done",
            "model_used": "gemini",
            "context_tokens_approx": 1200,
            "actions": [],
            "conversation_id": 1,
        }

    monkeypatch.setattr("app.services.agent_service.AgentService.stream_agent", fake_stream)
    monkeypatch.setattr("app.services.log_service.LogService.log", AsyncMock())

    big_prompt = "log line\n" * 800  # ~7,200 chars (> old 4000 limit)
    async with client.stream(
        "POST",
        "/api/v1/agent/stream",
        headers={"Authorization": f"Bearer {auth_token}"},
        json={"workspace_id": test_workspace.id, "prompt": big_prompt, "provider": "auto"},
    ) as resp:
        assert resp.status_code == 200
        body = "".join([chunk async for chunk in resp.aiter_text()])

    assert f"len={len(big_prompt)}" in body
    assert '"type": "done"' in body


