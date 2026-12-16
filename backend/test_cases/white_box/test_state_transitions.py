"""Comprehensive state-transition regression suite across auth, admin, execution,
terminal, workspace, repository, upload, chat, Ollama, and agent workflows.
"""
from contextlib import suppress
from datetime import datetime, timedelta
from io import BytesIO
from types import SimpleNamespace
from unittest.mock import AsyncMock, MagicMock, patch

import pytest
from fastapi import HTTPException, UploadFile
from sqlalchemy import select
from sqlalchemy.ext.asyncio import async_sessionmaker

from app.api.files import _read_upload_with_limit
from app.api.terminal import _USED_WS_TICKETS, _authenticate_ws, _handle_input
from app.core.security import (
    create_access_token,
    create_preview_token,
    create_ws_ticket,
    decode_token,
)
from app.models.activity_log import ActivityLog
from app.models.conversation import ChatMessageRecord, Conversation
from app.models.execution import Execution
from app.models.file import File, Repository
from app.models.user import User, UserRole
from app.models.workspace import Workspace
from app.schemas.file import RepositoryImport
from app.services.admin_service import AdminService
from app.services.agent_service import AgentAction, AgentService, create_workspace_tools
from app.services.auth_service import AuthService
from app.services.conversation_service import ConversationService
from app.services.execution_service import ExecutionService, LANGUAGE_COMMANDS
from app.services.file_service import FileService
from app.services.github_service import GitHubService
from app.services.log_service import USER_LOGOUT, WORKSPACE_DELETED
from app.services.ollama_service import OllamaService
from app.services.rag_service import RAGService
from app.services.workspace_service import WorkspaceService


@pytest.fixture(autouse=True)
def _bypass_rate_limiter_for_state_tests(monkeypatch):
    monkeypatch.setattr(
        "app.core.rate_limit.RateLimiter.check",
        lambda self, key, limit, window: (True, 0),
    )


