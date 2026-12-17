"""Isolated Shadow Git Checkpointing, Diffing & /undo /redo (Phase 4).

Maintains `/workspace/.ica/shadow.git` cleanly separated from the user's own `.git/`
repository so every mutating agent turn can be safely inspected or reverted.
"""
from __future__ import annotations

import asyncio
import json
import logging
import shlex
from contextlib import suppress
from dataclasses import dataclass, field
from typing import Optional

logger = logging.getLogger(__name__)

SHADOW_GIT_DIR = "/workspace/.ica/shadow.git"
WORK_TREE = "/workspace"
_DEFAULT_EXCLUDES = ".git/\n.git\n.ica/\n.ica\nnode_modules/\n__pycache__/\n.next/\ndist/\n.venv/\n"


@dataclass
class CheckpointStatus:
    """Summary of available undo/redo snapshots and pending working-tree diff."""

    available: bool = False
    can_undo: bool = False
    can_redo: bool = False
    undo_count: int = 0
    redo_count: int = 0
    changed_files: list[str] = field(default_factory=list)
    diff: str = ""


@dataclass
class UndoRedoResult:
    """Outcome of restoring a previous or undone workspace checkpoint."""

    restored: bool
    can_undo: bool
    can_redo: bool
    changed_files: list[str] = field(default_factory=list)
    message: str = ""


async def _run_container_script(
    container_id: str, script: str, timeout: float = 15.0
) -> tuple[int, str, str]:
    """Execute a POSIX shell script inside a workspace container without raising."""
    if not container_id:
        return 1, "", "no container"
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
    except Exception as exc:
        return 1, "", str(exc)

    try:
        out_b, err_b = await asyncio.wait_for(proc.communicate(), timeout=timeout)
    except (asyncio.TimeoutError, Exception) as exc:
        with suppress(ProcessLookupError):
            proc.kill()
        with suppress(Exception):
            await proc.wait()
        return 1, "", str(exc)

    return (
        proc.returncode if proc.returncode is not None else 1,
        out_b.decode("utf-8", errors="replace"),
        err_b.decode("utf-8", errors="replace"),
    )


def _init_clause() -> str:
    """POSIX shell snippet initializing shadow.git + exclusions + baseline commit."""
    return (
        f"GD={shlex.quote(SHADOW_GIT_DIR)}; "
        f"WT={shlex.quote(WORK_TREE)}; "
        'command -v git >/dev/null 2>&1 || { echo "NO_GIT"; exit 0; }; '
        'mkdir -p "$GD"; '
        'if [ ! -f "$GD/HEAD" ]; then '
        '  git --git-dir="$GD" --work-tree="$WT" init -q; '
        '  mkdir -p "$GD/info"; '
        f'  printf %s {shlex.quote(_DEFAULT_EXCLUDES)} > "$GD/info/exclude"; '
        '  git --git-dir="$GD" --work-tree="$WT" add -A; '
        '  git --git-dir="$GD" --work-tree="$WT" -c user.name=ICA -c user.email=ica@local '
        '    commit -q --allow-empty -m "baseline"; '
        "fi; "
        'mkdir -p "$GD/info"; '
        f'if [ ! -f "$GD/info/exclude" ]; then printf %s {shlex.quote(_DEFAULT_EXCLUDES)} > "$GD/info/exclude"; fi; '
    )


