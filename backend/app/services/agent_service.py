"""
AI Agent service — Unified coding agent harness (Phases 1-3).

Capabilities:
  - 12 crisp, non-overlapping ACI workspace tools (including multi-hunk `apply_patch`,
    paginated `read_file`, ignore-clean `search_code`, `semantic_search` RAG bridge,
    and head/tail `.ica/artifacts/` command log spooling)
  - Static KV-cache-friendly system prefix + dynamic `AGENTS.md` / lazy `SKILL.md` loading
  - Capability + fallback model routing (no arbitrary 1500-token Ollama downgrade)
  - True `astream` token streaming interleaved cleanly with tool calls
  - Consecutive / stale-state `DoomLoopDetector` preserving errors in context
  - Two-stage in-flight context compaction
"""
from __future__ import annotations

import asyncio
import base64
import difflib
import inspect
import json
import logging
import os
import re
import shlex
import socket
import subprocess
import uuid
from contextlib import suppress
from pathlib import Path
from typing import Any, AsyncGenerator, Dict, List, Optional, TypedDict
from urllib.parse import urlparse

from dotenv import load_dotenv

# Load .env from backend directory
_backend_dir = Path(__file__).parent.parent.parent
load_dotenv(dotenv_path=_backend_dir / ".env", override=True)

from langchain_core.messages import AIMessage, BaseMessage, HumanMessage, SystemMessage, ToolMessage
from langchain_core.tools import tool
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import get_settings
from app.schemas.agent import AgentAction, AgentApplyResult, AgentResponse
from app.services.diagnostics_hooks import evaluate_post_tool_use
from app.services.event_stream_service import run_manager
from app.services.harness_context import (
    DoomLoopDetector,
    compact_in_flight_messages,
    estimate_messages_tokens,
    get_model_context_budget,
    load_workspace_instructions,
)
from app.services.harness_patcher import (
    DEFAULT_CMD_MAX_CHARS,
    DEFAULT_READ_MAX_CHARS,
    PatchError,
    apply_edits_to_text,
    format_head_tail_output,
    format_paginated_file,
)
from app.services.policy_hooks import (
    approval_broker,
    evaluate_pre_tool_use,
    load_workspace_policy,
)
from app.services.repo_map_service import invalidate_repo_map_cache, load_workspace_repo_map
from app.services.shadow_git import capture_pre_turn_snapshot, get_checkpoint_status
from app.services.task_state_service import (
    TaskState,
    format_task_state_block,
    load_task_state,
    save_task_state,
)
from app.services.workspace_service import WorkspaceService

logger = logging.getLogger(__name__)
settings = get_settings()

# Default cloud-first priority list for `provider="auto"` (local Ollama last)
AUTO_PROVIDER_PRIORITY = [
    "gemini",
    "groq-gpt-oss-120b",
    "openrouter-free",
    "gemini-flash-lite",
    "or-nemotron-lightning",
    "groq-qwen3.8-27b",
    "qwen",
]

MUTATING_TOOLS = {
    "write_file",
    "apply_patch",
    "delete_file",
    "move_file",
    "run_command",
}

_SEARCH_EXCLUDE_DIRS = " ".join(
    f"--exclude-dir={shlex.quote(d)}"
    for d in (".git", "node_modules", ".next", "dist", "build", "__pycache__", ".venv")
)

_ACTION_TYPE_MAP = {
    "write_file": "file_edit",
    "apply_patch": "file_edit",
    "delete_file": "file_delete",
    "move_file": "file_edit",
    "run_command": "run_command",
}

_STREAM_LOOKAHEAD_CHARS = 120
_MAX_SPOOL_BYTES = 128 * 1024

# ── Static, KV-Cache-Friendly Agent System Prompt ───────────────────────────
# Keep this prompt strictly static (no dynamic paths, timestamps, or mutable state)
# so provider prefix / KV caches remain warm across turns.
AGENT_SYSTEM_PROMPT = """You are ICA (Intelligent Coding Agent), a skilled AI software engineer embedded inside an isolated Docker workspace (`/workspace`).

## Identity & Precision
- Inspect the workspace with tools before proposing or making changes. Never guess file paths, symbols, or behavior.
- Format final responses in concise, structured markdown (`backticks` for paths/symbols, bullet lists for changes).
- Do NOT output `<think>` tags or preambles before tool calls. If you need a tool, invoke it directly.
- When a tool or command fails, read the error message and tail traceback carefully and adjust your approach—never repeat an identical failing call.

## Workspace Tools (12 tools)

### Exploration & Discovery
- **list_files(path)** — List directory contents.
- **read_file(path, offset=1, limit=250)** — Read numbered lines from a file. Paginate large files with `offset` and `limit`.
- **find_files(pattern)** — Find files by glob pattern (`*.py`, `test_*`, etc., ignoring `node_modules`/`.git`).
- **search_code(pattern, path=".")** — Search text/symbols across source files (excludes build/vendor folders).
- **semantic_search(query, top_k=5)** — Conceptual code search via the workspace's indexed repository vectors (fallback to `search_code` if unavailable).
- **get_git_status()** — Check current git status in `/workspace`.

### Editing & Filesystem
- **apply_patch(path, edits=[{"old_text": ..., "new_text": ...}], patch=...)** — Preferred tool for modifying existing files. Supports multi-hunk targeted replacements in one call.
- **write_file(path, content)** — Create a new file or intentionally rewrite a small complete file (automatically creates parent directories).
- **move_file(from_path, to_path)** — Rename or move a file/directory.
- **delete_file(path)** — Delete a file or directory.

### Execution & Verification
- **run_command(command)** — Run shell commands inside `/workspace` (builds, installs, linters, custom scripts). Outputs exceeding ~3.5KB are spooled to `.ica/artifacts/` and return head + tail.
- **run_tests(command)** — Run test suites (60s timeout) with artifact spooling preserving tail failure summaries.

## Engineering Workflow
1. **Localize:** Start with `list_files(".")` (or `semantic_search` / `search_code` / `find_files`) and check any `AGENTS.md` project instructions provided in context.
2. **Inspect:** Read target files and their callers with `read_file` before editing.
3. **Edit cleanly:** Use `apply_patch` for targeted edits to existing files; use `write_file` only for new files or small complete rewrites.
4. **Verify:** Run relevant tests, typechecks, or linters via `run_tests` / `run_command` after editing and fix any failures observed.
5. **Report honestly:** Only claim files, behavior, and test results directly observed in tool outputs."""


# ── Helpers ──────────────────────────────────────────────────────────────────


def _extract_text_content(content: Any) -> str:
    """Extract plain text from string or LangChain multimodal/thinking content blocks."""
    if not content:
        return ""
    if isinstance(content, str):
        return content
    if isinstance(content, list):
        parts: list[str] = []
        for item in content:
            if isinstance(item, str):
                parts.append(item)
            elif isinstance(item, dict):
                if item.get("type") in ("thinking", "reasoning"):
                    continue
                text = item.get("text")
                if isinstance(text, str):
                    parts.append(text)
        return "".join(parts)
    return str(content)


def _clean_think_tags(text: Any) -> str:
    """Normalize LLM content to text and strip `<think>...</think>` wrappers."""
    raw = _extract_text_content(text)
    if not raw:
        return ""
    cleaned = re.sub(r"<think>.*?</think>", "", raw, flags=re.DOTALL).strip()
    return cleaned if cleaned else raw.strip()


class _ThinkStreamFilter:
    """Stateful streaming filter stripping `<think>...</think>` blocks across chunks."""

    def __init__(self) -> None:
        self.inside_think = False
        self._carry = ""

    def feed(self, text: str) -> str:
        if not text:
            return ""
        buf = self._carry + text
        self._carry = ""
        out: list[str] = []

        while buf:
            if self.inside_think:
                end_idx = buf.find("</think>")
                if end_idx == -1:
                    if len(buf) > 8:
                        self._carry = buf[-8:]
                    break
                buf = buf[end_idx + len("</think>") :]
                self.inside_think = False
            else:
                start_idx = buf.find("<think>")
                if start_idx == -1:
                    # Guard partial opening tag at chunk boundary
                    lt = buf.rfind("<")
                    if lt != -1 and "<think>".startswith(buf[lt:]):
                        out.append(buf[:lt])
                        self._carry = buf[lt:]
                    else:
                        out.append(buf)
                    break
                out.append(buf[:start_idx])
                buf = buf[start_idx + len("<think>") :]
                self.inside_think = True

        return "".join(out)

    def flush(self) -> str:
        if self.inside_think:
            self._carry = ""
            return ""
        rem = self._carry
        self._carry = ""
        return rem