class TestAuthAndAdminStateTransitions:
    @pytest.mark.asyncio
    async def test_email_normalization_prevents_mixed_case_duplicates_and_allows_login(
        self, client
    ):
        r1 = await client.post(
            "/api/v1/auth/register",
            json={
                "email": "  Alice@Example.COM ",
                "password": "Password1!",
                "full_name": "Alice",
            },
        )
        assert r1.status_code == 201
        assert r1.json()["email"] == "alice@example.com"

        r2 = await client.post(
            "/api/v1/auth/register",
            json={
                "email": "alice@example.com",
                "password": "Password1!",
                "full_name": "Alice Dup",
            },
        )
        assert r2.status_code == 400

        login = await client.post(
            "/api/v1/auth/login",
            json={"email": "ALICE@example.com", "password": "Password1!"},
        )
        assert login.status_code == 200
        assert "access_token" in login.json()

    @pytest.mark.asyncio
    async def test_logout_revokes_access_and_refresh_tokens_and_refresh_is_single_use(
        self, client, db
    ):
        await client.post(
            "/api/v1/auth/register",
            json={
                "email": "revoke@test.com",
                "password": "Password1!",
                "full_name": "Revoke",
            },
        )
        login_resp = await client.post(
            "/api/v1/auth/login",
            json={"email": "revoke@test.com", "password": "Password1!"},
        )
        tokens = login_resp.json()
        access_1 = tokens["access_token"]
        refresh_1 = tokens["refresh_token"]

        # Single-use refresh rotation: refresh_1 succeeds once, replay fails
        refreshed = await client.post(
            "/api/v1/auth/refresh",
            json={"refresh_token": refresh_1},
        )
        assert refreshed.status_code == 200
        refresh_2 = refreshed.json()["refresh_token"]

        replayed = await client.post(
            "/api/v1/auth/refresh",
            json={"refresh_token": refresh_1},
        )
        assert replayed.status_code == 401

        # Logout revokes active access token and refresh_2 immediately
        logout_resp = await client.post(
            "/api/v1/auth/logout",
            headers={"Authorization": f"Bearer {access_1}"},
        )
        assert logout_resp.status_code == 200

        me_after_logout = await client.get(
            "/api/v1/auth/me",
            headers={"Authorization": f"Bearer {access_1}"},
        )
        assert me_after_logout.status_code == 401

        refresh_after_logout = await client.post(
            "/api/v1/auth/refresh",
            json={"refresh_token": refresh_2},
        )
        assert refresh_after_logout.status_code == 401

        log_action = await db.scalar(
            select(ActivityLog.action).where(ActivityLog.action == USER_LOGOUT)
        )
        assert log_action == USER_LOGOUT

    @pytest.mark.asyncio
    async def test_malformed_sub_returns_401_not_500(self, client):
        bad_access = create_access_token(subject="not-an-integer")
        resp = await client.get(
            "/api/v1/auth/me",
            headers={"Authorization": f"Bearer {bad_access}"},
        )
        assert resp.status_code == 401

    @pytest.mark.asyncio
    async def test_ban_revokes_tokens_and_stops_running_workspaces(
        self, client, db, admin_token, test_user, test_workspace
    ):
        # Capture token issued BEFORE ban (even legacy tokens without tv fail once token_version bumps)
        pre_ban_resp = await client.post(
            "/api/v1/auth/login",
            json={"email": test_user.email, "password": "SecurePass123!"},
        )
        pre_ban_token = pre_ban_resp.json()["access_token"]

        with patch("app.services.workspace_service.docker.from_env") as mock_docker_fn:
            mock_docker = MagicMock()
            mock_container = MagicMock()
            mock_container.status = "running"
            mock_docker.containers.get.return_value = mock_container
            mock_docker_fn.return_value = mock_docker

            ban_resp = await client.patch(
                f"/api/v1/admin/users/{test_user.id}/ban",
                headers={"Authorization": f"Bearer {admin_token}"},
                json={"ban": True},
            )
            assert ban_resp.status_code == 200
            assert ban_resp.json()["is_active"] is False
            mock_container.stop.assert_called_once()

        await db.refresh(test_workspace)
        assert test_workspace.status == "stopped"

        me_resp = await client.get(
            "/api/v1/auth/me",
            headers={"Authorization": f"Bearer {pre_ban_token}"},
        )
        assert me_resp.status_code == 403

    @pytest.mark.asyncio
    async def test_role_change_invalidates_stale_role_jwt_and_validates_role(
        self, client, db, admin_token, test_user
    ):
        old_token = (
            await client.post(
                "/api/v1/auth/login",
                json={"email": test_user.email, "password": "SecurePass123!"},
            )
        ).json()["access_token"]

        invalid = await client.patch(
            f"/api/v1/admin/users/{test_user.id}/role",
            headers={"Authorization": f"Bearer {admin_token}"},
            json={"role": "superadmin"},
        )
        assert invalid.status_code == 422

        promo = await client.patch(
            f"/api/v1/admin/users/{test_user.id}/role",
            headers={"Authorization": f"Bearer {admin_token}"},
            json={"role": "admin"},
        )
        assert promo.status_code == 200

        stale_check = await client.get(
            "/api/v1/auth/me",
            headers={"Authorization": f"Bearer {old_token}"},
        )
        assert stale_check.status_code == 401

    @pytest.mark.asyncio
    async def test_admin_delete_user_preserves_shared_storage_and_rolls_back_on_db_error(
        self, db, tmp_path, test_user, admin_user
    ):
        shared_blob = tmp_path / "shared.txt"
        shared_blob.write_text("shared")
        db.add(
            File(
                name="shared.txt",
                path="shared.txt",
                size=6,
                owner_id=test_user.id,
                storage_path=str(shared_blob),
            )
        )
        db.add(
            File(
                name="shared.txt",
                path="shared.txt",
                size=6,
                owner_id=admin_user.id,
                storage_path=str(shared_blob),
            )
        )
        await db.commit()

        with patch("app.services.rag_service.QdrantClient", side_effect=RuntimeError("no qdrant")):
            await AdminService(db)._inline_delete_user(test_user.id)

        assert shared_blob.exists()

        # Simulate DB error during deletion -> rollback called, admin_user preserved
        with patch.object(db, "commit", side_effect=RuntimeError("db failure")), patch.object(
            db, "rollback", wraps=db.rollback
        ) as mock_rollback:
            with pytest.raises(RuntimeError, match="db failure"):
                await AdminService(db)._inline_delete_user(admin_user.id)
            mock_rollback.assert_awaited_once()


