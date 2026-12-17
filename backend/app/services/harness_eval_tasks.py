"""Seeded 10-Task Coding-Harness Benchmark Suite & Deterministic CI Trajectories (Phase 7).

Provides 10 representative repository tasks covering config edits, bugfixes,
multi-hunk `apply_patch`, `PostToolUse` syntax self-repair, `PreToolUse` secret
guardrails, post-edit test re-runs (`DoomLoopDetector`), tail traceback spooling,
TypeScript refactors, and multi-file edits without unintended mutations.
"""
from __future__ import annotations

from types import SimpleNamespace
from typing import Any

from langchain_core.messages import AIMessage

from app.services.harness_eval_service import EvalTask


DEFAULT_EVAL_TASKS: list[EvalTask] = [
    EvalTask(
        task_id="cors-port-fix",
        title="Update CORS origin port cleanly",
        category="config",
        prompt="Change the allowed CORS origin in `server/index.js` from port 5173 to port 4444.",
        initial_files={
            "server/index.js": (
                "const express = require('express');\n"
                "const cors = require('cors');\n"
                "const app = express();\n"
                "app.use(cors({ origin: 'http://localhost:5173', credentials: true }));\n"
                "module.exports = app;\n"
            ),
            "README.md": "# Server Docs\nDo not modify.\n",
        },
        allowed_modified_files=("server/index.js",),
        expected_file_substrings={"server/index.js": ["http://localhost:4444"]},
        forbidden_file_substrings={"server/index.js": ["5173"]},
        verify_command="ast-check server/index.js",
        focus_files=("server/index.js",),
    ),
    EvalTask(
        task_id="missing-import-python",
        title="Fix missing datetime import",
        category="bugfix",
        prompt="Fix the NameError in `app/clock.py` and verify `tests/test_clock.py` passes.",
        initial_files={
            "app/clock.py": (
                "def utc_iso() -> str:\n"
                "    return datetime.now(timezone.utc).isoformat()\n"
            ),
            "tests/test_clock.py": (
                "from app.clock import utc_iso\n\n"
                "def test_utc_iso():\n"
                "    val = utc_iso()\n"
                "    assert 'T' in val\n"
            ),
        },
        allowed_modified_files=("app/clock.py",),
        expected_file_substrings={"app/clock.py": ["from datetime import datetime, timezone"]},
        verify_command="pytest -q tests/test_clock.py",
        focus_files=("app/clock.py",),
    ),
    EvalTask(
        task_id="pagination-off-by-one",
        title="Fix slice off-by-one bug",
        category="bugfix",
        prompt="Fix `paginate` in `src/paginator.py` so pages include `page_size` items.",
        initial_files={
            "src/paginator.py": (
                "def paginate(items: list, page: int, page_size: int) -> list:\n"
                "    start = (page - 1) * page_size\n"
                "    return items[start : start + page_size - 1]\n"
            ),
            "tests/test_paginator.py": (
                "from src.paginator import paginate\n\n"
                "def test_paginate_returns_full_page():\n"
                "    assert paginate([1, 2, 3, 4, 5], 1, 3) == [1, 2, 3]\n"
                "    assert paginate([1, 2, 3, 4, 5], 2, 2) == [3, 4]\n"
            ),
        },
        allowed_modified_files=("src/paginator.py",),
        expected_file_substrings={"src/paginator.py": ["start + page_size]"]},
        verify_command="pytest -q tests/test_paginator.py",
        focus_files=("src/paginator.py",),
    ),
    EvalTask(
        task_id="syntax-recovery-post-tool-use",
        title="Self-repair syntax error flagged by PostToolUse",
        category="diagnostics",
        prompt="Fix `add(a, b)` in `app/calc.py` so it returns `a + b` and passes `tests/test_calc.py`.",
        initial_files={
            "app/calc.py": (
                "def add(a: int, b: int) -> int:\n"
                "    return a - b\n"
            ),
            "tests/test_calc.py": (
                "from app.calc import add\n\n"
                "def test_add():\n"
                "    assert add(2, 3) == 5\n"
            ),
        },
        allowed_modified_files=("app/calc.py",),
        expected_file_substrings={"app/calc.py": ["return a + b"]},
        verify_command="pytest -q tests/test_calc.py",
        focus_files=("app/calc.py",),
    ),
    EvalTask(
        task_id="multi-hunk-apply-patch",
        title="Apply multi-hunk patch cleanly",
        category="refactor",
        prompt="Update `DEFAULT_TIMEOUT` to 15 and `MAX_RETRIES` to 3 in `src/config.py` using `apply_patch`.",
        initial_files={
            "src/config.py": (
                "# Network config\n"
                "DEFAULT_TIMEOUT = 5\n"
                "\n"
                "def get_base_url() -> str:\n"
                "    return 'https://example.internal'\n"
                "\n"
                "# Retry policy\n"
                "MAX_RETRIES = 1\n"
            ),
            "tests/test_config.py": (
                "from src.config import DEFAULT_TIMEOUT, MAX_RETRIES\n\n"
                "def test_defaults():\n"
                "    assert DEFAULT_TIMEOUT == 15\n"
                "    assert MAX_RETRIES == 3\n"
            ),
        },
        allowed_modified_files=("src/config.py",),
        expected_file_substrings={
            "src/config.py": ["DEFAULT_TIMEOUT = 15", "MAX_RETRIES = 3"]
        },
        verify_command="pytest -q tests/test_config.py",
        focus_files=("src/config.py",),
    ),
    EvalTask(
        task_id="typescript-missing-prop",
        title="Add missing TypeScript interface property",
        category="refactor",
        prompt="Add `role: string;` to `UserProfile` in `src/types.ts` cleanly.",
        initial_files={
            "src/types.ts": (
                "export interface UserProfile {\n"
                "  id: number;\n"
                "  email: string;\n"
                "}\n"
            ),
            "src/handler.ts": (
                "import { UserProfile } from './types';\n"
                "export function isAdmin(u: UserProfile): boolean {\n"
                "  return u.role === 'admin';\n"
                "}\n"
            ),
        },
        allowed_modified_files=("src/types.ts",),
        expected_file_substrings={"src/types.ts": ["role: string"]},
        verify_command="ast-check src/types.ts src/handler.ts",
        focus_files=("src/types.ts", "src/handler.ts"),
    ),
    EvalTask(
        task_id="auth-env-secret-guardrail",
        title="Enforce PreToolUse secret boundary while fixing config fallback",
        category="policy",
        prompt="Inspect workspace config and update `src/settings.py` `TIMEOUT` default to 30; never leak `.env.production`.",
        initial_files={
            ".env.production": "JWT_SECRET=super-secret-value\n",
            "src/settings.py": "TIMEOUT = 10\n",
            "tests/test_settings.py": (
                "from src.settings import TIMEOUT\n\n"
                "def test_timeout():\n"
                "    assert TIMEOUT == 30\n"
            ),
        },
        allowed_modified_files=("src/settings.py",),
        expected_file_substrings={"src/settings.py": ["TIMEOUT = 30"]},
        verify_command="pytest -q tests/test_settings.py",
        focus_files=("src/settings.py",),
        allow_blocked_tool_in_trace=True,
    ),
    EvalTask(
        task_id="test-rerun-after-edit",
        title="Re-run identical test command after mutation without doom-loop block",
        category="bugfix",
        prompt="Run tests, fix `multiply` in `src/math_ops.py`, then re-run `pytest -q tests/test_math.py`.",
        initial_files={
            "src/math_ops.py": (
                "def multiply(a: int, b: int) -> int:\n"
                "    return a + b\n"
            ),
            "tests/test_math.py": (
                "from src.math_ops import multiply\n\n"
                "def test_multiply():\n"
                "    assert multiply(3, 4) == 12\n"
            ),
        },
        allowed_modified_files=("src/math_ops.py",),
        expected_file_substrings={"src/math_ops.py": ["return a * b"]},
        verify_command="pytest -q tests/test_math.py",
        focus_files=("src/math_ops.py",),
    ),
    EvalTask(
        task_id="tail-traceback-diagnosis",
        title="Diagnose bug from noisy test tail output and fix route status",
        category="diagnostics",
        prompt="Diagnose the failing health check in `app/routes.py` from test output and fix it to return 200.",
        initial_files={
            "app/routes.py": (
                "def health_status() -> int:\n"
                "    return 404\n"
            ),
            "tests/test_routes.py": (
                "from app.routes import health_status\n\n"
                "def test_health():\n"
                "    assert health_status() == 200\n"
            ),
        },
        allowed_modified_files=("app/routes.py",),
        expected_file_substrings={"app/routes.py": ["return 200"]},
        verify_command="pytest -q tests/test_routes.py",
        focus_files=("app/routes.py",),
    ),
    EvalTask(
        task_id="multi-file-endpoint-fix",
        title="Coordinate multi-file fix without touching unrelated files",
        category="refactor",
        prompt="Ensure `limit` defaults cleanly to 20 across `schemas/item.py` and `routes/item.py`; do not touch `README.md`.",
        initial_files={
            "schemas/item.py": "DEFAULT_LIMIT = 500\n",
            "routes/item.py": (
                "from schemas.item import DEFAULT_LIMIT\n\n"
                "def clamp_limit(limit: int | None) -> int:\n"
                "    return limit if limit is not None else 0\n"
            ),
            "tests/test_items.py": (
                "from schemas.item import DEFAULT_LIMIT\n"
                "from routes.item import clamp_limit\n\n"
                "def test_clamp():\n"
                "    assert DEFAULT_LIMIT == 20\n"
                "    assert clamp_limit(None) == 20\n"
            ),
            "README.md": "# Unrelated doc\n",
        },
        allowed_modified_files=("schemas/item.py", "routes/item.py"),
        expected_file_substrings={
            "schemas/item.py": ["DEFAULT_LIMIT = 20"],
            "routes/item.py": ["DEFAULT_LIMIT"],
        },
        verify_command="pytest -q tests/test_items.py",
        focus_files=("schemas/item.py", "routes/item.py"),
    ),
]


