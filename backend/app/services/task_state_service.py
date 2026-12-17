"""Durable Structured Task State & Context Reset Tracking (`/workspace/.ica/task_state.json`, Phase 6).

Stores compact milestone state outside the LLM context window so long multi-step
tasks (30-60 iterations) can undergo controlled context resets without losing
what was requested, which files were modified, or which verification checks passed.
"""
from __future__ import annotations

import base64
import json
import logging
import shlex
from dataclasses import asdict, dataclass, field
from datetime import datetime, timezone
from typing import Any, Optional

from app.services.shadow_git import _run_container_script

logger = logging.getLogger(__name__)

TASK_STATE_PATH = "/workspace/.ica/task_state.json"
TASK_STATE_TMP_PATH = "/workspace/.ica/task_state.json.tmp"


@dataclass
class TaskState:
    """Structured persistent state for an ongoing workspace coding task."""

    goal: str = ""
    phase: str = "in_progress"  # in_progress | completed | cancelled | error
    steps_completed: list[str] = field(default_factory=list)
    current_step: str = ""
    modified_files: list[str] = field(default_factory=list)
    verified_checks: list[str] = field(default_factory=list)
    open_blockers: list[str] = field(default_factory=list)
    reset_count: int = 0
    updated_at: str = ""

    def record_step(self, description: str) -> None:
        text = " ".join(str(description or "").split())[:180]
        if not text:
            return
        if not self.steps_completed or self.steps_completed[-1] != text:
            self.steps_completed.append(text)
            if len(self.steps_completed) > 25:
                self.steps_completed = self.steps_completed[-25:]

    def record_modified_file(self, path: str) -> None:
        norm = str(path or "").strip().lstrip("/")
        if not norm:
            return
        if norm not in self.modified_files:
            self.modified_files.append(norm)
            if len(self.modified_files) > 40:
                self.modified_files = self.modified_files[-40:]

    def record_check(self, summary: str) -> None:
        text = " ".join(str(summary or "").split())[:180]
        if not text:
            return
        if not self.verified_checks or self.verified_checks[-1] != text:
            self.verified_checks.append(text)
            if len(self.verified_checks) > 20:
                self.verified_checks = self.verified_checks[-20:]

    def set_blocker(self, blocker: str) -> None:
        text = " ".join(str(blocker or "").split())[:180]
        if text and text not in self.open_blockers:
            self.open_blockers.append(text)
            if len(self.open_blockers) > 10:
                self.open_blockers = self.open_blockers[-10:]

    def to_dict(self) -> dict[str, Any]:
        return asdict(self)

    @classmethod
    def from_dict(cls, data: dict[str, Any]) -> "TaskState":
        if not isinstance(data, dict):
            return cls()
        return cls(
            goal=str(data.get("goal") or ""),
            phase=str(data.get("phase") or "in_progress"),
            steps_completed=[str(x) for x in (data.get("steps_completed") or [])][:25],
            current_step=str(data.get("current_step") or ""),
            modified_files=[str(x) for x in (data.get("modified_files") or [])][:40],
            verified_checks=[str(x) for x in (data.get("verified_checks") or [])][:20],
            open_blockers=[str(x) for x in (data.get("open_blockers") or [])][:10],
            reset_count=int(data.get("reset_count") or 0),
            updated_at=str(data.get("updated_at") or ""),
        )


def parse_task_state(raw_json: str) -> Optional[TaskState]:
    """Parse raw JSON text from `/workspace/.ica/task_state.json`, ignoring invalid input."""
    if not raw_json or not raw_json.strip():
        return None
    try:
        parsed = json.loads(raw_json)
    except json.JSONDecodeError:
        return None
    if not isinstance(parsed, dict):
        return None
    return TaskState.from_dict(parsed)


def format_task_state_block(state: TaskState, *, max_chars: int = 1800) -> str:
    """Format a compact `<task_state>` anchor block for context resets and long runs."""
    lines: list[str] = ["<task_state>"]
    if state.goal:
        lines.append(f"Goal: {state.goal[:300]}")
    lines.append(f"Phase: {state.phase} | Context Resets: {state.reset_count}")
    if state.current_step:
        lines.append(f"Current step: {state.current_step[:200]}")
    if state.modified_files:
        lines.append("Modified files:")
        for fpath in state.modified_files[-15:]:
            lines.append(f"- {fpath}")
    if state.verified_checks:
        lines.append("Checks run:")
        for chk in state.verified_checks[-8:]:
            lines.append(f"- {chk}")
    if state.steps_completed:
        lines.append("Recent completed steps:")
        for step in state.steps_completed[-10:]:
            lines.append(f"- {step}")
    if state.open_blockers:
        lines.append("Open blockers:")
        for blk in state.open_blockers[-5:]:
            lines.append(f"- {blk}")
    lines.append("</task_state>")
    rendered = "\n".join(lines)
    if len(rendered) > max_chars:
        rendered = rendered[: max_chars - 20].rstrip() + "\n...</task_state>"
    return rendered


async def load_task_state(container_id: str, timeout: float = 1.5) -> Optional[TaskState]:
    """Read `/workspace/.ica/task_state.json` from the workspace container if present."""
    if not container_id:
        return None
    script = f"if [ -f {shlex.quote(TASK_STATE_PATH)} ]; then head -c 16384 {shlex.quote(TASK_STATE_PATH)}; fi"
    code, out, _ = await _run_container_script(container_id, script, timeout=timeout)
    if code != 0 or not out.strip():
        return None
    return parse_task_state(out)


async def save_task_state(container_id: str, state: TaskState, timeout: float = 2.0) -> bool:
    """Persist `/workspace/.ica/task_state.json` atomically inside the workspace container."""
    if not container_id:
        return False
    state.updated_at = datetime.now(timezone.utc).isoformat()
    payload = json.dumps(state.to_dict(), indent=2, ensure_ascii=False)
    encoded = base64.b64encode(payload.encode("utf-8", errors="replace")).decode("ascii")
    script = (
        "mkdir -p /workspace/.ica && "
        f"printf '%s' {shlex.quote(encoded)} | base64 -d > {shlex.quote(TASK_STATE_TMP_PATH)} && "
        f"mv {shlex.quote(TASK_STATE_TMP_PATH)} {shlex.quote(TASK_STATE_PATH)}"
    )
    code, _, err = await _run_container_script(container_id, script, timeout=timeout)
    if code != 0:
        logger.debug("Non-fatal task_state write skipped (code=%s): %s", code, err[:200])
        return False
    return True