class AgentState(TypedDict):
    messages: list


# ── Workspace Tool Factory ───────────────────────────────────────────────────


def create_workspace_tools(
    workspace_service: WorkspaceService,
    workspace_id: int,
    user_id: int,
    rag_service: Optional[Any] = None,
    written_cache: Optional[dict[str, str]] = None,
    run_id: Optional[str] = None,
):
    """Create the 12 clean workspace tools bound to a specific container workspace."""

    async def _exec_in_container(command: str, timeout: int = 60) -> str:
        """Execute a shell command inside the workspace container without blocking."""
        if await run_manager.is_cancelled(run_id):
            return "[Cancelled by user]"

        workspace = await workspace_service.get_workspace(workspace_id, user_id)
        if not workspace or not workspace.container_id:
            return "[Error: workspace not running]"

        proc = await asyncio.create_subprocess_exec(
            "docker",
            "exec",
            workspace.container_id,
            "/bin/sh",
            "-c",
            command,
            stdout=asyncio.subprocess.PIPE,
            stderr=asyncio.subprocess.PIPE,
        )
        run_manager.register_process(run_id, proc)
        try:
            stdout_b, stderr_b = await asyncio.wait_for(proc.communicate(), timeout=timeout)
        except asyncio.TimeoutError:
            with suppress(ProcessLookupError):
                proc.kill()
            await proc.wait()
            return f"[Command timed out after {timeout}s]"
        finally:
            run_manager.unregister_process(run_id, proc)

        if run_manager.is_cancelled_local(run_id):
            return "[Cancelled by user]"

        output = stdout_b.decode("utf-8", errors="replace")
        stderr = stderr_b.decode("utf-8", errors="replace")
        if stderr:
            output += f"\nSTDERR:\n{stderr}"
        if proc.returncode:
            output += f"\n[Exit code: {proc.returncode}]"
        return output.strip() or "(no output)"

    async def _spool_command_output(raw_output: str) -> str:
        """Spool oversized command output to `.ica/artifacts/` and return head + tail."""
        if len(raw_output) <= DEFAULT_CMD_MAX_CHARS:
            return raw_output

        rel_path = f".ica/artifacts/cmd_{uuid.uuid4().hex[:8]}.log"
        payload = raw_output[-_MAX_SPOOL_BYTES:] if len(raw_output) > _MAX_SPOOL_BYTES else raw_output
        encoded = base64.b64encode(payload.encode("utf-8", errors="replace")).decode("ascii")
        spool_cmd = (
            "mkdir -p /workspace/.ica/artifacts && "
            f"printf '%s' {shlex.quote(encoded)} | base64 -d > {shlex.quote('/workspace/' + rel_path)}"
        )
        artifact_note: Optional[str] = None
        try:
            res = await _exec_in_container(spool_cmd, timeout=10)
            if not res.startswith("[Error") and "[Exit code:" not in res:
                artifact_note = rel_path
        except Exception as exc:
            logger.debug("Artifact spooling skipped: %s", exc)

        return format_head_tail_output(raw_output, artifact_path=artifact_note)

    @tool
    async def read_file(path: str, offset: int = 1, limit: Optional[int] = None) -> str:
        """Read numbered lines from a file (`offset` is 1-indexed, optional `limit` defaults to 250 lines)."""
        try:
            file_data = await workspace_service.read_file(workspace_id, user_id, path)
            content = file_data.get("content", "")
            return format_paginated_file(path, content, offset=offset, limit=limit)
        except Exception as e:
            return f"[Error reading {path}: {e}]"

    @tool
    async def list_files(path: str = ".") -> str:
        """List files and directories at the given path."""
        try:
            entries = await workspace_service.list_files(workspace_id, user_id, path)
            if not entries:
                return f"[Empty directory: {path}]"
            dirs = [e for e in entries if e["type"] == "dir"]
            files = [e for e in entries if e["type"] == "file"]
            lines = [f"  📁 {d['name']}/" for d in dirs] + [
                f"  📄 {f['name']} ({f.get('size', '?')} bytes)" for f in files
            ]
            return f"Contents of '{path}' ({len(dirs)} dirs, {len(files)} files):\n" + "\n".join(lines)
        except Exception as e:
            return f"[Error listing {path}: {e}]"

    @tool
    async def search_code(pattern: str, path: str = ".") -> str:
        """Search for a text or symbol pattern across source files (excludes vendor/build dirs)."""
        try:
            resolved_dir = WorkspaceService._resolve_path("/workspace", path)
            safe_path = shlex.quote(resolved_dir)
            quoted_pattern = shlex.quote(pattern)
            cmd = (
                f"grep -rn -I -m 50 {_SEARCH_EXCLUDE_DIRS} -e {quoted_pattern} {safe_path} "
                "2>/dev/null | head -50"
            )
            result = await _exec_in_container(cmd)
            result = result.replace("[Exit code: 1]", "").strip()
            if not result or result == "(no output)":
                return f"No matches found for '{pattern}' in '{path}'"
            matches = result.strip().split("\n")
            cleaned = [m.replace("/workspace/", "") for m in matches[:50]]
            return f"Search results for '{pattern}' ({len(cleaned)} matches):\n" + "\n".join(cleaned)
        except Exception as e:
            return f"[Search error: {e}]"

    @tool
    async def find_files(pattern: str) -> str:
        """Find files by name glob pattern (e.g. '*.py', 'test_*', 'README*')."""
        try:
            cmd = (
                f"find /workspace -name {shlex.quote(pattern)} "
                "-not -path '*/node_modules/*' -not -path '*/.git/*' "
                "-not -path '*/__pycache__/*' -not -path '*/.next/*' "
                "-not -path '*/dist/*' -not -path '*/build/*' -not -path '*/.venv/*' "
                "2>/dev/null | head -30"
            )
            result = await _exec_in_container(cmd)
            if not result or result == "(no output)":
                return f"No files found matching '{pattern}'"
            files = [f.replace("/workspace/", "") for f in result.strip().split("\n")]
            return f"Files matching '{pattern}' ({len(files)} found):\n" + "\n".join(
                f"  📄 {f}" for f in files
            )
        except Exception as e:
            return f"[Find error: {e}]"

    @tool
    async def semantic_search(query: str, top_k: int = 5) -> str:
        """Search indexed repository code chunks semantically by concept or intent."""
        try:
            workspace = await workspace_service.get_workspace(workspace_id, user_id)
            repo_id = getattr(workspace, "repo_id", None) if workspace else None
            if not isinstance(repo_id, int) or repo_id <= 0:
                return (
                    "[No semantic index is linked to this workspace. "
                    "Use `search_code` or `find_files` to inspect files directly.]"
                )

            svc = rag_service
            if svc is None:
                db = getattr(workspace_service, "db", None)
                if not isinstance(db, AsyncSession):
                    return "[Semantic search unavailable without a database session; use `search_code`.]"
                from app.services.rag_service import RAGService

                svc = RAGService(db)

            bounded_k = min(max(int(top_k or 5), 1), 10)
            hits = await svc.search(
                query=query,
                top_k=bounded_k,
                repository_id=repo_id,
                owner_id=user_id,
            )
            if not hits:
                return f"No semantic matches found for '{query}'."

            blocks: list[str] = []
            for h in hits:
                snippet = h.chunk.content[:600].strip()
                sym = f" | symbol={h.symbol_name}" if getattr(h, "symbol_name", None) else ""
                blocks.append(
                    f"File: {h.file_path}{sym} (lines {h.chunk.start_line}-{h.chunk.end_line}, "
                    f"score={h.score:.2f})\n```\n{snippet}\n```"
                )
            return f"Semantic search results ({len(hits)} hits):\n\n" + "\n\n".join(blocks)
        except Exception as e:
            return f"[Semantic search error: {e}]"

    @tool
    async def apply_patch(
        path: str,
        edits: Optional[list[dict[str, str]]] = None,
        patch: Optional[str] = None,
        old_text: Optional[str] = None,
        new_text: Optional[str] = None,
    ) -> str:
        """Apply one or more targeted edits to an existing file atomically.
        Prefer `edits=[{"old_text": "...", "new_text": "..."}]` or `patch` (SEARCH/REPLACE blocks)."""
        try:
            file_data = await workspace_service.read_file(workspace_id, user_id, path)
            content = file_data.get("content", "")
            new_content, hunk_count = apply_edits_to_text(
                path=path,
                content=content,
                edits=edits,
                patch=patch,
                old_text=old_text,
                new_text=new_text,
            )
            await workspace_service.write_file(workspace_id, user_id, path, new_content)
            if written_cache is not None:
                written_cache[path] = new_content
            old_lines = content.count("\n") + (1 if content else 0)
            new_lines = new_content.count("\n") + (1 if new_content else 0)
            return (
                f"✅ Successfully patched '{path}' "
                f"({hunk_count} hunk(s), {old_lines} → {new_lines} lines)"
            )
        except PatchError as pe:
            return str(pe)
        except Exception as e:
            return f"[Error patching {path}: {e}]"

    @tool
    async def write_file(path: str, content: str) -> str:
        """Write complete file content (for new files or intentional full rewrites). Creates parent dirs."""
        try:
            await workspace_service.write_file(workspace_id, user_id, path, content)
            if written_cache is not None:
                written_cache[path] = content
            lines = content.count("\n") + 1
            return f"✅ Successfully wrote '{path}' ({lines} lines, {len(content)} bytes)"
        except Exception as e:
            return f"[Error writing {path}: {e}]"

    @tool
    async def delete_file(path: str) -> str:
        """Delete a file or directory from the workspace."""
        try:
            await workspace_service.delete_file(workspace_id, user_id, path)
            return f"✅ Deleted '{path}'"
        except Exception as e:
            return f"[Error deleting {path}: {e}]"

    @tool
    async def move_file(from_path: str, to_path: str) -> str:
        """Move or rename a file or directory inside `/workspace`."""
        try:
            safe_from = WorkspaceService._resolve_path("/workspace", from_path)
            safe_to = WorkspaceService._resolve_path("/workspace", to_path)
        except ValueError as e:
            return f"[Error: {e}]"
        return await _exec_in_container(f"mv -- {shlex.quote(safe_from)} {shlex.quote(safe_to)}")

    @tool
    async def get_git_status() -> str:
        """Run `git status` inside `/workspace`."""
        return await _exec_in_container("git status")

    @tool
    async def run_command(command: str) -> str:
        """Run a shell command inside `/workspace` (builds, installs, lints, scripts).
        Long outputs are spooled to `.ica/artifacts/` returning head + tail."""
        try:
            raw = await _exec_in_container(command, timeout=60)
            return await _spool_command_output(raw)
        except subprocess.TimeoutExpired:
            return "[Command timed out after 60s]"
        except Exception as e:
            return f"[Error: {e}]"

    @tool
    async def run_tests(command: str) -> str:
        """Run test suite with 60s timeout and tail-preserving artifact log spooling."""
        try:
            raw = await _exec_in_container(command, timeout=60)
            return await _spool_command_output(raw)
        except Exception as e:
            return f"[Error running tests: {e}]"

    return [
        read_file,
        list_files,
        search_code,
        find_files,
        semantic_search,
        apply_patch,
        write_file,
        delete_file,
        move_file,
        get_git_status,
        run_command,
        run_tests,
    ]