class TestExecutionAndTerminalStateTransitions:
    def test_execution_hardening_cpp_java_stdin_and_timeout_partial_logs(self):
        mock_docker = MagicMock()
        mock_docker.images.get.return_value = MagicMock()
        mock_container = MagicMock()
        mock_container.wait.side_effect = TimeoutError("timed out")
        mock_container.logs.side_effect = [b"partial out\n", b"partial err\n"]
        mock_docker.containers.run.return_value = mock_container

        with patch("app.services.execution_service.docker.from_env", return_value=mock_docker):
            svc = ExecutionService(MagicMock())

        res = svc._run_in_container("#include <iostream>", "cpp", "42\n", 5)
        run_kwargs = mock_docker.containers.run.call_args.kwargs
        assert run_kwargs["pids_limit"] == 64
        assert run_kwargs["cap_drop"] == ["ALL"]
        assert run_kwargs["security_opt"] == ["no-new-privileges:true"]
        assert isinstance(run_kwargs["command"], list)
        assert "{ g++ -o /tmp/a.out /code/main.cpp && /tmp/a.out; } < /code/stdin.txt" in run_kwargs["command"][2]
        assert res["status"] == "timeout"
        assert "partial out" in res["stdout"]
        assert "partial err" in res["stderr"]
        assert "Execution timed out" in res["stderr"]
        assert "javac -d /tmp Main.java" in LANGUAGE_COMMANDS["java"]

    def test_fast_container_error_not_misclassified_as_timeout(self):
        mock_docker = MagicMock()
        mock_docker.images.get.return_value = MagicMock()
        mock_container = MagicMock()
        mock_container.wait.side_effect = RuntimeError("oom killed")
        mock_container.logs.side_effect = [b"", b""]
        mock_docker.containers.run.return_value = mock_container

        with patch("app.services.execution_service.docker.from_env", return_value=mock_docker):
            svc = ExecutionService(MagicMock())

        res = svc._run_in_container("print(1)", "python", None, 0)
        assert res["status"] == "error"
        assert "Container error" in res["stderr"]

    @pytest.mark.asyncio
    async def test_execute_code_marks_error_when_executor_crashes(self, db, test_user):
        with patch("app.services.execution_service.docker.from_env", return_value=MagicMock()):
            svc = ExecutionService(db)
        with patch.object(svc, "_run_in_container", side_effect=RuntimeError("boom")):
            row = await svc.execute_code(test_user.id, "print(1)", "python")
        assert row.status == "error"
        assert "boom" in (row.stderr or "")
        assert row.completed_at is not None

    @pytest.mark.asyncio
    async def test_ws_ticket_is_single_use_and_input_preserves_utf8_backspace(
        self, engine, test_user, test_workspace, monkeypatch
    ):
        _USED_WS_TICKETS.clear()
        monkeypatch.setattr(
            "app.api.terminal.async_session_maker",
            async_sessionmaker(engine, expire_on_commit=False),
        )
        ticket = create_ws_ticket(test_user.id, test_workspace.id, token_version=test_user.token_version)
        uid_first = await _authenticate_ws(ticket, test_workspace.id)
        uid_replay = await _authenticate_ws(ticket, test_workspace.id)
        assert uid_first == test_user.id
        assert uid_replay is None

        # Multi-byte UTF-8 backspace pops whole Unicode character instead of corrupting UTF-8
        fake_proc = MagicMock()
        fake_proc.poll.return_value = None
        written: list[bytes] = []
        fake_proc.stdin.write.side_effect = lambda b: written.append(b)
        fake_ws = AsyncMock()
        buf: list[str] = []
        import threading
        closed = threading.Event()
        await _handle_input("hé\x7f\r".encode("utf-8"), fake_proc, fake_ws, buf, closed, raw_pty=False)
        assert written[-1] == "h\n".encode("utf-8")