async def capture_pre_turn_snapshot(
    container_id: str, label: str = "pre-turn"
) -> Optional[str]:
    """Snapshot current workspace files before an agent turn mutates anything."""
    safe_label = re_sanitize_label(label)
    script = (
        "set -e; "
        + _init_clause()
        + 'if [ -n "$(git --git-dir="$GD" --work-tree="$WT" status --porcelain)" ]; then '
        '  git --git-dir="$GD" --work-tree="$WT" add -A; '
        f'  git --git-dir="$GD" --work-tree="$WT" -c user.name=ICA -c user.email=ica@local commit -q -m {shlex.quote(safe_label)}; '
        "fi; "
        'SHA=$(git --git-dir="$GD" rev-parse HEAD); '
        'LAST=$(tail -n 1 "$GD/ica_undo" 2>/dev/null || true); '
        'if [ "$SHA" != "$LAST" ]; then printf "%s\\n" "$SHA" >> "$GD/ica_undo"; fi; '
        ': > "$GD/ica_redo"; '
        'printf "SNAPSHOT:%s\\n" "$SHA"'
    )
    rc, stdout, stderr = await _run_container_script(container_id, script)
    if rc != 0:
        logger.debug("Shadow git capture failed (rc=%s): %s", rc, stderr.strip())
        return None
    for line in stdout.splitlines():
        if line.startswith("SNAPSHOT:"):
            return line[len("SNAPSHOT:") :].strip()
    return None


def re_sanitize_label(label: str) -> str:
    cleaned = "".join(ch if ch.isalnum() or ch in (" ", "-", "_", ".", ":") else "_" for ch in (label or "turn"))
    return cleaned.strip()[:72] or "turn"


async def undo_snapshot(container_id: str) -> UndoRedoResult:
    """Restore workspace to the previous pre-turn snapshot and push current state to redo."""
    script = (
        "set -e; "
        + _init_clause()
        + 'if [ ! -s "$GD/ica_undo" ]; then '
        '  echo "JSON:{\\"restored\\":false,\\"can_undo\\":false,\\"can_redo\\":$([ -s "$GD/ica_redo" ] && echo true || echo false),\\"changed_files\\":[],\\"message\\":\\"No snapshots available to undo.\\"}"; '
        "  exit 0; "
        "fi; "
        'if [ -n "$(git --git-dir="$GD" --work-tree="$WT" status --porcelain)" ]; then '
        '  git --git-dir="$GD" --work-tree="$WT" add -A; '
        '  git --git-dir="$GD" --work-tree="$WT" -c user.name=ICA -c user.email=ica@local commit -q -m "pre-undo-state"; '
        "fi; "
        'CUR=$(git --git-dir="$GD" rev-parse HEAD); '
        'TARGET=$(tail -n 1 "$GD/ica_undo"); '
        # Avoid popping a stack top identical to current clean HEAD if an earlier snapshot exists
        'LINES=$(wc -l < "$GD/ica_undo" | tr -d " "); '
        'if [ "$TARGET" = "$CUR" ] && [ "$LINES" -gt 1 ]; then '
        '  awk \'NR>1{print prev}{prev=$0}\' "$GD/ica_undo" > "$GD/ica_undo.tmp" && mv "$GD/ica_undo.tmp" "$GD/ica_undo"; '
        '  TARGET=$(tail -n 1 "$GD/ica_undo"); '
        "fi; "
        'if [ "$TARGET" = "$CUR" ]; then '
        '  awk \'NR>1{print prev}{prev=$0}\' "$GD/ica_undo" > "$GD/ica_undo.tmp" && mv "$GD/ica_undo.tmp" "$GD/ica_undo"; '
        '  echo "JSON:{\\"restored\\":false,\\"can_undo\\":$([ -s "$GD/ica_undo" ] && echo true || echo false),\\"can_redo\\":$([ -s "$GD/ica_redo" ] && echo true || echo false),\\"changed_files\\":[],\\"message\\":\\"Workspace already matches the latest snapshot.\\"}"; '
        "  exit 0; "
        "fi; "
        'LAST_REDO=$(tail -n 1 "$GD/ica_redo" 2>/dev/null || true); '
        'if [ "$CUR" != "$LAST_REDO" ]; then printf "%s\\n" "$CUR" >> "$GD/ica_redo"; fi; '
        'awk \'NR>1{print prev}{prev=$0}\' "$GD/ica_undo" > "$GD/ica_undo.tmp" && mv "$GD/ica_undo.tmp" "$GD/ica_undo"; '
        'FILES=$(git --git-dir="$GD" diff --name-only "$CUR" "$TARGET" | paste -sd, - || true); '
        'git --git-dir="$GD" --work-tree="$WT" checkout -qf "$TARGET"; '
        'git --git-dir="$GD" --work-tree="$WT" checkout -qB main; '
        'printf "UNDONE:%s:%s:%s\\n" "$([ -s "$GD/ica_undo" ] && echo 1 || echo 0)" "$([ -s "$GD/ica_redo" ] && echo 1 || echo 0)" "$FILES"'
    )
    rc, stdout, stderr = await _run_container_script(container_id, script, timeout=20.0)
    if rc != 0:
        return UndoRedoResult(
            restored=False,
            can_undo=False,
            can_redo=False,
            message=f"Undo failed: {stderr.strip() or 'git error'}",
        )
    if "NO_GIT" in stdout:
        return UndoRedoResult(
            restored=False,
            can_undo=False,
            can_redo=False,
            message="Git is not installed inside workspace container.",
        )
    for line in stdout.splitlines():
        if line.startswith("JSON:"):
            data = json.loads(line[5:])
            return UndoRedoResult(**data)
        if line.startswith("UNDONE:"):
            parts = line.split(":", 3)
            can_u = parts[1] == "1"
            can_r = parts[2] == "1"
            files = [f for f in (parts[3] if len(parts) > 3 else "").split(",") if f]
            return UndoRedoResult(
                restored=True,
                can_undo=can_u,
                can_redo=can_r,
                changed_files=files,
                message=f"Reverted {len(files)} file(s) to previous snapshot." if files else "Workspace restored.",
            )
    return UndoRedoResult(restored=False, can_undo=False, can_redo=False, message="No snapshot state changed.")


