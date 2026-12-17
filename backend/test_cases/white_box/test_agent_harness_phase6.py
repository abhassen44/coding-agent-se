"""Phase 6 verification tests: Durable Event-Stream Runtime, Incremental Redis+Postgres
Persistence, Resumable Streams, Server-Side Cancellation, TaskState & Controlled Context Resets."""
from __future__ import annotations

import asyncio
import json
from types import SimpleNamespace
from unittest.mock import AsyncMock, MagicMock, patch

import pytest
from langchain_core.messages import AIMessage, HumanMessage

from app.models.conversation import AgentEvent, AgentRun
from app.services.agent_service import AGENT_SYSTEM_PROMPT, AgentService
from app.services.conversation_service import ConversationService
from app.services.event_stream_service import run_manager
from app.services.redis_memory import RedisMemory
from app.services.task_state_service import (
    TaskState,
    format_task_state_block,
    load_task_state,
    save_task_state,
)


def _patch_fake_docker():
    return patch("app.services.workspace_service.docker.from_env", return_value=MagicMock())


class TestPhase6DurableEventStreamAndPersistence:
    @pytest.mark.asyncio
    async def test_incremental_persistence_survives_mid_run_crash(
        self, db, test_user, test_workspace
    ):
        """User prompt, completed tool steps, and AgentEvent rows persist immediately before a crash."""
        with _patch_fake_docker():
            agent = AgentService(db)

        class CrashAfterToolLLM:
            def __init__(self):
                self.calls = 0

            async def ainvoke(self, _messages):
                self.calls += 1
                if self.calls == 1:
                    return AIMessage(
                        content="",
                        tool_calls=[
                            {"name": "read_file", "args": {"path": "app.py"}, "id": "call_1"}
                        ],
                    )
                raise RuntimeError("Simulated mid-run LLM crash")

        class FakeBaseLLM:
            def __init__(self):
                self.bound = CrashAfterToolLLM()

            def bind_tools(self, _tools):
                return self.bound

        agent.workspace_service.read_file = AsyncMock(return_value={"content": "print('hello')"})

        with (
            patch.object(agent, "_get_llm", return_value=(FakeBaseLLM(), "gemini")),
            patch("app.services.agent_service.load_workspace_instructions", AsyncMock(return_value="")),
            patch("app.services.agent_service.load_workspace_policy", AsyncMock(return_value=MagicMock(tools={}, shell_allow_prefixes=[], shell_deny_patterns=[]))),
            patch("app.services.agent_service.load_workspace_repo_map", AsyncMock(return_value="")),
            patch("app.services.agent_service.load_task_state", AsyncMock(return_value=None)),
            patch("app.services.agent_service.save_task_state", AsyncMock(return_value=True)),
        ):
            events = [
                ev
                async for ev in agent.stream_agent(
                    test_workspace.id,
                    test_user.id,
                    "inspect app.py then crash",
                    file_paths=["app.py"],
                )
            ]

        assert len(events) >= 3
        run_id = events[0]["run_id"]
        assert all(ev.get("run_id") == run_id for ev in events)
        seqs = [ev["seq_id"] for ev in events]
        assert seqs == sorted(seqs) and len(set(seqs)) == len(seqs)
        assert any(ev["type"] == "tool_result" and ev["name"] == "read_file" for ev in events)
        assert events[-1]["type"] == "error"

        run = await run_manager.get_run(db, run_id)
        assert run is not None
        assert run.status == "error"
        assert run.last_seq == seqs[-1]

        replayed = await run_manager.list_events(db, run_id=run_id, after_seq=1)
        assert [ev["seq_id"] for ev in replayed] == seqs[1:]

        conv = await ConversationService(db).get_or_create_for_workspace(test_user.id, test_workspace.id)
        history = await ConversationService(db).get_history(conv.id)
        roles = [m.role for m in history]
        assert roles[0] == "user"
        assert "tool_summary" in roles
        assert roles[-1] == "assistant"

    @pytest.mark.asyncio
    async def test_redis_run_event_buffer_and_cancel_flag(self):
        """RedisMemory pushes sequenced run events, filters by after_seq, and tracks cancellation."""
        store: dict[str, list[str]] = {}
        kv: dict[str, str] = {}

        class FakePipe:
            def __init__(self):
                self.ops: list = []

            def rpush(self, key, val):
                self.ops.append(("rpush", key, val))
                return self

            def ltrim(self, key, start, end):
                self.ops.append(("ltrim", key, start, end))
                return self

            def expire(self, key, _ttl):
                self.ops.append(("expire", key))
                return self

            async def execute(self):
                for op in self.ops:
                    if op[0] == "rpush":
                        store.setdefault(op[1], []).append(op[2])
                    elif op[0] == "ltrim":
                        lst = store.get(op[1], [])
                        n = abs(int(op[2]))
                        store[op[1]] = lst[-n:]

        class FakeRedis:
            def pipeline(self):
                return FakePipe()

            async def lrange(self, key, _start, _end):
                return store.get(key, [])

            async def setex(self, key, _ttl, val):
                kv[key] = val

            async def get(self, key):
                return kv.get(key)

        rmem = RedisMemory()
        rmem._redis = FakeRedis()

        await rmem.push_run_event("r1", {"type": "status", "run_id": "r1", "seq_id": 1})
        await rmem.push_run_event("r1", {"type": "token", "run_id": "r1", "seq_id": 2, "content": "hi"})
        await rmem.push_run_event("r1", {"type": "done", "run_id": "r1", "seq_id": 3})

        tail = await rmem.get_run_events("r1", after_seq=1)
        assert [ev["seq_id"] for ev in tail] == [2, 3]

        assert await rmem.is_run_cancelled("r1") is False
        await rmem.set_run_cancelled("r1")
        assert await rmem.is_run_cancelled("r1") is True

    @pytest.mark.asyncio
    async def test_replay_endpoints_and_tenant_isolation(
        self, client, db, test_user, admin_user, test_workspace, auth_token, admin_token
    ):
        """Events, SSE stream replay, active-run lookup, and /stop enforce owner isolation."""
        conv = await ConversationService(db).get_or_create_for_workspace(test_user.id, test_workspace.id)
        run = await run_manager.create_run(
            db,
            run_id="run_iso_1",
            conversation_id=conv.id,
            user_id=test_user.id,
            workspace_id=test_workspace.id,
            prompt="build feature",
            model_used="gemini",
        )
        await run_manager.append_event(
            db,
            run_id=run.run_id,
            conversation_id=conv.id,
            event={"type": "status", "status": "thinking", "model": "gemini"},
            flush_now=True,
        )
        await run_manager.append_event(
            db,
            run_id=run.run_id,
            conversation_id=conv.id,
            event={"type": "token", "content": "part 1"},
            flush_now=True,
        )
        await run_manager.append_event(
            db,
            run_id=run.run_id,
            conversation_id=conv.id,
            event={"type": "done", "model_used": "gemini", "actions": []},
            flush_now=True,
        )
        await run_manager.update_run_status(db, run_id=run.run_id, status="completed")

        # Owner replays events after seq 1
        res = await client.get(
            "/api/v1/agent/runs/run_iso_1/events?after_seq=1",
            headers={"Authorization": f"Bearer {auth_token}"},
        )
        assert res.status_code == 200
        body = res.json()
        assert body["status"] == "completed"
        assert [ev["seq_id"] for ev in body["events"]] == [2, 3]

        # Owner replays via SSE stream after seq 1
        sse_res = await client.get(
            "/api/v1/agent/runs/run_iso_1/stream?after_seq=1",
            headers={"Authorization": f"Bearer {auth_token}"},
        )
        assert sse_res.status_code == 200
        parsed_sse = [
            json.loads(line[6:])
            for line in sse_res.text.splitlines()
            if line.startswith("data: ")
        ]
        assert [ev["seq_id"] for ev in parsed_sse] == [2, 3]
        assert parsed_sse[-1]["type"] == "done"

        # Another user cannot read events, stream, or stop another user's run
        for method, url, kw in [
            ("GET", "/api/v1/agent/runs/run_iso_1/events", {}),
            ("GET", "/api/v1/agent/runs/run_iso_1/stream", {}),
            ("POST", "/api/v1/agent/stop", {"json": {"run_id": "run_iso_1"}}),
        ]:
            resp = await client.request(
                method,
                url,
                headers={"Authorization": f"Bearer {admin_token}"},
                **kw,
            )
            assert resp.status_code == 403

        # Other user sees no active run on owner's workspace
        other_active = await client.get(
            f"/api/v1/agent/runs/workspace/{test_workspace.id}/active",
            headers={"Authorization": f"Bearer {admin_token}"},
        )
        assert other_active.status_code == 200
        assert other_active.json() is None

        run_manager.cleanup_runtime("run_iso_1")

    @pytest.mark.asyncio
    async def test_stop_cancels_running_agent_and_kills_subprocess(
        self, client, db, engine, test_user, test_workspace, auth_token, monkeypatch
    ):
        """POST /agent/stop cooperatively cancels an active run and kills its running container subprocess."""
        from sqlalchemy.ext.asyncio import async_sessionmaker

        test_session_maker = async_sessionmaker(engine, expire_on_commit=False)

        started_event = asyncio.Event()
        killed_flag = False

        class HangingProc:
            def __init__(self):
                self.returncode = None
                self._done = asyncio.Event()

            def kill(self):
                nonlocal killed_flag
                killed_flag = True
                self.returncode = -9
                self._done.set()

            async def communicate(self):
                started_event.set()
                await self._done.wait()
                return b"", b"terminated"

            async def wait(self):
                return self.returncode

        async def fake_subproc(*_args, **_kwargs):
            return HangingProc()

        class TestToolThenSummaryLLM:
            def __init__(self):
                self.calls = 0

            async def ainvoke(self, _messages):
                self.calls += 1
                if self.calls == 1:
                    return AIMessage(
                        content="",
                        tool_calls=[
                            {"name": "run_tests", "args": {"command": "pytest -q"}, "id": "call_t1"}
                        ],
                    )
                return AIMessage(content="Should not reach turn 2", tool_calls=[])

        class FakeBaseLLM:
            def __init__(self):
                self.bound = TestToolThenSummaryLLM()

            def bind_tools(self, _tools):
                return self.bound

        monkeypatch.setattr("app.services.agent_service.asyncio.create_subprocess_exec", fake_subproc)

        collected: list[dict] = []

        async def _consume():
            async with test_session_maker() as agent_db:
                with _patch_fake_docker():
                    agent = AgentService(agent_db)
                with (
                    patch.object(agent, "_get_llm", return_value=(FakeBaseLLM(), "gemini")),
                    patch("app.services.agent_service.load_workspace_instructions", AsyncMock(return_value="")),
                    patch("app.services.agent_service.load_workspace_policy", AsyncMock(return_value=MagicMock(tools={}, shell_allow_prefixes=[], shell_deny_patterns=[]))),
                    patch("app.services.agent_service.load_workspace_repo_map", AsyncMock(return_value="")),
                    patch("app.services.agent_service.load_task_state", AsyncMock(return_value=None)),
                    patch("app.services.agent_service.save_task_state", AsyncMock(return_value=True)),
                ):
                    async for ev in agent.stream_agent(
                        test_workspace.id, test_user.id, "run long tests"
                    ):
                        collected.append(ev)

        consumer = asyncio.create_task(_consume())
        await asyncio.wait_for(started_event.wait(), timeout=3.0)
        active_run_id = collected[0]["run_id"]

        stop_resp = await client.post(
            "/api/v1/agent/stop",
            headers={"Authorization": f"Bearer {auth_token}"},
            json={"run_id": active_run_id},
        )
        assert stop_resp.status_code == 200
        assert stop_resp.json()["status"] == "cancelled"

        await asyncio.wait_for(consumer, timeout=3.0)

        assert killed_flag is True
        assert any(ev["type"] == "cancelled" for ev in collected)
        run = await run_manager.get_run(db, active_run_id)
        assert run is not None
        assert run.status == "cancelled"

    @pytest.mark.asyncio
    async def test_task_state_and_controlled_context_reset(self, db, test_user, test_workspace):
        """TaskState persists cleanly in `/workspace/.ica/task_state.json` and controlled reset preserves SystemMessage + milestones."""
        container_fs: dict[str, str] = {}

        async def fake_script(_cid: str, script: str, timeout: float = 15.0):
            if "base64 -d >" in script:
                # Extract base64 payload encoded after `printf '%s' ...`
                token = script.split("printf '%s' ")[1].split(" | base64 -d")[0].strip("'")
                import base64

                container_fs["/workspace/.ica/task_state.json"] = base64.b64decode(token).decode("utf-8")
                return 0, "", ""
            if "head -c 16384" in script and "/workspace/.ica/task_state.json" in container_fs:
                return 0, container_fs["/workspace/.ica/task_state.json"], ""
            return 0, "", ""

        with patch("app.services.task_state_service._run_container_script", side_effect=fake_script):
            st = TaskState(goal="Refactor auth module", current_step="Editing auth.py")
            st.record_modified_file("app/auth.py")
            st.record_check("run_tests (pytest): PASS")
            st.record_step("write_file: app/auth.py")
            saved = await save_task_state("cid-123", st)
            assert saved is True

            loaded = await load_task_state("cid-123")
            assert loaded is not None
            assert loaded.goal == "Refactor auth module"
            assert loaded.modified_files == ["app/auth.py"]
            assert loaded.verified_checks == ["run_tests (pytest): PASS"]
            block = format_task_state_block(loaded)
            assert "<task_state>" in block
            assert "app/auth.py" in block

        # Exercise controlled context reset when post-compaction messages exceed 85% budget
        with _patch_fake_docker():
            agent = AgentService(db)

        huge_blob = "X" * 8000  # Exceeds tight mocked model budget of 500 tokens even after compaction mock

        class TwoTurnLLM:
            def __init__(self):
                self.calls = 0
                self.seen_messages_turn2 = []

            async def ainvoke(self, messages):
                self.calls += 1
                if self.calls == 1:
                    return AIMessage(
                        content="",
                        tool_calls=[
                            {"name": "read_file", "args": {"path": "huge.txt"}, "id": "c_huge"}
                        ],
                    )
                self.seen_messages_turn2 = list(messages)
                return AIMessage(content="Finished cleanly after context reset.", tool_calls=[])

        bound = TwoTurnLLM()

        class FakeBaseLLM:
            def bind_tools(self, _tools):
                return bound

            async def astream(self, _msgs):
                yield SimpleNamespace(content="summary")

        agent.workspace_service.read_file = AsyncMock(return_value={"content": huge_blob})

        async def _no_shrink_compact(msgs, **_kw):
            # Force post-compaction tokens to stay over threshold so controlled reset fires
            return msgs, True

        with (
            patch.object(agent, "_get_llm", return_value=(FakeBaseLLM(), "gemini")),
            patch("app.services.agent_service.get_model_context_budget", return_value=500),
            patch("app.services.agent_service.compact_in_flight_messages", side_effect=_no_shrink_compact),
            patch("app.services.agent_service.load_workspace_instructions", AsyncMock(return_value="## Workspace Rules")),
            patch("app.services.agent_service.load_workspace_policy", AsyncMock(return_value=MagicMock(tools={}, shell_allow_prefixes=[], shell_deny_patterns=[]))),
            patch("app.services.agent_service.load_workspace_repo_map", AsyncMock(return_value="")),
            patch("app.services.agent_service.load_task_state", AsyncMock(return_value=None)),
            patch("app.services.agent_service.save_task_state", AsyncMock(return_value=True)),
            patch("app.services.agent_service.get_checkpoint_status", AsyncMock(return_value=MagicMock(changed_files=["huge.txt"], can_undo=False, can_redo=False))),
        ):
            events = [
                ev
                async for ev in agent.stream_agent(
                    test_workspace.id,
                    test_user.id,
                    "analyze huge.txt",
                )
            ]

        reset_events = [ev for ev in events if ev["type"] == "context_reset"]
        assert len(reset_events) == 1
        assert reset_events[0]["reset_count"] == 1
        # After reset, turn 2 receives exact static SystemMessage + compact HumanMessage anchor
        assert len(bound.seen_messages_turn2) == 2
        assert bound.seen_messages_turn2[0].content == AGENT_SYSTEM_PROMPT
        assert isinstance(bound.seen_messages_turn2[1], HumanMessage)
        assert "<task_state>" in bound.seen_messages_turn2[1].content

    @pytest.mark.asyncio
    async def test_detached_run_start_creates_active_run(
        self, client, db, engine, test_user, test_workspace, auth_token, mock_docker
    ):
        """POST /agent/runs/start returns run_id immediately and exposes active run status."""
        from sqlalchemy.ext.asyncio import async_sessionmaker

        mock_docker.containers.get.return_value.status = "running"
        test_session_maker = async_sessionmaker(engine, expire_on_commit=False)
        done_signal = asyncio.Event()

        async def fake_stream(self, **_kwargs):
            await asyncio.wait_for(done_signal.wait(), timeout=2.0)
            yield {"type": "done", "model_used": "gemini", "actions": []}

        with (
            patch("app.core.database.async_session_maker", test_session_maker),
            patch("app.services.agent_service.AgentService.stream_agent", fake_stream),
        ):
            resp = await client.post(
                "/api/v1/agent/runs/start",
                headers={"Authorization": f"Bearer {auth_token}"},
                json={"workspace_id": test_workspace.id, "prompt": "detached task"},
            )
            assert resp.status_code == 200
            data = resp.json()
            assert data["status"] == "running"
            assert data["run_id"]

            active_resp = await client.get(
                f"/api/v1/agent/runs/workspace/{test_workspace.id}/active",
                headers={"Authorization": f"Bearer {auth_token}"},
            )
            assert active_resp.status_code == 200
            active = active_resp.json()
            assert active is not None
            assert active["run_id"] == data["run_id"]
            assert active["status"] == "running"

            done_signal.set()
            await asyncio.sleep(0.05)