class TestWorkspaceRepositoryAndRAGStateTransitions:
    @pytest.mark.asyncio
    async def test_workspace_create_validates_repo_ownership_and_https_url(
        self, db, test_user, admin_user
    ):
        foreign_repo = Repository(name="secret", url="https://github.com/org/secret", owner_id=admin_user.id)
        db.add(foreign_repo)
        await db.commit()
        await db.refresh(foreign_repo)

        with patch("app.services.workspace_service.docker.from_env", return_value=MagicMock()):
            svc = WorkspaceService(db)

        with pytest.raises(ValueError, match="Repository .* not found"):
            await svc.create_workspace(
                test_user.id,
                repo_url="https://github.com/public/ok",
                repo_id=foreign_repo.id,
            )

        with pytest.raises(ValueError, match="https://"):
            await svc.create_workspace(test_user.id, repo_url="git://github.com/org/repo")

        with pytest.raises(ValueError, match="embedded credentials"):
            await svc.create_workspace(
                test_user.id,
                repo_url="https://user:pass@github.com/org/repo",
            )

    @pytest.mark.asyncio
    async def test_creating_workspace_cancelled_mid_setup_cleans_up_container(
        self, db, engine, test_user, monkeypatch
    ):
        monkeypatch.setattr(
            "app.core.database.async_session_maker",
            async_sessionmaker(engine, expire_on_commit=False),
        )
        ws = Workspace(
            user_id=test_user.id,
            name="demo",
            status="creating",
            volume_name="vol_cancel",
            repo_url="https://github.com/a/b",
        )
        db.add(ws)
        await db.commit()
        await db.refresh(ws)

        mock_docker = MagicMock()
        with patch("app.services.workspace_service.docker.from_env", return_value=mock_docker):
            svc = WorkspaceService(db)

        await svc.destroy_workspace(ws.id, test_user.id)

        with patch.object(svc, "_setup_container", return_value="late_container"):
            await svc._background_setup(ws.id, "vol_cancel", "node:20", None, "demo", test_user.id)

        mock_docker.containers.get.assert_called_with("late_container")

    @pytest.mark.asyncio
    async def test_workspace_start_reconciles_stopped_container_and_write_checks_exact_bytes(
        self, db, test_user, test_workspace
    ):
        mock_docker = MagicMock()
        mock_container = MagicMock()
        mock_container.status = "exited"
        mock_docker.containers.get.return_value = mock_container

        with patch("app.services.workspace_service.docker.from_env", return_value=mock_docker):
            svc = WorkspaceService(db)

        # DB thought it was running, Docker actually exited -> start_workspace starts it!
        await svc.start_workspace(test_workspace.id, test_user.id)
        mock_container.start.assert_called_once()

        # Exact byte verification catches even a 1-byte mismatch
        async def bad_wc(container_id, cmd, check=True):
            if "wc -c" in cmd:
                return "2"  # len("abc") == 3 (1 byte off)
            return ""

        svc._exec = AsyncMock(side_effect=bad_wc)
        with pytest.raises(ValueError, match="expected 3 bytes, got 2"):
            await svc.write_file(test_workspace.id, test_user.id, "a.txt", "abc")

        # list_files parses symlinks and type markers cleanly
        svc._exec = AsyncMock(
            return_value=(
                "total 8\n"
                "lrwxrwxrwx 1 root root 11 Jan 1 00:00 link.py -> /etc/passwd\n"
                "-rwxr-xr-x 1 root root 42 Jan 1 00:00 run.sh*\n"
            )
        )
        entries = await svc.list_files(test_workspace.id, test_user.id, ".")
        assert [e["name"] for e in entries] == ["link.py", "run.sh"]

    @pytest.mark.asyncio
    async def test_destroy_workspace_nullifies_conversations_and_logs_deletion(
        self, client, db, test_user, test_workspace, auth_token
    ):
        conv = Conversation(user_id=test_user.id, workspace_id=test_workspace.id, title="WS chat")
        db.add(conv)
        await db.commit()
        await db.refresh(conv)

        with patch("app.services.workspace_service.docker.from_env", return_value=MagicMock()):
            resp = await client.delete(
                f"/api/v1/workspace/{test_workspace.id}",
                headers={"Authorization": f"Bearer {auth_token}"},
            )
        assert resp.status_code == 200

        await db.refresh(conv)
        assert conv.workspace_id is None
        log_action = await db.scalar(
            select(ActivityLog.action).where(ActivityLog.action == WORKSPACE_DELETED)
        )
        assert log_action == WORKSPACE_DELETED

    @pytest.mark.asyncio
    async def test_preview_trailing_slashless_route_and_inactive_user_rejection(
        self, client, db, test_user, test_workspace
    ):
        ptoken = create_preview_token(test_user.id, test_workspace.id, 3000)

        test_user.is_active = False
        await db.commit()
        with patch("app.services.workspace_service.docker.from_env", return_value=MagicMock()):
            resp = await client.get(f"/api/v1/workspace/{test_workspace.id}/proxy/{ptoken}/3000")
        assert resp.status_code == 403

    def test_github_url_parser_and_schema_default_branch(self):
        assert GitHubService.parse_github_url("https://github.com/org/repo.git") == ("org", "repo")
        assert GitHubService.parse_github_url("http://www.github.com/org/repo/tree/dev") == ("org", "repo")
        with pytest.raises(ValueError):
            GitHubService.parse_github_url("https://gitlab.com/org/repo")

        imp = RepositoryImport(url="https://github.com/org/repo")
        assert imp.branch is None

    @pytest.mark.asyncio
    async def test_delete_repo_nullifies_workspace_and_blocks_concurrent_reindex(
        self, client, db, test_user, test_workspace, auth_token
    ):
        repo = Repository(name="r1", url="https://github.com/org/r1", owner_id=test_user.id)
        db.add(repo)
        await db.commit()
        await db.refresh(repo)

        test_workspace.repo_id = repo.id
        await db.commit()

        from app.api import repository as repo_api
        repo_api._ACTIVE_REPO_JOBS[repo.id] = "import"
        try:
            conflict = await client.post(
                f"/api/v1/repo/{repo.id}/reindex",
                headers={"Authorization": f"Bearer {auth_token}"},
            )
            assert conflict.status_code == 409
        finally:
            repo_api._ACTIVE_REPO_JOBS.pop(repo.id, None)

        with patch.object(RAGService, "__init__", return_value=None), patch.object(
            RAGService, "delete_repository_vectors", new=AsyncMock()
        ):
            del_resp = await client.delete(
                f"/api/v1/repo/{repo.id}",
                headers={"Authorization": f"Bearer {auth_token}"},
            )
        assert del_resp.status_code == 204
        await db.refresh(test_workspace)
        assert test_workspace.repo_id is None


