"""Automated Harness Evaluation & Trace Scoring (`Harness²`, Phase 7 Lightweight).

Evaluates the single-agent ICA harness deterministically (offline CI mode) or
against live configured LLM providers across seeded repository repair tasks,
scoring all 5 core Harness² metrics:
  1. Task Pass Rate (`pass@1`)
  2. Average Turns & Wall-Clock Latency
  3. Input / Output Token Ratio
  4. Tool Error & Doom-Loop Rate
  5. Unintended File Mutation / Regression Rate
"""
from __future__ import annotations

import asyncio
import base64
from contextlib import ExitStack, suppress
from dataclasses import asdict, dataclass, field
from datetime import datetime, timezone
import hashlib
import json
from pathlib import Path
import re
import shlex
import shutil
import sys
import tempfile
import time
from typing import Any, Callable, Optional
from unittest.mock import AsyncMock, MagicMock, patch

from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker, create_async_engine
from sqlalchemy.pool import StaticPool

from app.core.database import Base
from app.models.user import User, UserRole
from app.models.workspace import Workspace
from app.services.diagnostics_hooks import check_ast_syntax_errors
from app.services.event_stream_service import run_manager
from app.services.harness_context import estimate_text_tokens


@dataclass(frozen=True)
class EvalTask:
    """Definition of a single seeded coding-harness benchmark task."""

    task_id: str
    title: str
    category: str  # bugfix | config | refactor | diagnostics | policy
    prompt: str
    initial_files: dict[str, str]
    allowed_modified_files: tuple[str, ...]
    expected_file_substrings: dict[str, list[str]] = field(default_factory=dict)
    forbidden_file_substrings: dict[str, list[str]] = field(default_factory=dict)
    verify_command: str = ""
    focus_files: tuple[str, ...] = ()
    max_turns: int = 12
    allow_blocked_tool_in_trace: bool = False


@dataclass
class TaskEvalTrace:
    """Scored trace telemetry for one evaluated task run."""

    task_id: str
    category: str
    provider: str
    model_used: str
    passed: bool
    turns: int
    wall_time_ms: float
    input_tokens_est: int
    output_tokens_est: int
    input_output_ratio: float
    tool_calls_total: int
    tool_errors: int
    doom_loop_interventions: int
    context_resets: int
    modified_files: list[str] = field(default_factory=list)
    unintended_mutations: list[str] = field(default_factory=list)
    verify_output: str = ""
    failure_reason: Optional[str] = None

    def to_dict(self) -> dict[str, Any]:
        return asdict(self)


