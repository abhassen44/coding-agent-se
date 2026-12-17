"""Harness Context, Instructions, Compaction, Budgets & Loop Hygiene (Phases 1 & 3).

Provides:
- Model-scaled context token budgets
- Hierarchical AGENTS.md & lazy SKILL.md discovery inside workspace containers
- Consecutive / stale-state DoomLoopDetector replacing rigid set blocking
- Two-stage context compaction (zero-LLM observation pruning + structured summary)
"""
from __future__ import annotations

import asyncio
import json
import logging
import re
import shlex
from contextlib import suppress
from dataclasses import dataclass, field
from typing import Any, Optional, Sequence

from langchain_core.messages import AIMessage, BaseMessage, HumanMessage, SystemMessage, ToolMessage

logger = logging.getLogger(__name__)

# ── Context token budgets (history + working loop) ───────────────────────────

MODEL_CONTEXT_BUDGETS: dict[str, int] = {
    "gemini": 32_000,
    "gemini-hydrogen": 32_000,
    "gemini-3.6-flash": 32_000,
    "gemini-flash-lite": 24_000,
    "gemma4": 24_000,
    "gemma4-26b": 24_000,
    "openrouter-free": 20_000,
    "or-nemotron-ultra": 24_000,
    "or-nemotron-lightning": 24_000,
    "or-muse-ember": 20_000,
    "groq-gpt-oss-120b": 20_000,
    "groq-qwen3.8-27b": 20_000,
    "qwen": 10_000,
    "auto": 24_000,
}

DEFAULT_HISTORY_TOKEN_BUDGET = 16_000
MAX_INSTRUCTIONS_CHARS = 16_000


def get_model_context_budget(provider_key: Optional[str]) -> int:
    """Return an appropriate working context token budget for a provider key."""
    if not provider_key:
        return DEFAULT_HISTORY_TOKEN_BUDGET
    return MODEL_CONTEXT_BUDGETS.get(provider_key, DEFAULT_HISTORY_TOKEN_BUDGET)