class TestUploadChatOllamaAndAgentTransitions:
    @pytest.mark.asyncio
    async def test_streamed_upload_aborts_over_limit_with_413(self):
        upload = UploadFile(filename="big.bin", file=BytesIO(b"a" * 2048))
        with pytest.raises(HTTPException) as exc:
            await _read_upload_with_limit(upload, 512, "Too large")
        assert exc.value.status_code == 413

    @pytest.mark.asyncio
    async def test_chat_rejects_workspace_conversation_and_cleans_up_empty_failed_stream(
        self, client, db, engine, test_user, test_workspace, auth_token, monkeypatch
    ):
        ws_conv = Conversation(user_id=test_user.id, workspace_id=test_workspace.id, title="WS")
        db.add(ws_conv)
        await db.commit()
        await db.refresh(ws_conv)

        wrong_conv = await client.post(
            "/api/v1/chat/message",
            headers={"Authorization": f"Bearer {auth_token}"},
            json={"message": "hi", "conversation_id": ws_conv.id},
        )
        assert wrong_conv.status_code == 400

        class ExplodingAI:
            async def stream_response(self, message, history, context):
                if False:
                    yield ""
                raise RuntimeError("upstream down")

        monkeypatch.setattr("app.api.chat.get_ai_service", lambda provider: ExplodingAI())
        monkeypatch.setattr(
            "app.api.chat.async_session_maker",
            async_sessionmaker(engine, expire_on_commit=False),
        )

        async with client.stream(
            "POST",
            "/api/v1/chat/stream",
            headers={"Authorization": f"Bearer {auth_token}"},
            json={"message": "will fail"},
        ) as resp:
            body = "".join([chunk async for chunk in resp.aiter_text()])
            created_id = int(resp.headers["x-conversation-id"])

        assert "data: [ERROR] upstream down" in body
        assert await db.get(Conversation, created_id) is None

    @pytest.mark.asyncio
    async def test_ollama_recovers_after_ttl_instead_of_permanent_failure(self):
        svc = OllamaService("qwen")
        svc._available = False
        svc._available_checked_at = 0.0  # stale check

        fake_resp = MagicMock()
        fake_resp.status_code = 200
        fake_resp.json.return_value = {"models": [{"name": "qwen3.5:9b"}]}

        fake_client = AsyncMock()
        fake_client.__aenter__.return_value = fake_client
        fake_client.get.return_value = fake_resp

        with patch("app.services.ollama_service.httpx.AsyncClient", return_value=fake_client):
            assert await svc._check_available() is True

    @pytest.mark.asyncio
    async def test_agent_rejects_mismatched_conversation_and_captures_summary_and_clears_dedup_on_write(
        self, db, test_user, test_workspace
    ):
        other_ws = Workspace(
            user_id=test_user.id,
            name="other",
            container_id="c2",
            status="running",
            work_dir="/workspace",
        )
        db.add(other_ws)
        await db.commit()
        await db.refresh(other_ws)

        other_conv = Conversation(user_id=test_user.id, workspace_id=other_ws.id, title="Other")
        db.add(other_conv)
        await db.commit()
        await db.refresh(other_conv)

        # Tool path traversal protection
        tools = {t.name: t for t in create_workspace_tools(WorkspaceService(db), test_workspace.id, test_user.id)}
        assert "Path traversal is not allowed" in await tools["move_file"].ainvoke(
            {"from_path": "../etc/passwd", "to_path": "pwn.txt"}
        )

        with patch("app.services.workspace_service.docker.from_env", return_value=MagicMock()):
            agent = AgentService(db)

        events_mismatch = [
            ev
            async for ev in agent.stream_agent(
                test_workspace.id, test_user.id, "hi", conversation_id=other_conv.id
            )
        ]
        assert events_mismatch[0]["type"] == "error"
        assert "not found for this workspace" in events_mismatch[0]["message"]

        # Mutating write_file allows subsequent read_file with same args, and forced summary persists
        from langchain_core.messages import AIMessage

        class FakeBoundLLM:
            def __init__(self):
                self.calls = 0

            async def ainvoke(self, messages):
                self.calls += 1
                if self.calls == 1:
                    return AIMessage(
                        content="",
                        tool_calls=[{"name": "read_file", "args": {"path": "a.py"}, "id": "c1"}],
                    )
                if self.calls == 2:
                    return AIMessage(
                        content="",
                        tool_calls=[
                            {"name": "write_file", "args": {"path": "a.py", "content": "x=2"}, "id": "c2"}
                        ],
                    )
                if self.calls == 3:
                    return AIMessage(
                        content="",
                        tool_calls=[{"name": "read_file", "args": {"path": "a.py"}, "id": "c3"}],
                    )
                # 4th call returns empty content without tools to exercise forced synthesis summary
                return AIMessage(content="", tool_calls=[])

        class FakeBaseLLM:
            def __init__(self):
                self.bound = FakeBoundLLM()

            def bind_tools(self, _tools):
                return self.bound

            async def astream(self, _messages):
                yield SimpleNamespace(content="Synthesized ")
                yield SimpleNamespace(content="summary")

        mock_ws_svc = agent.workspace_service
        mock_ws_svc.read_file = AsyncMock(return_value={"content": "x=1"})
        mock_ws_svc.write_file = AsyncMock(return_value={"status": "written"})
        with patch.object(agent, "_get_llm", return_value=(FakeBaseLLM(), "fake-model")):
            events = [
                ev
                async for ev in agent.stream_agent(
                    test_workspace.id,
                    test_user.id,
                    "update file",
                    file_paths=["a.py"],
                )
            ]

        tool_results = [ev["output"] for ev in events if ev["type"] == "tool_result"]
        assert not any("already called" in out for out in tool_results)
        done_ev = [ev for ev in events if ev["type"] == "done"][0]

        history = await ConversationService(db).get_history(done_ev["conversation_id"])
        assert [m.role for m in history] == ["user", "tool_summary", "tool_summary", "tool_summary", "assistant"]
        assert history[-1].content == "Synthesized summary"

    @pytest.mark.asyncio
    async def test_apply_single_reports_failure_on_nonzero_exit_code(
        self, db, test_user, test_workspace, monkeypatch
    ):
        class FailProc:
            returncode = 2

            async def communicate(self):
                return b"", b"command failed"

        async def fake_exec(*args, **kwargs):
            return FailProc()

        monkeypatch.setattr("app.services.agent_service.asyncio.create_subprocess_exec", fake_exec)
        with patch("app.services.workspace_service.docker.from_env", return_value=MagicMock()):
            agent = AgentService(db)
        res = await agent._apply_single(
            test_workspace,
            AgentAction(type="run_command", command="false", description="fail"),
            test_user.id,
        )
        assert res.success is False
        assert "exit code 2" in (res.error or "")