# ── Agent Service ────────────────────────────────────────────────────────────


class AgentService:
    """Iterative AI agent harness for workspace operations (Phases 1-6)."""

    MAX_ITERATIONS = 60
    CONTEXT_RESET_INTERVAL = 18
    CONTEXT_RESET_PRESSURE_RATIO = 0.85

    def __init__(self, db: AsyncSession):
        self.db = db
        self.workspace_service = WorkspaceService(db)

    def _estimate_tokens(self, text: str) -> int:
        return len(text) // 4

    @staticmethod
    def _build_prompt_with_files(prompt: str, file_paths: Optional[List[str]]) -> str:
        """Attach user-referenced workspace file paths when provided by the UI."""
        cleaned = [p.strip() for p in (file_paths or []) if p and p.strip()]
        if not cleaned:
            return prompt
        file_list = "\n".join(f"- {p}" for p in cleaned[:20])
        return f"{prompt}\n\n[Focused workspace files]\n{file_list}"

    @staticmethod
    def _ollama_reachable(timeout: float = 0.75) -> bool:
        """Best-effort reachability check before routing to Ollama."""
        parsed = urlparse(settings.ollama_base_url)
        host = parsed.hostname or "localhost"
        port = parsed.port or 11434
        try:
            with socket.create_connection((host, port), timeout=timeout):
                return True
        except OSError:
            return False

    def _is_provider_configured(self, provider_key: str) -> bool:
        """Check whether credentials / daemon are available for an auto candidate."""
        from app.services.gemini_service import is_gemini_provider
        from app.services.ollama_service import is_ollama_provider
        from app.services.openai_compat_service import CLOUD_MODEL_MAPPING, _resolve_api_key, is_cloud_provider

        if is_gemini_provider(provider_key):
            key = (os.getenv("GEMINI_API_KEY") or settings.gemini_api_key or "").strip()
            return bool(key and key != "your-gemini-api-key")
        if is_cloud_provider(provider_key):
            spec = CLOUD_MODEL_MAPPING[provider_key]
            return bool(_resolve_api_key(spec))
        if is_ollama_provider(provider_key):
            return self._ollama_reachable()
        return False

    def _instantiate_provider(self, provider_key: str, context_size: int):
        """Build a LangChain chat model instance for a concrete provider key."""
        from app.services.gemini_service import get_gemini_langchain_model, is_gemini_provider
        from app.services.ollama_service import get_ollama_langchain_model, is_ollama_provider
        from app.services.openai_compat_service import get_cloud_langchain_model, is_cloud_provider

        if is_gemini_provider(provider_key):
            return get_gemini_langchain_model(provider_key, context_size), provider_key
        if is_cloud_provider(provider_key):
            return get_cloud_langchain_model(provider_key, context_size), provider_key
        if is_ollama_provider(provider_key):
            return get_ollama_langchain_model(provider_key, context_size), provider_key
        raise ValueError(f"Unknown provider key: {provider_key}")

    def _get_llm(self, provider: str = "auto", context_size: int = 0):
        """Route to the requested model, or choose the best configured candidate for `auto`."""
        from app.services.gemini_service import get_gemini_langchain_model, is_gemini_provider
        from app.services.ollama_service import get_ollama_langchain_model, is_ollama_provider
        from app.services.openai_compat_service import get_cloud_langchain_model, is_cloud_provider

        if is_gemini_provider(provider):
            try:
                return get_gemini_langchain_model(provider, context_size), provider
            except Exception as e:
                logger.error("Gemini (%s) unavailable: %s", provider, e)
                raise RuntimeError(f"Gemini ({provider}) unavailable: {e}")

        if is_cloud_provider(provider):
            try:
                return get_cloud_langchain_model(provider, context_size), provider
            except Exception as e:
                logger.error("Cloud provider (%s) unavailable: %s", provider, e)
                raise RuntimeError(str(e))

        if is_ollama_provider(provider):
            if self._ollama_reachable():
                try:
                    return get_ollama_langchain_model(provider, context_size), provider
                except Exception as e:
                    logger.warning("Ollama provider '%s' unavailable: %s; falling back to Gemini", provider, e)
            else:
                logger.warning("Ollama at %s unreachable; falling back to Gemini", settings.ollama_base_url)

        # `provider == "auto"` (or Ollama fallback): capability-first chain, no 1500-token downgrade
        if provider == "auto":
            for cand in AUTO_PROVIDER_PRIORITY:
                if not self._is_provider_configured(cand):
                    continue
                try:
                    return self._instantiate_provider(cand, context_size)
                except Exception as exc:
                    logger.warning("Auto candidate '%s' failed init: %s", cand, exc)

        # Final default fallback
        try:
            return get_gemini_langchain_model("gemini", context_size), "gemini"
        except Exception as e:
            logger.error("Gemini unavailable: %s", e)
            raise RuntimeError("No LLM available")

    def _next_fallback_llm(self, tried: set[str], context_size: int):
        """Return next configured fallback model when `auto` hits a transient failure/429."""
        for cand in AUTO_PROVIDER_PRIORITY:
            if cand in tried:
                continue
            if not self._is_provider_configured(cand):
                continue
            try:
                return self._instantiate_provider(cand, context_size)
            except Exception as exc:
                logger.warning("Fallback candidate '%s' failed init: %s", cand, exc)
                tried.add(cand)
        return None

    @staticmethod
    def _is_retryable_provider_error(exc: Exception) -> bool:
        msg = str(exc).lower()
        return any(tok in msg for tok in ("429", "rate", "quota", "resource_exhausted", "503", "timeout", "temporarily unavailable"))

    # ── Streaming LLM step helper ────────────────────────────────

    async def _invoke_model_step(
        self,
        model_with_tools: Any,
        messages: list[BaseMessage],
    ) -> AsyncGenerator[tuple[str, Any], None]:
        """Run one model step with real `astream` token streaming (or `ainvoke` fallback for test doubles).

        Yields:
          - `("token", str)` live text deltas once clear of lookahead/tool preamble
          - `("message", AIMessage, str)` completed AI message + total streamed text
        """
        astream_fn = getattr(model_with_tools, "astream", None)
        stream_iter = None
        if callable(astream_fn):
            try:
                candidate = astream_fn(messages)
                if hasattr(candidate, "__aiter__"):
                    stream_iter = candidate
                elif inspect.iscoroutine(candidate):
                    candidate.close()
            except Exception:
                stream_iter = None

        if stream_iter is None:
            response_msg = await model_with_tools.ainvoke(messages)
            cleaned = _clean_think_tags(getattr(response_msg, "content", ""))
            has_tools = bool(getattr(response_msg, "tool_calls", None))
            if not has_tools and cleaned:
                yield ("token", cleaned)
                yield ("message", response_msg, cleaned)
            else:
                yield ("message", response_msg, "")
            return

        accumulated: Any = None
        think_filter = _ThinkStreamFilter()
        buffered: list[str] = []
        buffered_len = 0
        streaming_open = False
        emitted_parts: list[str] = []
        saw_tool_chunk = False

        async for chunk in stream_iter:
            accumulated = chunk if accumulated is None else accumulated + chunk
            if getattr(chunk, "tool_call_chunks", None) or getattr(chunk, "tool_calls", None):
                saw_tool_chunk = True

            raw_delta = _extract_text_content(getattr(chunk, "content", ""))
            clean_delta = think_filter.feed(raw_delta)
            if not clean_delta or saw_tool_chunk:
                continue

            if streaming_open:
                emitted_parts.append(clean_delta)
                yield ("token", clean_delta)
            else:
                buffered.append(clean_delta)
                buffered_len += len(clean_delta)
                if buffered_len >= _STREAM_LOOKAHEAD_CHARS:
                    streaming_open = True
                    flushed = "".join(buffered)
                    buffered.clear()
                    emitted_parts.append(flushed)
                    yield ("token", flushed)

        rem = think_filter.flush()
        if rem and not saw_tool_chunk:
            if streaming_open:
                emitted_parts.append(rem)
                yield ("token", rem)
            else:
                buffered.append(rem)

        response_msg = (
            accumulated
            if isinstance(accumulated, BaseMessage)
            else AIMessage(content="".join(buffered), tool_calls=[])
        )
        has_tools = bool(getattr(response_msg, "tool_calls", None)) or saw_tool_chunk

        if has_tools:
            # If text already flushed before an unexpected late tool call, retain record cleanly
            yield ("message", response_msg, "".join(emitted_parts))
            return

        if buffered:
            tail_text = "".join(buffered).strip() if not emitted_parts else "".join(buffered)
            if tail_text:
                emitted_parts.append(tail_text)
                yield ("token", tail_text)

        yield ("message", response_msg, "".join(emitted_parts))

    # ── Core Unified Loop ────────────────────────────────────────

    async def _perform_context_reset(
        self,
        *,
        messages: list[BaseMessage],
        container_id: str,
        enriched_prompt: str,
        workspace_instructions: Optional[str],
        task_state: TaskState,
        focus_paths: Optional[List[str]] = None,
    ) -> list[BaseMessage]:
        """Reset conversation working window cleanly while preserving SystemMessage + TaskState."""
        task_state.reset_count += 1
        task_state.current_step = f"Context reset #{task_state.reset_count}"
        await save_task_state(container_id, task_state)

        repo_map_block = (
            await load_workspace_repo_map(container_id, focus_paths=focus_paths)
            if container_id
            else ""
        )
        changed_summary = ""
        if container_id:
            chk = await get_checkpoint_status(container_id)
            if chk.changed_files:
                files_list = "\n".join(f"- {p}" for p in chk.changed_files[:20])
                changed_summary = f"<workspace_diff_files>\n{files_list}\n</workspace_diff_files>"

        sections = [
            s
            for s in (
                workspace_instructions,
                repo_map_block,
                format_task_state_block(task_state),
                changed_summary,
            )
            if s
        ]
        reset_human_content = (
            "\n\n".join(sections)
            + f"\n\n---\n\n[Original User Request]\n{enriched_prompt}\n\n"
            + "Continue from the verified <task_state> above without repeating already-completed work."
        )
        return [messages[0], HumanMessage(content=reset_human_content)]

    @staticmethod
    def _record_task_state_tool_outcome(
        task_state: TaskState,
        tool_name: str,
        tool_args: Any,
        output_str: str,
    ) -> bool:
        """Update structured TaskState milestones after a tool finishes. Returns True if persisted state changed."""
        if not isinstance(tool_args, dict):
            return False
        failed = (
            output_str.startswith("[Error")
            or output_str.startswith("[Tool error")
            or output_str.startswith("[Blocked")
            or output_str.startswith("[Denied")
            or output_str.startswith("[Cancelled")
        )
        if failed:
            return False

        if tool_name in ("write_file", "apply_patch", "delete_file"):
            p = str(tool_args.get("path") or "").strip()
            if p:
                task_state.record_modified_file(p)
            task_state.record_step(f"{tool_name}: {p}")
            return True
        if tool_name == "move_file":
            to_p = str(tool_args.get("to_path") or "").strip()
            from_p = str(tool_args.get("from_path") or "").strip()
            if to_p:
                task_state.record_modified_file(to_p)
            task_state.record_step(f"move_file: {from_p} -> {to_p}")
            return True
        if tool_name == "run_tests":
            cmd = str(tool_args.get("command") or "tests").strip()[:60]
            outcome = "FAIL" if "[Exit code:" in output_str else "PASS"
            task_state.record_check(f"run_tests ({cmd}): {outcome}")
            task_state.record_step(f"run_tests ({outcome}): {cmd}")
            return True
        if tool_name == "run_command":
            cmd = str(tool_args.get("command") or "").strip()[:60]
            task_state.record_step(f"run_command: {cmd}")
            return True
        return False

    async def _run_workspace_loop(
        self,
        workspace: Any,
        user_id: int,
        prompt: str,
        file_paths: Optional[List[str]] = None,
        provider: str = "auto",
        lc_history: Optional[list[BaseMessage]] = None,
        conversation_id: Optional[int] = None,
        approval_mode: str = "interactive",
        interactive_approvals: bool = True,
        run_id: Optional[str] = None,
    ) -> AsyncGenerator[Dict[str, Any], None]:
        """Single unified agent harness loop shared by `stream_agent` and `plan_actions`."""
        effective_run_id = run_id or uuid.uuid4().hex[:12]
        run_manager.register_run_runtime(effective_run_id)
        container_id = getattr(workspace, "container_id", "") or ""
        written_cache: dict[str, str] = {}
        tools = create_workspace_tools(
            self.workspace_service,
            workspace.id,
            user_id,
            written_cache=written_cache,
            run_id=effective_run_id,
        )
        tool_map = {t.name: t for t in tools}

        enriched_prompt = self._build_prompt_with_files(prompt, file_paths)
        context_size = self._estimate_tokens(enriched_prompt)

        try:
            llm, model_name = self._get_llm(provider, context_size)
            model_with_tools = llm.bind_tools(tools)
        except Exception as e:
            logger.error("Failed to initialize model or bind tools: %s", e, exc_info=True)
            yield {"type": "error", "message": f"Agent setup error: {str(e)}"}
            return

        yield {"type": "status", "status": "thinking", "model": model_name}

        # Discover AGENTS.md, .ica/policy.json, Repo Map & any active `.ica/task_state.json`
        workspace_instructions, workspace_policy, repo_map_block, loaded_task_state = await asyncio.gather(
            load_workspace_instructions(container_id, focus_paths=file_paths),
            load_workspace_policy(container_id),
            load_workspace_repo_map(container_id, focus_paths=file_paths),
            load_task_state(container_id),
        )
        goal_preview = prompt[:300]
        if (
            loaded_task_state
            and loaded_task_state.phase == "in_progress"
            and loaded_task_state.goal == goal_preview
        ):
            task_state = loaded_task_state
            task_state.current_step = f"Resuming: {prompt[:120]}"
            task_state_block = format_task_state_block(task_state)
        else:
            task_state = TaskState(
                goal=goal_preview,
                phase="in_progress",
                current_step=f"Starting: {prompt[:120]}",
            )
            task_state_block = ""
        await save_task_state(container_id, task_state)

        context_sections = [s for s in (workspace_instructions, repo_map_block, task_state_block) if s]
        turn_human_content = (
            "\n\n".join(context_sections) + f"\n\n---\n\n{enriched_prompt}"
            if context_sections
            else enriched_prompt
        )

        messages: list[BaseMessage] = [
            SystemMessage(content=AGENT_SYSTEM_PROMPT),
            *(lc_history or []),
            HumanMessage(content=turn_human_content),
        ]

        model_budget = get_model_context_budget(model_name)
        detector = DoomLoopDetector()
        session_allowed_categories: set[str] = set()
        snapshot_taken = False
        iteration_count = 0
        nudge_count = 0
        tools_used: set[str] = set()
        collected_actions: List[AgentAction] = []
        tool_calls_collected: list[dict[str, Any]] = []
        tried_providers: set[str] = {model_name}
        last_full_content = ""
        repeat_content_count = 0
        MAX_REPEAT_CONTENT = 2
        stream_failed = False
        cancelled = False

        try:
            while iteration_count < self.MAX_ITERATIONS:
                if await run_manager.is_cancelled(effective_run_id):
                    cancelled = True
                    break

                iteration_count += 1
                logger.info("Agent iteration %s/%s (%s)", iteration_count, self.MAX_ITERATIONS, model_name)

                # Two-stage context compaction + controlled context reset when pressure remains high
                if iteration_count > 1:
                    need_reset = False
                    if estimate_messages_tokens(messages) > int(model_budget * 0.8):
                        yield {"type": "status", "status": "compacting context", "model": model_name}
                        messages, did_compact = await compact_in_flight_messages(
                            messages,
                            token_budget=model_budget,
                            llm=llm,
                            instructions_block=workspace_instructions,
                        )
                        if did_compact:
                            logger.info("In-flight context compacted for ws=%s", workspace.id)
                        if estimate_messages_tokens(messages) > int(
                            model_budget * self.CONTEXT_RESET_PRESSURE_RATIO
                        ):
                            need_reset = True

                    if (
                        not need_reset
                        and iteration_count % self.CONTEXT_RESET_INTERVAL == 0
                        and len(messages) > 10
                        and bool(task_state.steps_completed)
                    ):
                        need_reset = True

                    if need_reset:
                        messages = await self._perform_context_reset(
                            messages=messages,
                            container_id=container_id,
                            enriched_prompt=enriched_prompt,
                            workspace_instructions=workspace_instructions,
                            task_state=task_state,
                            focus_paths=file_paths,
                        )
                        yield {
                            "type": "context_reset",
                            "reset_count": task_state.reset_count,
                            "iteration": iteration_count,
                            "steps_completed": len(task_state.steps_completed),
                            "modified_files": list(task_state.modified_files[-10:]),
                        }
                        yield {
                            "type": "status",
                            "status": f"context reset #{task_state.reset_count}",
                            "model": model_name,
                        }

                yield {"type": "status", "status": f"thinking (step {iteration_count})", "model": model_name}

                response_msg: Optional[AIMessage] = None
                streamed_text = ""

                while True:
                    buffered_tokens: list[str] = []
                    try:
                        async for kind, *payload in self._invoke_model_step(model_with_tools, messages):
                            if run_manager.is_cancelled_local(effective_run_id):
                                cancelled = True
                                break
                            if kind == "token":
                                delta = payload[0]
                                buffered_tokens.append(delta)
                                yield {"type": "token", "content": delta}
                            elif kind == "message":
                                response_msg, streamed_text = payload[0], payload[1]
                        break
                    except Exception as exc:
                        if run_manager.is_cancelled_local(effective_run_id):
                            cancelled = True
                            break
                        if (
                            provider == "auto"
                            and not buffered_tokens
                            and self._is_retryable_provider_error(exc)
                        ):
                            nxt = self._next_fallback_llm(tried_providers, context_size)
                            if nxt is not None:
                                llm, model_name = nxt
                                model_with_tools = llm.bind_tools(tools)
                                model_budget = get_model_context_budget(model_name)
                                tried_providers.add(model_name)
                                yield {
                                    "type": "status",
                                    "status": f"switching fallback ({model_name})",
                                    "model": model_name,
                                }
                                continue

                        stream_failed = True
                        yield {"type": "error", "message": f"LLM error: {str(exc)}"}
                        return

                if cancelled or await run_manager.is_cancelled(effective_run_id):
                    cancelled = True
                    break

                if response_msg is None:
                    break

                full_content = _clean_think_tags(getattr(response_msg, "content", ""))
                messages.append(response_msg)
                parsed_tool_calls = getattr(response_msg, "tool_calls", None) or []

                if parsed_tool_calls:
                    for tc in parsed_tool_calls:
                        if await run_manager.is_cancelled(effective_run_id):
                            cancelled = True
                            break

                        tool_name = tc.get("name", "unknown")
                        tool_args = tc.get("args", {})
                        tool_id = tc.get("id") or f"call_{tool_name}_{iteration_count}"
                        tools_used.add(tool_name)

                        if not isinstance(tool_args, dict):
                            try:
                                tool_args = json.loads(str(tool_args))
                            except (json.JSONDecodeError, TypeError):
                                tool_args = {"input": str(tool_args)}

                        doom_msg = detector.check_before_call(tool_name, tool_args)
                        if doom_msg:
                            logger.warning("Doom-loop intervention for %s", tool_name)
                            yield {"type": "tool_result", "name": tool_name, "output": doom_msg, "doom_loop": True}
                            messages.append(ToolMessage(content=doom_msg, name=tool_name, tool_call_id=tool_id))
                            continue

                        # ── PreToolUse Guardrail & Permission Matrix ──
                        verdict = evaluate_pre_tool_use(
                            tool_name,
                            tool_args,
                            policy=workspace_policy,
                            approval_mode=approval_mode,
                            session_allowed_categories=session_allowed_categories,
                        )
                        if verdict.decision == "deny":
                            deny_msg = f"[Blocked by PreToolUse policy: {verdict.reason}]"
                            logger.warning("PreToolUse denied %s: %s", tool_name, verdict.reason)
                            yield {"type": "tool_start", "name": tool_name, "args": tool_args}
                            yield {"type": "tool_result", "name": tool_name, "args": tool_args, "output": deny_msg}
                            tool_calls_collected.append(
                                {"name": tool_name, "args": tool_args, "output": deny_msg}
                            )
                            messages.append(ToolMessage(content=deny_msg, name=tool_name, tool_call_id=tool_id))
                            continue

                        if verdict.decision == "ask":
                            if not interactive_approvals:
                                req_msg = f"[Approval required for `{tool_name}` ({verdict.reason}); blocked in non-interactive mode.]"
                                yield {"type": "tool_start", "name": tool_name, "args": tool_args}
                                yield {"type": "tool_result", "name": tool_name, "output": req_msg, "doom_loop": True}
                                messages.append(ToolMessage(content=req_msg, name=tool_name, tool_call_id=tool_id))
                                continue

                            pending = approval_broker.create_pending(
                                run_id=effective_run_id,
                                user_id=user_id,
                                workspace_id=workspace.id,
                                tool_name=tool_name,
                                category=verdict.category,
                                args=tool_args,
                                reason=verdict.reason,
                                risk=verdict.risk,
                            )
                            yield {
                                "type": "approval_required",
                                "run_id": effective_run_id,
                                "approval_id": pending.approval_id,
                                "tool_name": tool_name,
                                "args": tool_args,
                                "category": verdict.category,
                                "reason": verdict.reason,
                                "risk": verdict.risk,
                            }
                            decision = await approval_broker.wait_for_decision(
                                effective_run_id, pending.approval_id
                            )
                            if await run_manager.is_cancelled(effective_run_id):
                                cancelled = True
                                break
                            if decision == "allow_session":
                                session_allowed_categories.add(verdict.category)
                            elif decision != "allow_once":
                                denied_msg = f"[Denied by user: permission refused for `{tool_name}` ({verdict.reason}).]"
                                yield {"type": "tool_start", "name": tool_name, "args": tool_args}
                                yield {"type": "tool_result", "name": tool_name, "args": tool_args, "output": denied_msg}
                                tool_calls_collected.append(
                                    {"name": tool_name, "args": tool_args, "output": denied_msg}
                                )
                                messages.append(
                                    ToolMessage(content=denied_msg, name=tool_name, tool_call_id=tool_id)
                                )
                                continue

                        # ── Shadow Git Pre-Turn Snapshot Before First Mutation ──
                        if tool_name in MUTATING_TOOLS and not snapshot_taken and container_id:
                            snapshot_taken = True
                            await capture_pre_turn_snapshot(
                                container_id,
                                label=f"pre-turn: {prompt[:48]}",
                            )

                        task_state.current_step = f"Running {tool_name}"
                        yield {"type": "tool_start", "name": tool_name, "args": tool_args}

                        try:
                            tool_func = tool_map.get(tool_name)
                            if tool_func:
                                result = await tool_func.ainvoke(tool_args)
                                output_str = str(result)
                            else:
                                output_str = f"[Error: Unknown tool '{tool_name}']"
                        except Exception as te:
                            output_str = f"[Tool error: {str(te)}]"

                        if await run_manager.is_cancelled(effective_run_id):
                            cancelled = True
                            break

                        # Enforce safe per-tool caps without breaking read_file pagination or command tail logs
                        if tool_name not in ("read_file", "run_command", "run_tests") and len(output_str) > 8_000:
                            output_str = format_head_tail_output(
                                output_str, max_chars=8_000, head_chars=2_500, tail_chars=5_000
                            )
                        elif tool_name == "read_file" and len(output_str) > DEFAULT_READ_MAX_CHARS + 500:
                            output_str = output_str[: DEFAULT_READ_MAX_CHARS + 500] + "\n... (page truncated)"

                        # ── PostToolUse Syntax/Typecheck Diagnostics & Repo Map Cache Invalidation ──
                        if tool_name in MUTATING_TOOLS and container_id:
                            invalidate_repo_map_cache(container_id)
                        if tool_name in ("apply_patch", "write_file"):
                            edited_path = str(tool_args.get("path") or "") if isinstance(tool_args, dict) else ""
                            diag = await evaluate_post_tool_use(
                                tool_name,
                                tool_args,
                                output_str,
                                container_id=container_id,
                                file_content=written_cache.get(edited_path),
                            )
                            if diag:
                                output_str = f"{output_str}\n\n{diag}"

                        error_nudge = detector.record_result(
                            tool_name, output_str, is_mutating=(tool_name in MUTATING_TOOLS)
                        )
                        if error_nudge:
                            output_str = f"{output_str}\n{error_nudge}"

                        if self._record_task_state_tool_outcome(
                            task_state, tool_name, tool_args, output_str
                        ):
                            await save_task_state(container_id, task_state)

                        yield {"type": "tool_result", "name": tool_name, "args": tool_args, "output": output_str[:4000]}

                        tool_calls_collected.append(
                            {"name": tool_name, "args": tool_args, "output": output_str}
                        )
                        messages.append(ToolMessage(content=output_str, name=tool_name, tool_call_id=tool_id))

                        if tool_name in _ACTION_TYPE_MAP:
                            action_path = None
                            if isinstance(tool_args, dict):
                                action_path = (
                                    tool_args.get("path")
                                    or tool_args.get("to_path")
                                    or tool_args.get("from_path")
                                )
                            collected_actions.append(
                                AgentAction(
                                    type=_ACTION_TYPE_MAP[tool_name],
                                    path=action_path,
                                    content=tool_args.get("content") if isinstance(tool_args, dict) else None,
                                    command=tool_args.get("command") if isinstance(tool_args, dict) else None,
                                    description=f"{tool_name}: {action_path or (tool_args.get('command', '') if isinstance(tool_args, dict) else '')}",
                                )
                            )
                    if cancelled:
                        break
                    continue

                # Soft nudge once early if the model stopped with a tiny non-tool answer without exploring
                should_nudge = (
                    not tools_used
                    and nudge_count < 1
                    and iteration_count <= 2
                    and len(full_content.strip()) < 100
                )
                if should_nudge:
                    nudge_count += 1
                    messages.append(
                        HumanMessage(
                            content=(
                                "SYSTEM: You haven't explored the workspace yet. "
                                "If you need to inspect files, call a tool now. "
                                "Otherwise, provide your complete final answer."
                            )
                        )
                    )
                    yield {"type": "status", "status": "nudging", "model": model_name}
                    continue

                final_text = streamed_text or full_content
                if final_text:
                    is_duplicate = (
                        bool(last_full_content)
                        and difflib.SequenceMatcher(None, final_text, last_full_content).ratio() > 0.85
                    )
                    if is_duplicate:
                        repeat_content_count += 1
                        if repeat_content_count >= MAX_REPEAT_CONTENT:
                            logger.warning("Agent repeating similar text; breaking loop.")
                            break
                    else:
                        last_full_content = (
                            f"{last_full_content}{final_text}" if (streamed_text and last_full_content) else final_text
                        )
                        repeat_content_count = 0
                break

            # If model stopped without emitting final prose summary, synthesize one live
            if not stream_failed and not cancelled and not last_full_content.strip():
                try:
                    logger.info("Agent exited without final summary — synthesizing response")
                    summary_messages = messages + [
                        HumanMessage(
                            content="Now provide a clear, accurate markdown summary of everything you observed and did. Do NOT call any tools, just respond with text."
                        )
                    ]
                    yield {"type": "status", "status": "synthesizing", "model": model_name}

                    think_filter = _ThinkStreamFilter()
                    summary_parts: list[str] = []
                    async for chunk in llm.astream(summary_messages):
                        if run_manager.is_cancelled_local(effective_run_id):
                            cancelled = True
                            break
                        clean = think_filter.feed(_extract_text_content(getattr(chunk, "content", "")))
                        if clean:
                            summary_parts.append(clean)
                            yield {"type": "token", "content": clean}
                    rem = think_filter.flush()
                    if rem and not cancelled:
                        summary_parts.append(rem)
                        yield {"type": "token", "content": rem}

                    if summary_parts:
                        last_full_content = "".join(summary_parts)
                except Exception as e:
                    logger.warning("Summary synthesis call failed: %s", e)

            task_state.phase = "cancelled" if cancelled else ("error" if stream_failed else "completed")
            task_state.current_step = ""
            await save_task_state(container_id, task_state)

            can_undo = False
            can_redo = False
            if snapshot_taken and container_id:
                chk = await get_checkpoint_status(container_id)
                can_undo = chk.can_undo
                can_redo = chk.can_redo

            yield {
                "type": "_loop_complete",
                "run_id": effective_run_id,
                "model_used": model_name,
                "context_tokens_approx": context_size,
                "actions": [a.model_dump() for a in collected_actions],
                "final_text": last_full_content,
                "tool_calls_collected": tool_calls_collected,
                "conversation_id": conversation_id,
                "partial": stream_failed or cancelled,
                "cancelled": cancelled,
                "can_undo": can_undo,
                "can_redo": can_redo,
            }
        finally:
            approval_broker.cancel_run(effective_run_id)

    # ── Blocking API entry (`/agent/act`) ────────────────────────

    async def plan_actions(
        self,
        workspace_id: int,
        user_id: int,
        prompt: str,
        file_paths: Optional[List[str]] = None,
        provider: str = "auto",
        approval_mode: str = "interactive",
    ) -> AgentResponse:
        """Run the unified harness loop to completion and return AgentResponse."""
        workspace = await self.workspace_service.get_workspace(workspace_id, user_id)
        if not workspace or workspace.status != "running" or not workspace.container_id:
            raise ValueError("Workspace is not running or not accessible")

        context_size = self._estimate_tokens(self._build_prompt_with_files(prompt, file_paths))
        explanation_parts: list[str] = []
        actions: list[AgentAction] = []
        model_used = provider
        error_msg: Optional[str] = None

        async for event in self._run_workspace_loop(
            workspace=workspace,
            user_id=user_id,
            prompt=prompt,
            file_paths=file_paths,
            provider=provider,
            approval_mode=approval_mode,
            interactive_approvals=False,
        ):
            etype = event.get("type")
            if etype == "token":
                explanation_parts.append(event.get("content", ""))
            elif etype == "error":
                error_msg = event.get("message", "Agent error")
            elif etype == "_loop_complete":
                model_used = event.get("model_used", model_used)
                actions = [AgentAction(**a) for a in event.get("actions", [])]
                if event.get("final_text"):
                    explanation_parts = [event["final_text"]]

        if error_msg and not explanation_parts:
            if "429" in error_msg or "rate" in error_msg.lower():
                explanation = (
                    "⚠️ **Provider rate limit reached**\n\n"
                    f"{error_msg}\n\nTry switching to another free Gemini, OpenRouter, or Groq model."
                )
            else:
                explanation = f"⚠️ **Agent error:** {error_msg}"
            return AgentResponse(
                explanation=explanation,
                actions=actions,
                model_used=model_used,
                context_tokens_approx=context_size,
            )

        return AgentResponse(
            explanation="".join(explanation_parts).strip() or "Agent completed.",
            actions=actions,
            model_used=model_used,
            context_tokens_approx=context_size,
        )

    # ── Streaming SSE API entry (`/agent/stream`) ────────────────

    async def stream_agent(
        self,
        workspace_id: int,
        user_id: int,
        prompt: str,
        file_paths: Optional[List[str]] = None,
        provider: str = "auto",
        conversation_id: Optional[int] = None,
        approval_mode: str = "interactive",
        run_id: Optional[str] = None,
    ) -> AsyncGenerator[Dict[str, Any], None]:
        """Run the unified agent harness with incremental Redis+Postgres durability and SSE."""
        from app.services.context_manager import ContextManager
        from app.services.conversation_service import ConversationService
        from app.services.redis_memory import get_redis_memory

        workspace = await self.workspace_service.get_workspace(workspace_id, user_id)
        if not workspace or workspace.status != "running" or not workspace.container_id:
            yield {"type": "error", "message": "Workspace is not running or not accessible."}
            return

        conv_service = ConversationService(self.db)
        redis_mem = get_redis_memory()
        ctx_mgr = ContextManager(redis_mem, conv_service)

        if conversation_id:
            conversation = await conv_service.get_for_user(conversation_id, user_id)
            if not conversation or conversation.workspace_id != workspace_id:
                yield {"type": "error", "message": "Conversation not found for this workspace."}
                return
        else:
            conversation = await conv_service.get_or_create_for_workspace(user_id, workspace_id)

        conv_id = int(conversation.id)
        history_budget = get_model_context_budget(provider) // 2
        history_msgs = await ctx_mgr.get_context_messages(
            conv_id, token_budget=history_budget, provider=provider
        )
        lc_history = ctx_mgr.to_langchain_messages(history_msgs)
        logger.info("Agent memory: injecting %s prior messages for conv %s", len(lc_history), conv_id)

        effective_run_id = run_id or uuid.uuid4().hex[:12]
        existing_run = await run_manager.get_run(self.db, effective_run_id)
        if not existing_run:
            await run_manager.create_run(
                self.db,
                run_id=effective_run_id,
                conversation_id=conv_id,
                user_id=user_id,
                workspace_id=workspace_id,
                prompt=prompt,
                model_used=provider,
            )

        final_text = ""
        model_used = provider
        user_saved = False
        assistant_saved = False
        persisted_tool_count = 0
        stream_failed = False
        cancelled = False
        awaiting_approval = False
        terminal_recorded = False

        async def _emit(ev: dict[str, Any], *, flush_now: Optional[bool] = None) -> dict[str, Any]:
            return await run_manager.append_event(
                self.db,
                run_id=effective_run_id,
                conversation_id=conv_id,
                event=ev,
                redis_mem=redis_mem,
                flush_now=flush_now,
            )

        async def _ensure_user_persisted() -> None:
            nonlocal user_saved
            if user_saved:
                return
            user_saved = True
            try:
                await conv_service.add_message(conv_id, "user", prompt)
                await redis_mem.push_message(conv_id, "user", prompt)
                msg_count = await conv_service.get_message_count(conv_id)
                if msg_count <= 2:
                    title = prompt[:40] + ("..." if len(prompt) > 40 else "")
                    await conv_service.update_title(conv_id, title)
            except Exception as exc:
                logger.warning("Failed to persist user prompt incrementally: %s", exc)

        async def _persist_tool_step(name: str, args: dict[str, Any], output: str) -> None:
            nonlocal persisted_tool_count
            await _ensure_user_persisted()
            try:
                summary = ContextManager.summarize_tool_output(name, args, output)
                meta = ContextManager.build_tool_metadata(name, args, output)
                await conv_service.add_message(
                    conv_id, "tool_summary", summary, metadata=meta
                )
                await redis_mem.push_message(
                    conv_id, "tool_summary", summary, metadata=meta
                )
                persisted_tool_count += 1
            except Exception as exc:
                logger.warning("Failed to persist tool_summary incrementally: %s", exc)

        async def _persist_assistant_final(*, partial: bool = False, was_cancelled: bool = False) -> None:
            nonlocal assistant_saved
            if assistant_saved:
                return
            if not (user_saved or final_text.strip() or persisted_tool_count or was_cancelled):
                return
            await _ensure_user_persisted()
            assistant_saved = True
            try:
                if final_text.strip():
                    persisted_answer = final_text
                elif was_cancelled:
                    persisted_answer = "Agent run cancelled by user."
                elif partial:
                    persisted_answer = "Agent stopped before completion."
                else:
                    persisted_answer = "Agent completed."

                await conv_service.add_message(
                    conv_id,
                    "assistant",
                    persisted_answer,
                    metadata={
                        "model_used": model_used,
                        "partial": partial,
                        "cancelled": was_cancelled,
                        "run_id": effective_run_id,
                    },
                )
                await redis_mem.push_message(conv_id, "assistant", persisted_answer)
            except Exception as exc:
                logger.warning("Failed to persist assistant final message: %s", exc)

        try:
            async for event in self._run_workspace_loop(
                workspace=workspace,
                user_id=user_id,
                prompt=prompt,
                file_paths=file_paths,
                provider=provider,
                lc_history=lc_history,
                conversation_id=conv_id,
                approval_mode=approval_mode,
                interactive_approvals=True,
                run_id=effective_run_id,
            ):
                etype = event.get("type")
                if etype == "token":
                    final_text += event.get("content", "")
                    await _ensure_user_persisted()
                    yield await _emit(event, flush_now=False)
                elif etype == "tool_start":
                    if awaiting_approval:
                        awaiting_approval = False
                        await run_manager.update_run_status(
                            self.db, run_id=effective_run_id, status="running", model_used=model_used
                        )
                    yield await _emit(event, flush_now=True)
                elif etype == "tool_result":
                    if awaiting_approval:
                        awaiting_approval = False
                        await run_manager.update_run_status(
                            self.db, run_id=effective_run_id, status="running", model_used=model_used
                        )
                    if not event.get("doom_loop"):
                        await _persist_tool_step(
                            str(event.get("name") or "unknown"),
                            event.get("args") if isinstance(event.get("args"), dict) else {},
                            str(event.get("output") or ""),
                        )
                    yield await _emit(event, flush_now=True)
                elif etype == "approval_required":
                    awaiting_approval = True
                    await run_manager.update_run_status(
                        self.db, run_id=effective_run_id, status="awaiting_approval", model_used=model_used
                    )
                    yield await _emit(event, flush_now=True)
                elif etype == "context_reset":
                    await _ensure_user_persisted()
                    yield await _emit(event, flush_now=True)
                elif etype == "status":
                    model_used = event.get("model", model_used)
                    if awaiting_approval:
                        awaiting_approval = False
                        await run_manager.update_run_status(
                            self.db, run_id=effective_run_id, status="running", model_used=model_used
                        )
                    yield await _emit(event, flush_now=True)
                elif etype == "error":
                    stream_failed = True
                    terminal_recorded = True
                    err_ev = await _emit(event, flush_now=True)
                    await run_manager.update_run_status(
                        self.db,
                        run_id=effective_run_id,
                        status="error",
                        model_used=model_used,
                        error_message=str(event.get("message") or "Agent error"),
                    )
                    yield err_ev
                elif etype == "_loop_complete":
                    model_used = event.get("model_used", model_used)
                    if event.get("final_text"):
                        final_text = event["final_text"]
                    cancelled = bool(event.get("cancelled", False))
                    partial = bool(event.get("partial", False))
                    can_undo = bool(event.get("can_undo", False))
                    can_redo = bool(event.get("can_redo", False))
                    terminal_recorded = True

                    await _persist_assistant_final(partial=partial, was_cancelled=cancelled)

                    if cancelled:
                        await run_manager.update_run_status(
                            self.db,
                            run_id=effective_run_id,
                            status="cancelled",
                            model_used=model_used,
                            can_undo=can_undo,
                            can_redo=can_redo,
                        )
                        yield await _emit(
                            {
                                "type": "cancelled",
                                "model_used": model_used,
                                "context_tokens_approx": event.get("context_tokens_approx", 0),
                                "actions": event.get("actions", []),
                                "conversation_id": conv_id,
                                "can_undo": can_undo,
                                "can_redo": can_redo,
                            },
                            flush_now=True,
                        )
                    else:
                        await run_manager.update_run_status(
                            self.db,
                            run_id=effective_run_id,
                            status="completed",
                            model_used=model_used,
                            can_undo=can_undo,
                            can_redo=can_redo,
                        )
                        yield await _emit(
                            {
                                "type": "done",
                                "model_used": model_used,
                                "context_tokens_approx": event.get("context_tokens_approx", 0),
                                "actions": event.get("actions", []),
                                "conversation_id": conv_id,
                                "can_undo": can_undo,
                                "can_redo": can_redo,
                            },
                            flush_now=True,
                        )
        except Exception as e:
            stream_failed = True
            terminal_recorded = True
            error_str = str(e)
            logger.error("Agent streaming error: %s", e, exc_info=True)
            msg = (
                f"Rate limit reached on {model_used}. Switch to another free model or retry shortly."
                if ("429" in error_str or "rate" in error_str.lower())
                else f"Agent error: {error_str}"
            )
            err_ev = await _emit({"type": "error", "message": msg}, flush_now=True)
            await run_manager.update_run_status(
                self.db,
                run_id=effective_run_id,
                status="error",
                model_used=model_used,
                error_message=msg,
            )
            yield err_ev
        finally:
            await _persist_assistant_final(
                partial=bool(stream_failed or cancelled or not terminal_recorded),
                was_cancelled=cancelled or await run_manager.is_cancelled(effective_run_id),
            )
            if not terminal_recorded:
                is_canc = cancelled or await run_manager.is_cancelled(effective_run_id)
                await run_manager.update_run_status(
                    self.db,
                    run_id=effective_run_id,
                    status="cancelled" if is_canc else ("error" if stream_failed else "completed"),
                    model_used=model_used,
                )
            else:
                await run_manager.flush_db_events(self.db, run_id=effective_run_id)
            run_manager.cleanup_runtime(effective_run_id)

    # ── Action Application (`/agent/apply`) ──────────────────────

    async def apply_actions(
        self,
        workspace_id: int,
        user_id: int,
        actions: List[AgentAction],
    ) -> List[AgentApplyResult]:
        """Apply approved actions to the workspace."""
        workspace = await self.workspace_service.get_workspace(workspace_id, user_id)
        if not workspace or workspace.status != "running":
            return [
                AgentApplyResult(action=a, success=False, error="Workspace not running")
                for a in actions
            ]

        return [await self._apply_single(workspace, action, user_id) for action in actions]

    async def _apply_single(self, workspace, action: AgentAction, user_id: int) -> AgentApplyResult:
        """Apply a single action after deterministic PreToolUse security checks."""
        try:
            mapped_tool = {
                "file_edit": "write_file",
                "file_create": "write_file",
                "file_delete": "delete_file",
                "run_command": "run_command",
            }.get(action.type)
            if mapped_tool:
                check_args = {"path": action.path} if action.path else {"command": action.command or ""}
                verdict = evaluate_pre_tool_use(mapped_tool, check_args, approval_mode="auto_all")
                if verdict.decision == "deny":
                    return AgentApplyResult(
                        action=action,
                        success=False,
                        error=f"Blocked by PreToolUse policy: {verdict.reason}",
                    )

            if action.type in ("file_edit", "file_create") and action.path and action.content is not None:
                await self.workspace_service.write_file(workspace.id, user_id, action.path, action.content)
                return AgentApplyResult(action=action, success=True, output=f"Updated {action.path}")

            if action.type == "file_delete" and action.path:
                await self.workspace_service.delete_file(workspace.id, user_id, action.path)
                return AgentApplyResult(action=action, success=True, output=f"Deleted {action.path}")

            if action.type == "run_command" and action.command:
                workspace_obj = await self.workspace_service.get_workspace(workspace.id, user_id)
                if workspace_obj and workspace_obj.container_id:
                    proc = await asyncio.create_subprocess_exec(
                        "docker",
                        "exec",
                        "-w",
                        "/workspace",
                        workspace_obj.container_id,
                        "/bin/bash",
                        "-c",
                        action.command,
                        stdout=asyncio.subprocess.PIPE,
                        stderr=asyncio.subprocess.PIPE,
                    )
                    try:
                        stdout_b, stderr_b = await asyncio.wait_for(proc.communicate(), timeout=60)
                    except asyncio.TimeoutError:
                        with suppress(ProcessLookupError):
                            proc.kill()
                        await proc.wait()
                        return AgentApplyResult(
                            action=action,
                            success=False,
                            error="Command timed out after 60s",
                        )
                    stdout_s = stdout_b.decode("utf-8", errors="replace")
                    stderr_s = stderr_b.decode("utf-8", errors="replace")
                    output = "\n".join(part for part in (stdout_s, stderr_s) if part).strip() or "(no output)"
                    if proc.returncode != 0:
                        return AgentApplyResult(
                            action=action,
                            success=False,
                            output=output,
                            error=f"Command failed with exit code {proc.returncode}: {output[:500]}",
                        )
                    return AgentApplyResult(action=action, success=True, output=output)
                return AgentApplyResult(action=action, success=False, error="No container")

            return AgentApplyResult(action=action, success=False, error=f"Invalid action: {action.type}")

        except Exception as e:
            logger.error("Failed to apply action %s: %s", action.type, e)
            return AgentApplyResult(action=action, success=False, error=str(e))
