"""ACI Patching, Paginated File Formatting, and Head/Tail Log Spooling (Phase 2)."""
from __future__ import annotations

import difflib
import re
from typing import Any, Optional

DEFAULT_READ_MAX_LINES = 250
DEFAULT_READ_MAX_CHARS = 14_000
DEFAULT_CMD_MAX_CHARS = 3_500
DEFAULT_CMD_HEAD_CHARS = 700
DEFAULT_CMD_TAIL_CHARS = 2_500

_SEARCH_REPLACE_RE = re.compile(
    r"<<<<<<<\s*SEARCH\r?\n(.*?)\r?\n=======\r?\n(.*?)\r?\n>>>>>>>\s*REPLACE",
    re.DOTALL,
)


class PatchError(ValueError):
    """Raised when a patch cannot be applied cleanly and unambiguously."""


def format_paginated_file(
    path: str,
    content: str,
    offset: int = 1,
    limit: Optional[int] = None,
    max_chars: int = DEFAULT_READ_MAX_CHARS,
) -> str:
    """Format file content with 1-indexed line numbers, bounded by line limit and max_chars."""
    lines = content.splitlines()
    total_lines = len(lines)
    if total_lines == 0:
        return f"File: {path} (0 lines, empty)"

    start_idx = max(0, (offset or 1) - 1)
    if start_idx >= total_lines:
        return (
            f"[Offset {offset} is beyond end of '{path}' ({total_lines} lines). "
            f"Pass offset=1 to read from the beginning.]"
        )

    effective_limit = limit if (limit is not None and limit > 0) else DEFAULT_READ_MAX_LINES
    end_idx = min(total_lines, start_idx + effective_limit)

    selected_lines: list[str] = []
    char_count = 0
    actual_end = start_idx

    for idx in range(start_idx, end_idx):
        formatted = f"{idx + 1}: {lines[idx]}"
        if selected_lines and char_count + len(formatted) + 1 > max_chars:
            break
        if not selected_lines and len(formatted) > max_chars:
            formatted = formatted[:max_chars] + "... (line truncated)"
        selected_lines.append(formatted)
        char_count += len(formatted) + 1
        actual_end = idx + 1

    header = f"File: {path} (lines {start_idx + 1}-{actual_end} of {total_lines})"
    body = "\n".join(selected_lines)

    if actual_end < total_lines:
        footer = (
            f"\n\n[Truncated: showing lines {start_idx + 1}-{actual_end} of {total_lines}. "
            f"Call read_file(path={path!r}, offset={actual_end + 1}, limit={effective_limit}) to continue.]"
        )
        return f"{header}\n{body}{footer}"
    return f"{header}\n{body}"


def parse_patch_string(patch_text: str) -> list[dict[str, str]]:
    """Parse SEARCH/REPLACE blocks or unified-diff style hunks into [{old_text, new_text}]."""
    if not patch_text or not patch_text.strip():
        return []

    blocks = _SEARCH_REPLACE_RE.findall(patch_text)
    if blocks:
        return [{"old_text": old, "new_text": new} for old, new in blocks]

    # Try lightweight unified diff hunks (lines starting with ' ', '-', '+')
    hunks: list[dict[str, str]] = []
    old_lines: list[str] = []
    new_lines: list[str] = []
    in_hunk = False

    for line in patch_text.splitlines():
        if line.startswith(("--- ", "+++ ", "*** ")):
            continue
        if line.startswith("@@"):
            if in_hunk and (old_lines or new_lines):
                hunks.append({"old_text": "\n".join(old_lines), "new_text": "\n".join(new_lines)})
            old_lines, new_lines = [], []
            in_hunk = True
            continue
        if in_hunk:
            if line.startswith("-"):
                old_lines.append(line[1:])
            elif line.startswith("+"):
                new_lines.append(line[1:])
            elif line.startswith(" "):
                old_lines.append(line[1:])
                new_lines.append(line[1:])
            elif line == "":
                old_lines.append("")
                new_lines.append("")

    if in_hunk and (old_lines or new_lines):
        hunks.append({"old_text": "\n".join(old_lines), "new_text": "\n".join(new_lines)})

    return hunks


def _closest_line_hint(content: str, needle: str) -> str:
    """Locate the line in `content` most similar to the first non-empty line of `needle`."""
    needle_lines = [ln.strip() for ln in needle.splitlines() if ln.strip()]
    if not needle_lines or not content:
        return ""
    anchor = needle_lines[0]
    best_ratio = 0.0
    best_line_no = 0
    best_text = ""

    for idx, line in enumerate(content.splitlines(), start=1):
        stripped = line.strip()
        if not stripped:
            continue
        ratio = difflib.SequenceMatcher(None, anchor, stripped).ratio()
        if ratio > best_ratio:
            best_ratio = ratio
            best_line_no = idx
            best_text = line[:100]

    if best_ratio >= 0.45 and best_line_no:
        return f" Closest match near line {best_line_no}: `{best_text}`"
    return ""