async def redo_snapshot(container_id: str) -> UndoRedoResult:
    """Re-apply the most recently undone workspace snapshot."""
    script = (
        "set -e; "
        + _init_clause()
        + 'if [ ! -s "$GD/ica_redo" ]; then '
        '  echo "JSON:{\\"restored\\":false,\\"can_undo\\":$([ -s "$GD/ica_undo" ] && echo true || echo false),\\"can_redo\\":false,\\"changed_files\\":[],\\"message\\":\\"Nothing to redo.\\"}"; '
        "  exit 0; "
        "fi; "
        'if [ -n "$(git --git-dir="$GD" --work-tree="$WT" status --porcelain)" ]; then '
        '  git --git-dir="$GD" --work-tree="$WT" add -A; '
        '  git --git-dir="$GD" --work-tree="$WT" -c user.name=ICA -c user.email=ica@local commit -q -m "pre-redo-state"; '
        "fi; "
        'CUR=$(git --git-dir="$GD" rev-parse HEAD); '
        'TARGET=$(tail -n 1 "$GD/ica_redo"); '
        'awk \'NR>1{print prev}{prev=$0}\' "$GD/ica_redo" > "$GD/ica_redo.tmp" && mv "$GD/ica_redo.tmp" "$GD/ica_redo"; '
        'LAST_UNDO=$(tail -n 1 "$GD/ica_undo" 2>/dev/null || true); '
        'if [ "$CUR" != "$LAST_UNDO" ]; then printf "%s\\n" "$CUR" >> "$GD/ica_undo"; fi; '
        'FILES=$(git --git-dir="$GD" diff --name-only "$CUR" "$TARGET" | paste -sd, - || true); '
        'git --git-dir="$GD" --work-tree="$WT" checkout -qf "$TARGET"; '
        'git --git-dir="$GD" --work-tree="$WT" checkout -qB main; '
        'printf "REDONE:%s:%s:%s\\n" "$([ -s "$GD/ica_undo" ] && echo 1 || echo 0)" "$([ -s "$GD/ica_redo" ] && echo 1 || echo 0)" "$FILES"'
    )
    rc, stdout, stderr = await _run_container_script(container_id, script, timeout=20.0)
    if rc != 0:
        return UndoRedoResult(
            restored=False,
            can_undo=False,
            can_redo=False,
            message=f"Redo failed: {stderr.strip() or 'git error'}",
        )
    if "NO_GIT" in stdout:
        return UndoRedoResult(
            restored=False,
            can_undo=False,
            can_redo=False,
            message="Git is not installed inside workspace container.",
        )
    for line in stdout.splitlines():
        if line.startswith("JSON:"):
            data = json.loads(line[5:])
            return UndoRedoResult(**data)
        if line.startswith("REDONE:"):
            parts = line.split(":", 3)
            can_u = parts[1] == "1"
            can_r = parts[2] == "1"
            files = [f for f in (parts[3] if len(parts) > 3 else "").split(",") if f]
            return UndoRedoResult(
                restored=True,
                can_undo=can_u,
                can_redo=can_r,
                changed_files=files,
                message=f"Re-applied changes to {len(files)} file(s)." if files else "Workspace restored.",
            )
    return UndoRedoResult(restored=False, can_undo=False, can_redo=False, message="Nothing to redo.")