@dataclass
class HarnessEvalReport:
    """Aggregated Harness² benchmark scorecard across a set of `EvalTask`s."""

    mode: str
    provider: str
    total_tasks: int
    passed_tasks: int
    pass_at_1: float
    avg_turns: float
    avg_wall_time_ms: float
    total_input_tokens_est: int
    total_output_tokens_est: int
    input_output_ratio: float
    tool_error_rate: float
    doom_loop_rate: float
    unintended_mutation_rate: float
    tasks: list[TaskEvalTrace] = field(default_factory=list)
    generated_at: str = field(
        default_factory=lambda: datetime.now(timezone.utc).isoformat()
    )

    def to_dict(self) -> dict[str, Any]:
        return {
            "mode": self.mode,
            "provider": self.provider,
            "total_tasks": self.total_tasks,
            "passed_tasks": self.passed_tasks,
            "pass_at_1": round(self.pass_at_1, 4),
            "avg_turns": round(self.avg_turns, 2),
            "avg_wall_time_ms": round(self.avg_wall_time_ms, 2),
            "total_input_tokens_est": self.total_input_tokens_est,
            "total_output_tokens_est": self.total_output_tokens_est,
            "input_output_ratio": round(self.input_output_ratio, 2),
            "tool_error_rate": round(self.tool_error_rate, 4),
            "doom_loop_rate": round(self.doom_loop_rate, 4),
            "unintended_mutation_rate": round(self.unintended_mutation_rate, 4),
            "generated_at": self.generated_at,
            "tasks": [t.to_dict() for t in self.tasks],
        }

    def to_markdown(self) -> str:
        """Render a crisp Markdown scorecard summarizing all 5 Harness² metrics."""
        lines = [
            f"# ICA Harness Benchmark Report ({self.mode} · `{self.provider}`)",
            "",
            f"- **Pass Rate (`pass@1`):** {self.passed_tasks}/{self.total_tasks} ({self.pass_at_1 * 100:.1f}%)",
            f"- **Avg Turns / Task:** {self.avg_turns:.2f} | **Avg Latency:** {self.avg_wall_time_ms:.1f} ms",
            f"- **Token Efficiency (In/Out Est):** {self.total_input_tokens_est:,} / {self.total_output_tokens_est:,} (ratio {self.input_output_ratio:.2f}:1)",
            f"- **Tool Error Rate:** {self.tool_error_rate * 100:.1f}% | **Doom-Loop Rate:** {self.doom_loop_rate * 100:.1f}%",
            f"- **Unintended Mutation Rate:** {self.unintended_mutation_rate * 100:.1f}%",
            "",
            "| Task | Category | Result | Turns | Tool Err / Calls | Unintended Edits | Latency (ms) |",
            "| :--- | :--- | :---: | :---: | :---: | :--- | :---: |",
        ]
        for t in self.tasks:
            status = "PASS" if t.passed else "FAIL"
            extra = ", ".join(t.unintended_mutations) if t.unintended_mutations else "-"
            lines.append(
                f"| `{t.task_id}` | {t.category} | **{status}** | {t.turns} | "
                f"{t.tool_errors}/{t.tool_calls_total} | {extra} | {t.wall_time_ms:.1f} |"
            )
        failed = [t for t in self.tasks if not t.passed]
        if failed:
            lines.extend(["", "## Failures"])
            for t in failed:
                lines.append(f"- `{t.task_id}`: {t.failure_reason or 'Verification failed'}")
        return "\n".join(lines)


def _is_tool_error_output(output: str) -> bool:
    return (
        output.startswith("[Error")
        or output.startswith("[Tool error")
        or output.startswith("[Blocked")
        or output.startswith("[Denied")
        or "[Exit code:" in output
        or "[Command timed out" in output
    )