def estimate_text_tokens(text: Any) -> int:
    """Approximate token count (~4 chars per token) across string or block payloads."""
    if not text:
        return 0
    if isinstance(text, str):
        return max(1, len(text) // 4) if text else 0
    try:
        serialized = json.dumps(text, default=str)
    except Exception:
        serialized = str(text)
    return max(1, len(serialized) // 4)


def estimate_messages_tokens(messages: Sequence[BaseMessage]) -> int:
    """Estimate total token footprint for a sequence of LangChain messages."""
    total = 0
    for msg in messages:
        total += estimate_text_tokens(getattr(msg, "content", ""))
        tool_calls = getattr(msg, "tool_calls", None)
        if tool_calls:
            total += estimate_text_tokens(tool_calls)
    return total


# ── Doom-Loop Detector (OpenCode + Manus inspired) ───────────────────────────


@dataclass
class DoomLoopDetector:
    """Detects runaway identical tool repetitions without blocking legitimate re-checks."""

    max_consecutive_identical: int = 2
    max_stale_repeats: int = 3
    max_identical_errors: int = 3
    _last_key: Optional[tuple[str, str]] = None
    _consecutive_count: int = 0
    _stale_counts: dict[tuple[str, str], int] = field(default_factory=dict)
    _error_counts: dict[tuple[str, str], int] = field(default_factory=dict)

    @staticmethod
    def normalize_key(tool_name: str, args: Any) -> tuple[str, str]:
        try:
            serialized = json.dumps(args, sort_keys=True, default=str)
        except (TypeError, ValueError):
            serialized = str(args)
        return (tool_name, serialized)

    def check_before_call(self, tool_name: str, args: Any) -> Optional[str]:
        """Return an intervention message if the call looks like a doom loop, else None."""
        key = self.normalize_key(tool_name, args)

        if key == self._last_key:
            self._consecutive_count += 1
        else:
            self._last_key = key
            self._consecutive_count = 1

        self._stale_counts[key] = self._stale_counts.get(key, 0) + 1

        if self._consecutive_count > self.max_consecutive_identical:
            return (
                f"[System: Doom-loop guard triggered — `{tool_name}` was called "
                f"{self._consecutive_count} times consecutively with identical arguments. "
                "Stop repeating the same call; change parameters, try a different tool, or synthesize your answer.]"
            )

        if self._stale_counts[key] > self.max_stale_repeats:
            return (
                f"[System: You have already run `{tool_name}` with identical arguments "
                f"{self._stale_counts[key] - 1} times with no intervening file edits. "
                "Try a different search/file or respond with what you have observed.]"
            )
        return None

    def record_result(self, tool_name: str, output: str, is_mutating: bool = False) -> Optional[str]:
        """Track tool errors and clear stale read/check caches when workspace state changes."""
        if is_mutating:
            self._stale_counts.clear()
            self._error_counts.clear()
            return None

        stripped = (output or "").lstrip()
        is_failure = (
            stripped.startswith("[Error")
            or stripped.startswith("[Tool error")
            or "[Exit code:" in output
        )
        if not is_failure:
            return None

        sig = (tool_name, stripped[:160])
        self._error_counts[sig] = self._error_counts.get(sig, 0) + 1
        if self._error_counts[sig] >= self.max_identical_errors:
            return (
                "\n[System: This tool has failed "
                f"{self._error_counts[sig]} times with the same error. "
                "Read the error carefully and change strategy rather than retrying unchanged.]"
            )
        return None


# ── Workspace Instructions (AGENTS.md & lazy SKILL.md index) ────────────────

_SKILL_HEADER_RE = re.compile(r"^---\s*\n(.*?)\n---", re.DOTALL)


def parse_skill_frontmatter(path: str, raw_text: str) -> dict[str, str]:
    """Extract name and concise description from a SKILL.md file header."""
    name = path.rsplit("/", 2)[-2] if "/" in path else path
    desc = ""

    match = _SKILL_HEADER_RE.match(raw_text.lstrip())
    if match:
        header = match.group(1)
        for line in header.splitlines():
            stripped = line.strip()
            if stripped.startswith("name:") and ":" in stripped:
                val = stripped.split(":", 1)[1].strip().strip("'\"")
                if val:
                    name = val
            elif stripped.startswith("description:") and ":" in stripped:
                val = stripped.split(":", 1)[1].strip().strip("'\"")
                if val:
                    desc = val

    if not desc:
        for line in raw_text.splitlines():
            s = line.strip().lstrip("#").strip()
            if s and not s.startswith("---"):
                desc = s
                break

    return {"name": name[:64], "description": desc[:200], "path": path}


def format_instructions_block(
    agents_sections: list[tuple[str, str]],
    skills_index: list[dict[str, str]],
    max_chars: int = MAX_INSTRUCTIONS_CHARS,
) -> str:
    """Format hierarchical AGENTS.md and SKILL.md index deterministically."""
    if not agents_sections and not skills_index:
        return ""

    parts: list[str] = []
    remaining = max_chars

    if agents_sections:
        parts.append("## Project Instructions (`AGENTS.md`)")
        for rel_path, body in agents_sections:
            cleaned = body.strip()
            if not cleaned:
                continue
            header = f"### From `{rel_path}`\n"
            budget = max(0, remaining - len(header) - 64)
            if budget < 80:
                break
            if len(cleaned) > budget:
                cleaned = cleaned[:budget] + "\n... (truncated)"
            section = f"{header}{cleaned}"
            parts.append(section)
            remaining -= len(section)

    if skills_index and remaining > 200:
        skill_lines = ["## Workspace Skills (`.ica/skills`) — call `read_file(path)` only if relevant:"]
        for sk in skills_index[:20]:
            line = f"- **{sk['name']}** (`{sk['path']}`): {sk['description']}"
            if len(line) + 1 > remaining:
                break
            skill_lines.append(line)
            remaining -= len(line) + 1
        if len(skill_lines) > 1:
            parts.append("\n".join(skill_lines))

    return "\n\n".join(parts)


async def load_workspace_instructions(
    container_id: str,
    focus_paths: Optional[list[str]] = None,
    timeout: float = 2.5,
) -> str:
    """Discover AGENTS.md and .ica/skills/*/SKILL.md inside a running workspace container."""
    if not container_id:
        return ""

    # Determine candidate directories along focus_paths (shallow to deep)
    cand_dirs: list[str] = ["."]
    for fp in focus_paths or []:
        norm = fp.replace("\\", "/").strip("/")
        parts = norm.split("/")[:-1]
        cur = ""
        for part in parts:
            cur = f"{cur}/{part}" if cur else part
            if cur not in cand_dirs:
                cand_dirs.append(cur)

    # Single compact python/shell script via sh to collect bounded text in one docker exec
    agents_targets = " ".join(
        shlex.quote(f"{d}/AGENTS.md" if d != "." else "AGENTS.md")
        for d in cand_dirs[:10]
    )
    script = (
        "cd /workspace 2>/dev/null || exit 0; "
        "for f in " + agents_targets + " .ica/instructions.md; do "
        'if [ -f "$f" ]; then echo "===AGENTS:$f==="; head -c 8192 "$f"; echo ""; fi; '
        "done; "
        "for s in .ica/skills/*/SKILL.md .agents/skills/*/SKILL.md; do "
        'if [ -f "$s" ]; then echo "===SKILL:$s==="; head -n 25 "$s"; echo ""; fi; '
        "done"
    )

    try:
        proc = await asyncio.create_subprocess_exec(
            "docker",
            "exec",
            container_id,
            "/bin/sh",
            "-c",
            script,
            stdout=asyncio.subprocess.PIPE,
            stderr=asyncio.subprocess.PIPE,
        )
    except Exception:
        return ""

    try:
        stdout_b, _ = await asyncio.wait_for(proc.communicate(), timeout=timeout)
    except (asyncio.TimeoutError, Exception):
        with suppress(ProcessLookupError):
            proc.kill()
        with suppress(Exception):
            await proc.wait()
        return ""

    if proc.returncode != 0 or not stdout_b:
        return ""

    raw = stdout_b.decode("utf-8", errors="replace")
    agents_sections: list[tuple[str, str]] = []
    skills_index: list[dict[str, str]] = []

    current_kind: Optional[str] = None
    current_path = ""
    buf: list[str] = []

    def _flush():
        if current_kind == "AGENTS" and buf:
            agents_sections.append((current_path, "\n".join(buf)))
        elif current_kind == "SKILL" and buf:
            skills_index.append(parse_skill_frontmatter(current_path, "\n".join(buf)))

    for line in raw.splitlines():
        if line.startswith("===AGENTS:") and line.endswith("==="):
            _flush()
            current_kind = "AGENTS"
            current_path = line[len("===AGENTS:") : -3]
            buf = []
        elif line.startswith("===SKILL:") and line.endswith("==="):
            _flush()
            current_kind = "SKILL"
            current_path = line[len("===SKILL:") : -3]
            buf = []
        else:
            buf.append(line)
    _flush()

    return format_instructions_block(agents_sections, skills_index)


# ── Two-Stage Context Compaction ─────────────────────────────────────────────

_UNRESOLVED_MARKERS = ("[Error", "[Tool error", "[Exit code:", "Traceback", "FAIL")


def _is_error_observation(content: str) -> bool:
    return any(marker in content for marker in _UNRESOLVED_MARKERS)


def prune_stale_tool_messages(
    messages: list[BaseMessage],
    keep_recent: int = 4,
    prune_threshold_chars: int = 500,
) -> list[BaseMessage]:
    """Stage 1 compaction: shrink old large read/search observations while keeping errors intact."""
    cutoff = max(0, len(messages) - keep_recent)
    pruned: list[BaseMessage] = []

    for idx, msg in enumerate(messages):
        if idx < cutoff and isinstance(msg, ToolMessage):
            content_str = msg.content if isinstance(msg.content, str) else str(msg.content)
            if (
                len(content_str) > prune_threshold_chars
                and (msg.name or "") in {"read_file", "read_file_lines", "list_files", "search_code", "find_files", "semantic_search"}
                and not _is_error_observation(content_str)
            ):
                first_line = content_str.splitlines()[0][:120]
                tombstone = (
                    f"[Compacted earlier {msg.name} observation: {first_line} "
                    f"({len(content_str)} chars) — re-read if needed]"
                )
                pruned.append(
                    ToolMessage(
                        content=tombstone,
                        name=msg.name,
                        tool_call_id=msg.tool_call_id,
                    )
                )
                continue
        pruned.append(msg)

    return pruned


def _safe_tail_start(messages: list[BaseMessage], min_keep_tail: int) -> int:
    """Find a cut index so we never orphan a ToolMessage from its AIMessage."""
    target = max(1, len(messages) - min_keep_tail)
    while target < len(messages) and isinstance(messages[target], ToolMessage):
        target += 1
    # Also avoid cutting immediately before an AIMessage if walking backward is safer:
    if target >= len(messages):
        target = max(1, len(messages) - min_keep_tail)
        while target > 1 and isinstance(messages[target], ToolMessage):
            target -= 1
    return target


def _deterministic_compact_summary(older: Sequence[BaseMessage]) -> str:
    """Fallback non-LLM summary preserving files, commands, and open errors."""
    goals: list[str] = []
    actions: list[str] = []
    errors: list[str] = []

    for msg in older:
        text = msg.content if isinstance(msg.content, str) else str(msg.content)
        if isinstance(msg, HumanMessage) and text.strip():
            goals.append(text.strip()[:200])
        elif isinstance(msg, AIMessage) and getattr(msg, "tool_calls", None):
            for tc in msg.tool_calls:
                name = tc.get("name", "tool")
                args = tc.get("args", {})
                target = args.get("path") or args.get("command") or args.get("query") or ""
                actions.append(f"{name}({str(target)[:80]})")
        elif isinstance(msg, ToolMessage) and _is_error_observation(text):
            errors.append(f"{msg.name}: {text[:240]}")

    lines = ["<compacted_state>"]
    if goals:
        lines.append(f"Goal(s): {' | '.join(goals[-2:])}")
    if actions:
        lines.append(f"Recent tool calls: {', '.join(actions[-12:])}")
    if errors:
        lines.append("Unresolved errors:\n- " + "\n- ".join(errors[-4:]))
    lines.append("</compacted_state>")
    return "\n".join(lines)


async def compact_in_flight_messages(
    messages: list[BaseMessage],
    token_budget: int,
    llm: Optional[Any] = None,
    instructions_block: str = "",
) -> tuple[list[BaseMessage], bool]:
    """Two-stage compaction returning (compacted_messages, did_compact)."""
    if estimate_messages_tokens(messages) <= token_budget:
        return messages, False

    # Stage 1: zero-LLM tombstone pruning of old read/search results
    stage1 = prune_stale_tool_messages(messages, keep_recent=6)
    if estimate_messages_tokens(stage1) <= token_budget:
        return stage1, True

    # Stage 2: structured summary of older turns while keeping head SystemMessage + tail
    head: list[BaseMessage] = []
    start_idx = 0
    if stage1 and isinstance(stage1[0], SystemMessage):
        head.append(stage1[0])
        start_idx = 1

    tail_idx = max(start_idx + 1, _safe_tail_start(stage1, min_keep_tail=6))
    older = stage1[start_idx:tail_idx]
    tail = stage1[tail_idx:]

    if not older:
        return stage1, stage1 != messages

    summary_text = ""
    if llm is not None:
        try:
            transcript_parts: list[str] = []
            for m in older[-24:]:
                role = m.__class__.__name__.replace("Message", "")
                raw = m.content if isinstance(m.content, str) else str(m.content)
                transcript_parts.append(f"[{role}] {raw[:800]}")
            summary_prompt = [
                SystemMessage(
                    content=(
                        "Compress this coding session transcript into a concise structured handoff block "
                        "preserving: 1) User goal, 2) Exact files modified/created, 3) Test/command outputs "
                        "and exact unresolved errors/stack traces, 4) Next pending step. Be factual and concise."
                    )
                ),
                HumanMessage(content="\n\n".join(transcript_parts)),
            ]
            resp = await llm.ainvoke(summary_prompt)
            raw_content = getattr(resp, "content", "")
            summary_text = raw_content if isinstance(raw_content, str) else str(raw_content)
        except Exception as exc:
            logger.warning("LLM compaction failed (%s); falling back to deterministic summary", exc)

    if not summary_text.strip():
        summary_text = _deterministic_compact_summary(older)

    reinjected_rules = f"\n\n{instructions_block}" if instructions_block else ""
    compacted_msg = HumanMessage(
        content=f"[Compacted Prior Turn Context]\n{summary_text.strip()}{reinjected_rules}"
    )
    return [*head, compacted_msg, *tail], True