async def get_checkpoint_status(container_id: str) -> CheckpointStatus:
    """Return current shadow Git undo/redo counts and diff since latest snapshot."""
    script = (
        f"GD={shlex.quote(SHADOW_GIT_DIR)}; "
        f"WT={shlex.quote(WORK_TREE)}; "
        'if [ ! -f "$GD/HEAD" ]; then echo "UNINIT"; exit 0; fi; '
        'U=$( [ -f "$GD/ica_undo" ] && wc -l < "$GD/ica_undo" | tr -d " " || echo 0 ); '
        'R=$( [ -f "$GD/ica_redo" ] && wc -l < "$GD/ica_redo" | tr -d " " || echo 0 ); '
        'BASE=$(tail -n 1 "$GD/ica_undo" 2>/dev/null || git --git-dir="$GD" rev-parse HEAD); '
        'CUR=$(git --git-dir="$GD" rev-parse HEAD); '
        'CHANGED=$(git --git-dir="$GD" --work-tree="$WT" status --porcelain | cut -c4- | paste -sd, - || true); '
        'if [ -z "$CHANGED" ] && [ "$BASE" != "$CUR" ]; then '
        '  CHANGED=$(git --git-dir="$GD" diff --name-only "$BASE" "$CUR" | paste -sd, - || true); '
        'fi; '
        'printf "STATUS:%s:%s:%s\\n" "$U" "$R" "$CHANGED"; '
        'git --git-dir="$GD" --work-tree="$WT" diff "$BASE" 2>/dev/null | head -c 16000 || true'
    )
    rc, stdout, _ = await _run_container_script(container_id, script)
    if rc != 0 or not stdout or stdout.strip() == "UNINIT":
        return CheckpointStatus()

    lines = stdout.splitlines()
    status_line = next((l for l in lines if l.startswith("STATUS:")), None)
    if not status_line:
        return CheckpointStatus()
    parts = status_line.split(":", 3)
    undo_cnt = int(parts[1]) if len(parts) > 1 and parts[1].isdigit() else 0
    redo_cnt = int(parts[2]) if len(parts) > 2 and parts[2].isdigit() else 0
    changed_raw = parts[3] if len(parts) > 3 else ""
    changed_files = [f.strip() for f in changed_raw.split(",") if f.strip()]

    idx = lines.index(status_line)
    diff_body = "\n".join(lines[idx + 1 :]).strip()
    return CheckpointStatus(
        available=True,
        can_undo=(undo_cnt > 1) or (undo_cnt == 1 and bool(changed_files)),
        can_redo=redo_cnt > 0,
        undo_count=undo_cnt,
        redo_count=redo_cnt,
        changed_files=changed_files,
        diff=diff_body,
    )