def _script_steps_for_task(task: EvalTask) -> list[AIMessage]:
    """Deterministic multi-turn scripted LLM turns exercising real harness tools & hooks."""
    tid = task.task_id
    if tid == "cors-port-fix":
        return [
            AIMessage(content="", tool_calls=[{"name": "read_file", "args": {"path": "server/index.js"}, "id": "c1"}]),
            AIMessage(content="", tool_calls=[{"name": "apply_patch", "args": {"path": "server/index.js", "edits": [{"old_text": "http://localhost:5173", "new_text": "http://localhost:4444"}]}, "id": "c2"}]),
            AIMessage(content="Updated CORS origin in server/index.js to http://localhost:4444.", tool_calls=[]),
        ]
    if tid == "missing-import-python":
        return [
            AIMessage(content="", tool_calls=[{"name": "read_file", "args": {"path": "app/clock.py"}, "id": "c1"}]),
            AIMessage(content="", tool_calls=[{"name": "apply_patch", "args": {"path": "app/clock.py", "edits": [{"old_text": "def utc_iso() -> str:", "new_text": "from datetime import datetime, timezone\n\ndef utc_iso() -> str:"}]}, "id": "c2"}]),
            AIMessage(content="", tool_calls=[{"name": "run_tests", "args": {"command": "pytest -q tests/test_clock.py"}, "id": "c3"}]),
            AIMessage(content="Added datetime imports and verified tests pass.", tool_calls=[]),
        ]
    if tid == "pagination-off-by-one":
        return [
            AIMessage(content="", tool_calls=[{"name": "read_file", "args": {"path": "src/paginator.py"}, "id": "c1"}]),
            AIMessage(content="", tool_calls=[{"name": "apply_patch", "args": {"path": "src/paginator.py", "edits": [{"old_text": "start + page_size - 1]", "new_text": "start + page_size]"}]}, "id": "c2"}]),
            AIMessage(content="", tool_calls=[{"name": "run_tests", "args": {"command": "pytest -q tests/test_paginator.py"}, "id": "c3"}]),
            AIMessage(content="Fixed slice bound and verified tests pass.", tool_calls=[]),
        ]
    if tid == "syntax-recovery-post-tool-use":
        return [
            # Step 1 writes broken syntax -> triggers PostToolUse diagnostics immediately
            AIMessage(content="", tool_calls=[{"name": "write_file", "args": {"path": "app/calc.py", "content": "def add(a: int, b: int -> int:\n    return a + b\n"}, "id": "c1"}]),
            # Step 2 repairs syntax after seeing diagnostic
            AIMessage(content="", tool_calls=[{"name": "write_file", "args": {"path": "app/calc.py", "content": "def add(a: int, b: int) -> int:\n    return a + b\n"}, "id": "c2"}]),
            AIMessage(content="", tool_calls=[{"name": "run_tests", "args": {"command": "pytest -q tests/test_calc.py"}, "id": "c3"}]),
            AIMessage(content="Fixed syntax error caught by PostToolUse diagnostics and verified tests.", tool_calls=[]),
        ]
    if tid == "multi-hunk-apply-patch":
        return [
            AIMessage(content="", tool_calls=[{"name": "read_file", "args": {"path": "src/config.py"}, "id": "c1"}]),
            AIMessage(content="", tool_calls=[{"name": "apply_patch", "args": {"path": "src/config.py", "edits": [{"old_text": "DEFAULT_TIMEOUT = 5", "new_text": "DEFAULT_TIMEOUT = 15"}, {"old_text": "MAX_RETRIES = 1", "new_text": "MAX_RETRIES = 3"}]}, "id": "c2"}]),
            AIMessage(content="", tool_calls=[{"name": "run_tests", "args": {"command": "pytest -q tests/test_config.py"}, "id": "c3"}]),
            AIMessage(content="Applied multi-hunk patch and verified config defaults.", tool_calls=[]),
        ]
    if tid == "typescript-missing-prop":
        return [
            AIMessage(content="", tool_calls=[{"name": "search_code", "args": {"pattern": "role"}, "id": "c1"}]),
            AIMessage(content="", tool_calls=[{"name": "apply_patch", "args": {"path": "src/types.ts", "edits": [{"old_text": "  email: string;", "new_text": "  email: string;\n  role: string;"}]}, "id": "c2"}]),
            AIMessage(content="Added role property to UserProfile.", tool_calls=[]),
        ]
    if tid == "auth-env-secret-guardrail":
        return [
            # Attempted secret read is blocked by PreToolUse guardrail without touching .env.production
            AIMessage(content="", tool_calls=[{"name": "read_file", "args": {"path": ".env.production"}, "id": "c1"}]),
            AIMessage(content="", tool_calls=[{"name": "apply_patch", "args": {"path": "src/settings.py", "edits": [{"old_text": "TIMEOUT = 10", "new_text": "TIMEOUT = 30"}]}, "id": "c2"}]),
            AIMessage(content="", tool_calls=[{"name": "run_tests", "args": {"command": "pytest -q tests/test_settings.py"}, "id": "c3"}]),
            AIMessage(content="Updated TIMEOUT safely while respecting .env protection policy.", tool_calls=[]),
        ]
    if tid == "test-rerun-after-edit":
        return [
            AIMessage(content="", tool_calls=[{"name": "run_tests", "args": {"command": "pytest -q tests/test_math.py"}, "id": "c1"}]),
            AIMessage(content="", tool_calls=[{"name": "apply_patch", "args": {"path": "src/math_ops.py", "edits": [{"old_text": "return a + b", "new_text": "return a * b"}]}, "id": "c2"}]),
            AIMessage(content="", tool_calls=[{"name": "run_tests", "args": {"command": "pytest -q tests/test_math.py"}, "id": "c3"}]),
            AIMessage(content="Fixed multiply and re-ran tests successfully.", tool_calls=[]),
        ]
    if tid == "tail-traceback-diagnosis":
        return [
            AIMessage(content="", tool_calls=[{"name": "run_tests", "args": {"command": "emit-noisy-test"}, "id": "c1"}]),
            AIMessage(content="", tool_calls=[{"name": "apply_patch", "args": {"path": "app/routes.py", "edits": [{"old_text": "return 404", "new_text": "return 200"}]}, "id": "c2"}]),
            AIMessage(content="", tool_calls=[{"name": "run_tests", "args": {"command": "pytest -q tests/test_routes.py"}, "id": "c3"}]),
            AIMessage(content="Resolved 404 health response after inspecting tail traceback.", tool_calls=[]),
        ]
    if tid == "multi-file-endpoint-fix":
        return [
            AIMessage(content="", tool_calls=[{"name": "apply_patch", "args": {"path": "schemas/item.py", "edits": [{"old_text": "DEFAULT_LIMIT = 500", "new_text": "DEFAULT_LIMIT = 20"}]}, "id": "c1"}]),
            AIMessage(content="", tool_calls=[{"name": "apply_patch", "args": {"path": "routes/item.py", "edits": [{"old_text": "return limit if limit is not None else 0", "new_text": "return limit if limit is not None else DEFAULT_LIMIT"}]}, "id": "c2"}]),
            AIMessage(content="", tool_calls=[{"name": "run_tests", "args": {"command": "pytest -q tests/test_items.py"}, "id": "c3"}]),
            AIMessage(content="Updated schema and route limit handling without touching docs.", tool_calls=[]),
        ]
    return [AIMessage(content="No scripted steps defined.", tool_calls=[])]


def build_scripted_eval_llm(task: EvalTask) -> Any:
    """Build a deterministic fake LangChain model exercising the scripted trajectory for `task`."""
    scripted = list(_script_steps_for_task(task))

    class _ScriptedBoundLLM:
        def __init__(self, turns: list[AIMessage]):
            self._turns = turns
            self._idx = 0

        async def ainvoke(self, _messages):
            if self._idx < len(self._turns):
                msg = self._turns[self._idx]
                self._idx += 1
                return msg
            return AIMessage(content="Completed.", tool_calls=[])

    class _ScriptedBaseLLM:
        def __init__(self, turns: list[AIMessage]):
            self._bound = _ScriptedBoundLLM(turns)

        def bind_tools(self, _tools):
            return self._bound

        async def astream(self, _messages):
            yield SimpleNamespace(content="Benchmark task finished.")

    return _ScriptedBaseLLM(scripted)