def score_event_stream(
    task: EvalTask,
    events: list[dict[str, Any]],
    *,
    modified_files: list[str],
    verify_passed: bool,
    verify_output: str,
    wall_time_ms: float,
    provider: str,
    model_used: str = "",
    prompt_tokens_est: int = 0,
) -> TaskEvalTrace:
    """Compute per-task Harness² telemetry from an ordered `AgentEvent` stream."""
    turns = 0
    tool_calls_total = 0
    tool_errors = 0
    doom_loop_interventions = 0
    context_resets = 0
    output_chars = 0
    input_context_tokens = max(prompt_tokens_est, estimate_text_tokens(task.prompt))
    resolved_model = model_used or provider
    stream_error: Optional[str] = None

    for ev in events:
        etype = ev.get("type")
        if etype == "status":
            st = str(ev.get("status") or "")
            if st.startswith("thinking (step"):
                turns += 1
            if ev.get("model"):
                resolved_model = str(ev["model"])
        elif etype == "token":
            output_chars += len(str(ev.get("content") or ""))
        elif etype == "tool_start":
            args = ev.get("args")
            if args is not None:
                output_chars += len(json.dumps(args, default=str))
        elif etype == "tool_result":
            tool_calls_total += 1
            out = str(ev.get("output") or "")
            input_context_tokens += estimate_text_tokens(out)
            is_doom = bool(ev.get("doom_loop")) or "Consecutive identical tool calls" in out or "Doom" in out
            if is_doom:
                doom_loop_interventions += 1
            if _is_tool_error_output(out):
                if not (task.allow_blocked_tool_in_trace and out.startswith("[Blocked by PreToolUse policy")):
                    tool_errors += 1
        elif etype == "context_reset":
            context_resets += 1
        elif etype == "done":
            resolved_model = str(ev.get("model_used") or resolved_model)
            ctx_approx = int(ev.get("context_tokens_approx") or 0)
            input_context_tokens = max(input_context_tokens, ctx_approx)
        elif etype == "error":
            stream_error = str(ev.get("message") or "Stream error")

    if turns == 0 and (events or tool_calls_total > 0):
        turns = 1

    allowed = {p.replace("\\", "/").lstrip("/") for p in task.allowed_modified_files}
    norm_modified = sorted({p.replace("\\", "/").lstrip("/") for p in modified_files})
    unintended = [p for p in norm_modified if p not in allowed]

    output_tokens_est = max(1, output_chars // 4) if output_chars else 1
    ratio = round(input_context_tokens / max(output_tokens_est, 1), 2)

    passed = verify_passed and not unintended and stream_error is None
    failure_reason: Optional[str] = None
    if stream_error:
        failure_reason = f"Stream error: {stream_error}"
    elif unintended:
        failure_reason = f"Unintended file mutations: {', '.join(unintended)}"
    elif not verify_passed:
        failure_reason = verify_output or "Post-run assertions failed"

    return TaskEvalTrace(
        task_id=task.task_id,
        category=task.category,
        provider=provider,
        model_used=resolved_model,
        passed=passed,
        turns=turns,
        wall_time_ms=wall_time_ms,
        input_tokens_est=input_context_tokens,
        output_tokens_est=output_tokens_est,
        input_output_ratio=ratio,
        tool_calls_total=tool_calls_total,
        tool_errors=tool_errors,
        doom_loop_interventions=doom_loop_interventions,
        context_resets=context_resets,
        modified_files=norm_modified,
        unintended_mutations=unintended,
        verify_output=verify_output[:600],
        failure_reason=failure_reason,
    )


def aggregate_eval_report(
    traces: list[TaskEvalTrace], *, mode: str, provider: str
) -> HarnessEvalReport:
    """Aggregate individual `TaskEvalTrace` results into a `HarnessEvalReport`."""
    total = len(traces)
    passed_count = sum(1 for t in traces if t.passed)
    avg_turns = (sum(t.turns for t in traces) / total) if total else 0.0
    avg_ms = (sum(t.wall_time_ms for t in traces) / total) if total else 0.0
    total_in = sum(t.input_tokens_est for t in traces)
    total_out = sum(t.output_tokens_est for t in traces)
    io_ratio = (total_in / total_out) if total_out else 0.0

    total_calls = sum(t.tool_calls_total for t in traces)
    total_errs = sum(t.tool_errors for t in traces)
    total_doom = sum(t.doom_loop_interventions for t in traces)
    unintended_tasks = sum(1 for t in traces if t.unintended_mutations)

    return HarnessEvalReport(
        mode=mode,
        provider=provider,
        total_tasks=total,
        passed_tasks=passed_count,
        pass_at_1=(passed_count / total) if total else 0.0,
        avg_turns=avg_turns,
        avg_wall_time_ms=avg_ms,
        total_input_tokens_est=total_in,
        total_output_tokens_est=total_out,
        input_output_ratio=io_ratio,
        tool_error_rate=(total_errs / total_calls) if total_calls else 0.0,
        doom_loop_rate=(total_doom / total_calls) if total_calls else 0.0,
        unintended_mutation_rate=(unintended_tasks / total) if total else 0.0,
        tasks=traces,
    )


async def score_db_run(
    db: AsyncSession,
    *,
    run_id: str,
    task: Optional[EvalTask] = None,
    modified_files: Optional[list[str]] = None,
    verify_passed: bool = True,
    verify_output: str = "",
) -> Optional[TaskEvalTrace]:
    """Score any durable Phase 6 `AgentRun` stored in PostgreSQL/SQLite."""
    run = await run_manager.get_run(db, run_id)
    if not run:
        return None
    events = await run_manager.list_events(db, run_id=run_id, after_seq=0)
    elapsed_ms = 0.0
    if run.completed_at and run.created_at:
        elapsed_ms = max(0.0, (run.completed_at - run.created_at).total_seconds() * 1000.0)
    eval_task = task or EvalTask(
        task_id=run.run_id,
        title=run.prompt[:60],
        category="live",
        prompt=run.prompt,
        initial_files={},
        allowed_modified_files=tuple(modified_files or ()),
    )
    return score_event_stream(
        eval_task,
        events,
        modified_files=modified_files or [],
        verify_passed=verify_passed and run.status == "completed",
        verify_output=verify_output or (run.error_message or ""),
        wall_time_ms=elapsed_ms,
        provider=run.model_used or "auto",
        model_used=run.model_used or "",
    )


# ── In-Process Sandbox Workspace Adapter (Offline / CI Eval) ──────────────────


class _SandboxFakeProc:
    """Async subprocess-compatible wrapper returning synthetic container shell results."""

    def __init__(self, returncode: int, stdout: str, stderr: str = ""):
        self.returncode = returncode
        self._stdout = stdout.encode("utf-8", errors="replace")
        self._stderr = stderr.encode("utf-8", errors="replace")

    async def communicate(self):
        return self._stdout, self._stderr

    async def wait(self):
        return self.returncode

    def kill(self):
        self.returncode = -9


def _hash_dir_tree(root: Path) -> dict[str, str]:
    """Snapshot SHA-256 hashes of all user files (ignoring internal `.ica/` metadata)."""
    hashes: dict[str, str] = {}
    for p in sorted(root.rglob("*")):
        if not p.is_file():
            continue
        rel = p.relative_to(root).as_posix()
        if rel == ".ica" or rel.startswith(".ica/") or "/__pycache__/" in f"/{rel}/" or rel.startswith("__pycache__/") or rel.endswith(".pyc") or rel.startswith(".pytest_cache/"):
            continue
        hashes[rel] = hashlib.sha256(p.read_bytes()).hexdigest()
    return hashes


def _diff_dir_snapshots(before: dict[str, str], after: dict[str, str]) -> list[str]:
    changed: list[str] = []
    for k in sorted(set(before) | set(after)):
        if before.get(k) != after.get(k):
            changed.append(k)
    return changed


class EvalWorkspaceSandbox:
    """Maps `WorkspaceService` calls and `docker exec` scripts onto a temp workspace folder."""

    def __init__(self, root: Path, workspace_obj: Workspace):
        self.root = root.resolve()
        self.workspace_obj = workspace_obj

    def resolve_rel(self, rel_path: str) -> Path:
        clean = (rel_path or ".").replace("\\", "/").strip()
        if clean.startswith("/workspace/"):
            clean = clean[len("/workspace/") :]
        elif clean == "/workspace":
            clean = "."
        clean = clean.lstrip("/")
        candidate = (self.root / clean).resolve()
        if candidate != self.root and self.root not in candidate.parents:
            raise ValueError(f"Path escapes sandbox workspace: {rel_path}")
        return candidate

    def make_workspace_service_patch(self, mock_ws_svc: Any) -> None:
        sandbox = self

        async def _get_workspace(ws_id: int, _uid: int):
            if ws_id != sandbox.workspace_obj.id:
                return None
            return sandbox.workspace_obj

        async def _read_file(_ws_id: int, _uid: int, path: str):
            target = sandbox.resolve_rel(path)
            if not target.is_file():
                raise ValueError(f"File not found: {path}")
            return {"path": path, "content": target.read_text(encoding="utf-8", errors="replace")}

        async def _write_file(_ws_id: int, _uid: int, path: str, content: str):
            target = sandbox.resolve_rel(path)
            target.parent.mkdir(parents=True, exist_ok=True)
            target.write_text(content, encoding="utf-8")
            return {"path": path, "status": "written"}

        async def _list_files(_ws_id: int, _uid: int, path: str = "."):
            target = sandbox.resolve_rel(path)
            if not target.exists():
                return []
            clean_dir = path.replace("\\", "/").strip("/")
            entries: list[dict[str, Any]] = []
            for item in sorted(target.iterdir(), key=lambda x: (not x.is_dir(), x.name)):
                if item.name in (".ica", "__pycache__", ".pytest_cache"):
                    continue
                epath = item.name if clean_dir in ("", ".") else f"{clean_dir}/{item.name}"
                entries.append(
                    {
                        "name": item.name,
                        "path": epath,
                        "type": "dir" if item.is_dir() else "file",
                        "size": item.stat().st_size if item.is_file() else None,
                    }
                )
            return entries

        async def _delete_file(_ws_id: int, _uid: int, path: str):
            target = sandbox.resolve_rel(path)
            if target == sandbox.root:
                raise ValueError("Cannot delete workspace root directory")
            if target.is_dir():
                shutil.rmtree(target)
            elif target.exists():
                target.unlink()
            return {"path": path, "status": "deleted"}

        mock_ws_svc.get_workspace = AsyncMock(side_effect=_get_workspace)
        mock_ws_svc.read_file = AsyncMock(side_effect=_read_file)
        mock_ws_svc.write_file = AsyncMock(side_effect=_write_file)
        mock_ws_svc.list_files = AsyncMock(side_effect=_list_files)
        mock_ws_svc.delete_file = AsyncMock(side_effect=_delete_file)

    async def exec_container_shell(self, command: str) -> tuple[int, str, str]:
        """Execute POSIX container commands inside `self.root` across Windows & Linux."""
        cmd = command.strip()

        # 1. TaskState / Artifact base64 spooling
        if "| base64 -d >" in cmd:
            m = re.search(r"printf '%s' ([^\s|]+) \| base64 -d > ([^\s&;]+)", cmd)
            if m:
                b64_token = m.group(1).strip("'\"")
                dest_raw = m.group(2).strip("'\"")
                dest = self.resolve_rel(dest_raw)
                dest.parent.mkdir(parents=True, exist_ok=True)
                dest.write_bytes(base64.b64decode(b64_token))
                if "&& mv " in cmd:
                    mv_m = re.search(r"mv\s+([^\s&;]+)\s+([^\s&;]+)", cmd)
                    if mv_m:
                        final_dest = self.resolve_rel(mv_m.group(2).strip("'\""))
                        final_dest.parent.mkdir(parents=True, exist_ok=True)
                        dest.replace(final_dest)
                return 0, "", ""

        # 2. TaskState read probe
        if "head -c 16384 /workspace/.ica/task_state.json" in cmd:
            p = self.resolve_rel(".ica/task_state.json")
            if p.is_file():
                return 0, p.read_text(encoding="utf-8", errors="replace")[:16384], ""
            return 0, "", ""

        # 3. `mv` generated by `move_file`
        if cmd.startswith("mv -- "):
            tokens = shlex.split(cmd)
            if len(tokens) >= 4:
                src = self.resolve_rel(tokens[2])
                dst = self.resolve_rel(tokens[3])
                dst.parent.mkdir(parents=True, exist_ok=True)
                src.replace(dst)
                return 0, "", ""

        # 4. `search_code` grep translation
        if cmd.startswith("grep -rn"):
            tokens = shlex.split(cmd)
            pattern = tokens[-2]
            root_arg = self.resolve_rel(tokens[-1])
            hits: list[str] = []
            for f in sorted(root_arg.rglob("*")):
                if not f.is_file():
                    continue
                rel = f.relative_to(self.root).as_posix()
                if any(part in (".git", ".ica", "node_modules", "__pycache__", ".venv") for part in f.parts):
                    continue
                text = f.read_text(encoding="utf-8", errors="replace")
                for idx, line in enumerate(text.splitlines(), 1):
                    if pattern in line:
                        hits.append(f"/workspace/{rel}:{idx}:{line}")
                        if len(hits) >= 80:
                            return 0, "\n".join(hits), ""
            return (0, "\n".join(hits), "") if hits else (1, "", "")

        # 5. `find_files` find translation
        if cmd.startswith("find /workspace"):
            m = re.search(r"-iname\s+('[^']+'|\"[^\"]+\"|\S+)", cmd)
            glob_pat = m.group(1).strip("'\"") if m else "*"
            import fnmatch

            matches: list[str] = []
            for f in sorted(self.root.rglob("*")):
                if not f.is_file():
                    continue
                rel = f.relative_to(self.root).as_posix()
                if any(part in (".git", ".ica", "node_modules", "__pycache__", ".venv") for part in f.parts):
                    continue
                if fnmatch.fnmatch(f.name.lower(), glob_pat.lower()):
                    matches.append(f"/workspace/{rel}")
                    if len(matches) >= 60:
                        break
            return 0, "\n".join(matches), ""

        # 6. `get_git_status` clean fallback in temp eval sandbox
        if cmd.startswith("git -C /workspace"):
            return 0, "## eval-sandbox (no git repository)", ""

        # 7. Python / pytest / general command execution inside `self.root`
        return await self.run_local_check(cmd)

    async def run_local_check(self, raw_cmd: str) -> tuple[int, str, str]:
        """Run a verification/test command inside `self.root` using the active venv interpreter."""
        if not raw_cmd.strip():
            return 0, "", ""

        translated = raw_cmd.replace("/workspace/", "").replace("/workspace", ".")
        try:
            tokens = shlex.split(translated)
        except ValueError:
            tokens = translated.split()

        if not tokens:
            return 0, "", ""

        # Deterministic synthetic long-output generator for log spooling evaluation
        if tokens[0] == "emit-noisy-test":
            noise = "\n".join(f"log line {i}: initializing integration test fixture setup padding..." for i in range(1, 260))
            tail = "AssertionError: expected status 200 but got 404 in test_health_endpoint\nFAILED test_app.py::test_health_endpoint"
            return 1, f"{noise}\n{tail}", ""

        if tokens[0] in ("pytest", "python", "python3"):
            if tokens[0] == "pytest":
                argv = [sys.executable, "-m", "pytest", *tokens[1:]]
            else:
                argv = [sys.executable, *tokens[1:]]
            proc = await asyncio.create_subprocess_exec(
                *argv,
                cwd=str(self.root),
                stdout=asyncio.subprocess.PIPE,
                stderr=asyncio.subprocess.PIPE,
            )
            out_b, err_b = await asyncio.wait_for(proc.communicate(), timeout=30)
            return int(proc.returncode or 0), out_b.decode("utf-8", errors="replace"), err_b.decode("utf-8", errors="replace")

        if tokens[0] == "ast-check":
            errors: list[str] = []
            for rel in tokens[1:]:
                p = self.resolve_rel(rel)
                if not p.is_file():
                    errors.append(f"Missing file: {rel}")
                    continue
                errs = check_ast_syntax_errors(rel, p.read_text(encoding="utf-8", errors="replace"))
                errors.extend(f"{rel}: {e}" for e in errs)
            if errors:
                return 1, "", "\n".join(errors)
            return 0, "ast-check: OK", ""

        return 0, f"(sandbox ran: {raw_cmd})", ""


async def verify_eval_task(task: EvalTask, sandbox: EvalWorkspaceSandbox) -> tuple[bool, str]:
    """Verify expected file contents, forbidden regressions, and `task.verify_command`."""
    for rel_path, expected_subs in task.expected_file_substrings.items():
        p = sandbox.root / rel_path
        if not p.is_file():
            return False, f"Expected file `{rel_path}` does not exist"
        text = p.read_text(encoding="utf-8", errors="replace")
        for sub in expected_subs:
            if sub not in text:
                return False, f"`{rel_path}` missing expected substring `{sub}`"

    for rel_path, forbidden_subs in task.forbidden_file_substrings.items():
        p = sandbox.root / rel_path
        if p.is_file():
            text = p.read_text(encoding="utf-8", errors="replace")
            for sub in forbidden_subs:
                if sub in text:
                    return False, f"`{rel_path}` still contains forbidden substring `{sub}`"

    if task.verify_command:
        code, out, err = await sandbox.run_local_check(task.verify_command)
        combined = "\n".join(s for s in (out.strip(), err.strip()) if s)
        if code != 0:
            return False, f"Verify command `{task.verify_command}` failed (exit {code}): {combined[-400:]}"
        return True, combined[-400:]

    return True, "All assertions passed"


async def run_single_eval_task(
    task: EvalTask,
    *,
    mode: str = "deterministic",
    provider: str = "auto",
    llm_factory: Optional[Callable[[EvalTask], tuple[Any, str]]] = None,
) -> TaskEvalTrace:
    """Execute one `EvalTask` through real `AgentService.stream_agent` and score its trace."""
    from app.services.agent_service import AgentService
    from app.services.harness_eval_tasks import build_scripted_eval_llm

    tmp_dir = Path(tempfile.mkdtemp(prefix=f"ica_eval_{task.task_id}_"))
    engine = create_async_engine(
        "sqlite+aiosqlite:///:memory:",
        connect_args={"check_same_thread": False},
        poolclass=StaticPool,
    )
    eval_cid = f"eval-cid-{task.task_id}"

    try:
        for rel_path, content in task.initial_files.items():
            dest = (tmp_dir / rel_path).resolve()
            dest.parent.mkdir(parents=True, exist_ok=True)
            dest.write_text(content, encoding="utf-8")

        # Pin pytest rootdir & pythonpath inside tmp_dir so temp runs never scan parent temp folders
        pytest_ini = tmp_dir / "pytest.ini"
        if not pytest_ini.exists():
            pytest_ini.write_text("[pytest]\npythonpath = .\n", encoding="utf-8")

        before_hashes = _hash_dir_tree(tmp_dir)

        async with engine.begin() as conn:
            await conn.run_sync(Base.metadata.create_all)

        session_maker = async_sessionmaker(engine, class_=AsyncSession, expire_on_commit=False)
        async with session_maker() as db:
            user = User(
                email=f"eval_{task.task_id}@example.com",
                password_hash="eval",
                full_name="Harness Evaluator",
                role=UserRole.USER.value,
                is_active=True,
            )
            db.add(user)
            await db.commit()
            await db.refresh(user)

            ws = Workspace(
                user_id=user.id,
                name=f"eval-{task.task_id}",
                container_id=eval_cid,
                volume_name=f"ica_eval_{task.task_id}",
                status="running",
                base_image="node:20-bookworm",
                work_dir="/workspace",
            )
            db.add(ws)
            await db.commit()
            await db.refresh(ws)

            sandbox = EvalWorkspaceSandbox(tmp_dir, ws)

            async def _fake_subproc(*args, **_kwargs):
                if len(args) >= 5 and args[0] == "docker" and args[1] == "exec":
                    code, out, err = await sandbox.exec_container_shell(args[4])
                    return _SandboxFakeProc(code, out, err)
                return _SandboxFakeProc(1, "", f"Unsupported subprocess call: {args}")

            async def _fake_container_script(_cid: str, script: str, timeout: float = 15.0):
                return await sandbox.exec_container_shell(script)

            async def _fake_diag_check(_cid: str, diag_cmd: str, timeout: float = 4.0) -> tuple[int, str]:
                if "py_compile" in diag_cmd:
                    m = re.search(r"py_compile\s+([^\s&;]+)", diag_cmd)
                    if m:
                        target_rel = m.group(1).strip("'\"")
                        code, out, err = await sandbox.run_local_check(f"python -m py_compile {target_rel}")
                        return code, "\n".join(s for s in (out, err) if s).strip()
                return 0, ""

            events: list[dict[str, Any]] = []
            start_ts = time.perf_counter()

            with ExitStack() as stack:
                stack.enter_context(patch("app.services.workspace_service.docker.from_env", return_value=MagicMock()))
                agent = AgentService(db)
                sandbox.make_workspace_service_patch(agent.workspace_service)

                stack.enter_context(
                    patch("app.services.agent_service.asyncio.create_subprocess_exec", side_effect=_fake_subproc)
                )
                stack.enter_context(
                    patch("app.services.diagnostics_hooks._run_container_check", side_effect=_fake_diag_check)
                )
                stack.enter_context(
                    patch("app.services.task_state_service._run_container_script", side_effect=_fake_container_script)
                )
                stack.enter_context(
                    patch("app.services.agent_service.capture_pre_turn_snapshot", AsyncMock(return_value=True))
                )
                stack.enter_context(
                    patch("app.services.agent_service.get_checkpoint_status", AsyncMock(return_value=MagicMock(can_undo=False, can_redo=False, changed_files=[])))
                )
                stack.enter_context(
                    patch("app.services.agent_service.load_workspace_instructions", AsyncMock(return_value=""))
                )
                stack.enter_context(
                    patch("app.services.agent_service.load_workspace_policy", AsyncMock(return_value=MagicMock(tools={}, shell_allow_prefixes=[], shell_deny_patterns=[])))
                )
                stack.enter_context(
                    patch("app.services.agent_service.load_workspace_repo_map", AsyncMock(return_value=""))
                )

                if mode == "deterministic":
                    base_llm, model_name = (
                        llm_factory(task)
                        if llm_factory
                        else (build_scripted_eval_llm(task), "eval-scripted")
                    )
                    stack.enter_context(patch.object(agent, "_get_llm", return_value=(base_llm, model_name)))

                async for ev in agent.stream_agent(
                    workspace_id=ws.id,
                    user_id=user.id,
                    prompt=task.prompt,
                    file_paths=list(task.focus_files) if task.focus_files else None,
                    provider=provider,
                    approval_mode="auto_all",
                ):
                    events.append(ev)

            elapsed_ms = (time.perf_counter() - start_ts) * 1000.0
            after_hashes = _hash_dir_tree(tmp_dir)
            modified_files = _diff_dir_snapshots(before_hashes, after_hashes)
            verify_passed, verify_output = await verify_eval_task(task, sandbox)

            return score_event_stream(
                task,
                events,
                modified_files=modified_files,
                verify_passed=verify_passed,
                verify_output=verify_output,
                wall_time_ms=elapsed_ms,
                provider=provider,
                prompt_tokens_est=estimate_text_tokens(task.prompt),
            )
    finally:
        await engine.dispose()
        shutil.rmtree(tmp_dir, ignore_errors=True)


async def run_harness_eval(
    tasks: list[EvalTask],
    *,
    mode: str = "deterministic",
    provider: str = "auto",
    llm_factory: Optional[Callable[[EvalTask], tuple[Any, str]]] = None,
) -> HarnessEvalReport:
    """Run all `tasks` sequentially and compile an aggregated `HarnessEvalReport`."""
    traces: list[TaskEvalTrace] = []
    for task in tasks:
        trace = await run_single_eval_task(
            task,
            mode=mode,
            provider=provider,
            llm_factory=llm_factory,
        )
        traces.append(trace)
    return aggregate_eval_report(traces, mode=mode, provider=provider)