def _apply_single_hunk(content: str, old_text: str, new_text: str, path: str, hunk_idx: int) -> str:
    """Apply one search/replace hunk atomically with CRLF and trailing-whitespace tolerance."""
    if old_text == "":
        if not content:
            return new_text
        sep = "" if content.endswith(("\n", "\r\n")) else "\n"
        return content + sep + new_text

    # 1) Exact match
    exact_count = content.count(old_text)
    if exact_count == 1:
        return content.replace(old_text, new_text, 1)
    if exact_count > 1:
        raise PatchError(
            f"[Error patching '{path}' (hunk {hunk_idx}): target block appears {exact_count} times. "
            "Include more surrounding lines so the match is unique.]"
        )

    # 2) CRLF normalization attempt if file uses \r\n
    if "\r\n" in content and "\r\n" not in old_text:
        crlf_old = old_text.replace("\n", "\r\n")
        crlf_new = new_text.replace("\n", "\r\n")
        if content.count(crlf_old) == 1:
            return content.replace(crlf_old, crlf_new, 1)

    # 3) Line-wise trailing-whitespace-tolerant match
    content_lines = content.splitlines(keepends=True)
    old_lines = old_text.splitlines()
    if old_lines:
        target_trimmed = [ln.rstrip() for ln in old_lines]
        m = len(target_trimmed)
        matches: list[int] = []
        for i in range(0, len(content_lines) - m + 1):
            window = [content_lines[j].rstrip("\r\n").rstrip() for j in range(i, i + m)]
            if window == target_trimmed:
                matches.append(i)

        if len(matches) == 1:
            pos = matches[0]
            eol = "\r\n" if (content_lines[pos].endswith("\r\n")) else "\n"
            had_trailing_eol = content_lines[pos + m - 1].endswith(("\n", "\r\n"))
            replacement_body = new_text.replace("\r\n", "\n")
            replacement_lines = [ln + eol for ln in replacement_body.split("\n")]
            if not had_trailing_eol and replacement_lines:
                replacement_lines[-1] = replacement_lines[-1].rstrip("\r\n")
            elif new_text == "":
                replacement_lines = []
            updated = content_lines[:pos] + replacement_lines + content_lines[pos + m :]
            return "".join(updated)
        if len(matches) > 1:
            raise PatchError(
                f"[Error patching '{path}' (hunk {hunk_idx}): target block matches {len(matches)} places. "
                "Include more surrounding context lines.]"
            )

    hint = _closest_line_hint(content, old_text)
    raise PatchError(
        f"[Error patching '{path}' (hunk {hunk_idx}): 'old_text' not found. "
        f"Verify exact indentation and surrounding lines with read_file.{hint}]"
    )


def apply_edits_to_text(
    path: str,
    content: str,
    edits: Optional[list[Any]] = None,
    patch: Optional[str] = None,
    old_text: Optional[str] = None,
    new_text: Optional[str] = None,
) -> tuple[str, int]:
    """Apply structured hunks or patch text atomically; returns (updated_text, hunk_count)."""
    normalized_edits: list[dict[str, str]] = []

    if edits:
        for item in edits:
            if isinstance(item, dict):
                old_val = item.get("old_text")
                if old_val is None:
                    old_val = item.get("search", "")
                new_val = item.get("new_text")
                if new_val is None:
                    new_val = item.get("replace", "")
                normalized_edits.append({"old_text": str(old_val), "new_text": str(new_val)})
    elif patch:
        normalized_edits = parse_patch_string(patch)
    elif old_text is not None or new_text is not None:
        normalized_edits = [{"old_text": old_text or "", "new_text": new_text or ""}]

    if not normalized_edits:
        raise PatchError(
            f"[Error patching '{path}': no valid hunks supplied. Provide `edits=[{{\"old_text\": ..., \"new_text\": ...}}]` or `patch` with SEARCH/REPLACE blocks.]"
        )

    working = content
    for idx, hunk in enumerate(normalized_edits, start=1):
        working = _apply_single_hunk(working, hunk["old_text"], hunk["new_text"], path, idx)

    return working, len(normalized_edits)


def format_head_tail_output(
    raw_output: str,
    artifact_path: Optional[str] = None,
    max_chars: int = DEFAULT_CMD_MAX_CHARS,
    head_chars: int = DEFAULT_CMD_HEAD_CHARS,
    tail_chars: int = DEFAULT_CMD_TAIL_CHARS,
) -> str:
    """Keep command output bounded while always preserving the ending traceback/exit summary."""
    if not raw_output or len(raw_output) <= max_chars:
        return raw_output

    omitted = len(raw_output) - head_chars - tail_chars
    if omitted <= 0:
        return raw_output

    saved_note = (
        f"; full log saved to `{artifact_path}` — use read_file to inspect"
        if artifact_path
        else ""
    )
    return (
        f"{raw_output[:head_chars]}\n\n"
        f"... [{omitted} chars omitted{saved_note}] ...\n\n"
        f"{raw_output[-tail_chars:]}"
    )
