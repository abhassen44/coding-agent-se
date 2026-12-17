"""PostToolUse Immediate Syntax, AST & Container Diagnostics Hooks (Phase 5)."""
from __future__ import annotations

import asyncio
from contextlib import suppress
import json
import logging
from pathlib import Path
import shlex
from typing import Any, Optional

from app.services.ast_chunker import normalize_ts_language

logger = logging.getLogger(__name__)

try:
    import tree_sitter_language_pack as _tslp
    from tree_sitter import Parser

    _TS_AVAILABLE = True
except ImportError:
    _tslp = None  # type: ignore[assignment]
    _TS_AVAILABLE = False

_MAX_DIAG_CHARS = 1400


def check_ast_syntax_errors(
    rel_path: str, content: str, max_errors: int = 4
) -> list[str]:
    """Run sub-millisecond host-side Tree-sitter AST parse (or json.loads) on edited text."""
    if not content or not content.strip():
        return []

    ext = Path(rel_path).suffix.lower()
    if ext == ".json":
        try:
            json.loads(content)
            return []
        except json.JSONDecodeError as exc:
            return [f"Line {exc.lineno}, col {exc.colno}: JSON error — {exc.msg}"]

    ts_lang = normalize_ts_language(file_path=rel_path)
    if not ts_lang or not _TS_AVAILABLE:
        return []

    # Only report parse errors on strongly-structured programming languages to avoid prose noise
    if ts_lang not in ("python", "javascript", "typescript", "tsx", "go", "rust", "java", "c", "cpp", "csharp", "ruby", "php"):
        return []

    try:
        lang_obj = _tslp.get_language(ts_lang)
        parser = Parser(lang_obj)
        tree = parser.parse(content.encode("utf-8", errors="replace"))
        root = tree.root_node
        if not root.has_error:
            return []

        findings: list[str] = []
        seen_lines: set[int] = set()

        def _walk(node: Any) -> None:
            if len(findings) >= max_errors:
                return
            if node.type == "ERROR" or node.is_missing:
                line_no = int(node.start_point.row) + 1
                col_no = int(node.start_point.column) + 1
                if line_no not in seen_lines:
                    seen_lines.add(line_no)
                    kind = "missing syntax token" if node.is_missing else "syntax error"
                    snippet = (node.text or b"").decode("utf-8", errors="ignore").splitlines()[0][:60] if node.text else ""
                    detail = f" near `{snippet}`" if snippet else ""
                    findings.append(f"Line {line_no}:{col_no}: AST {kind}{detail}")
                return
            for child in node.children:
                _walk(child)

        _walk(root)
        return findings
    except Exception as exc:
        logger.debug("Host AST syntax check skipped for %s: %s", rel_path, exc)
        return []


def build_container_diagnostic_command(rel_path: str) -> Optional[str]:
    """Return a bounded read-only compiler/syntax check command for `rel_path`, or None."""
    clean = rel_path.replace("\\", "/").lstrip("./")
    if not clean or clean.startswith("/workspace/"):
        clean = clean[len("/workspace/") :] if clean.startswith("/workspace/") else clean
    abs_path = f"/workspace/{clean}"
    q_abs = shlex.quote(abs_path)
    ext = Path(clean).suffix.lower()

    if ext == ".py":
        return (
            "PY=$(command -v python3 || command -v python || true); "
            f'if [ -n "$PY" ]; then "$PY" -m py_compile {q_abs} 2>&1; fi'
        )
    if ext in (".js", ".mjs", ".cjs"):
        return f'if command -v node >/dev/null 2>&1; then node --check {q_abs} 2>&1; fi'
    if ext in (".ts", ".tsx"):
        # Only run tsc when locally installed (never download packages implicitly inside PostToolUse)
        q_clean = shlex.quote(clean)
        return (
            "cd /workspace && "
            "if [ -x ./node_modules/.bin/tsc ]; then "
            f"./node_modules/.bin/tsc --noEmit --pretty false 2>&1 | grep -F -- {q_clean} | head -n 12; "
            "fi"
        )
    if ext == ".json":
        return (
            f'if command -v node >/dev/null 2>&1; then node -e "JSON.parse(require(\'fs\').readFileSync(process.argv[1], \'utf8\'))" {q_abs} 2>&1; '
            f'elif command -v python3 >/dev/null 2>&1; then python3 -m json.tool {q_abs} >/dev/null 2>&1; fi'
        )
    if ext == ".sh":
        return f'sh -n {q_abs} 2>&1'
    if ext == ".go":
        return f'if command -v go >/dev/null 2>&1; then gofmt -e {q_abs} >/dev/null 2>&1; fi'
    return None


async def _run_container_check(
    container_id: str, cmd: str, timeout: float = 4.0
) -> tuple[int, str]:
    if not container_id or not cmd:
        return 0, ""
    try:
        proc = await asyncio.create_subprocess_exec(
            "docker",
            "exec",
            container_id,
            "/bin/sh",
            "-c",
            cmd,
            stdout=asyncio.subprocess.PIPE,
            stderr=asyncio.subprocess.PIPE,
        )
    except Exception:
        return 0, ""

    try:
        out_b, err_b = await asyncio.wait_for(proc.communicate(), timeout=timeout)
    except (asyncio.TimeoutError, Exception):
        with suppress(ProcessLookupError):
            proc.kill()
        with suppress(Exception):
            await proc.wait()
        return 0, ""

    combined = "\n".join(
        part
        for part in (
            out_b.decode("utf-8", errors="replace").strip(),
            err_b.decode("utf-8", errors="replace").strip(),
        )
        if part
    ).strip()
    return proc.returncode or 0, combined


async def evaluate_post_tool_use(
    tool_name: str,
    tool_args: Any,
    tool_output: str,
    *,
    container_id: str = "",
    file_content: Optional[str] = None,
) -> Optional[str]:
    """Run immediate syntax/typecheck feedback after successful file edits (`apply_patch`/`write_file`)."""
    if tool_name not in ("apply_patch", "write_file"):
        return None
    if not tool_output or tool_output.lstrip().startswith(("[Error", "[Tool error", "[Blocked", "[Denied")):
        return None
    if not isinstance(tool_args, dict):
        return None

    rel_path = str(tool_args.get("path") or "").strip()
    if not rel_path:
        return None

    # Skip internal artifact/meta files
    norm_rel = rel_path.replace("\\", "/").lstrip("./")
    if norm_rel.startswith((".ica/", ".git/")):
        return None

    # 1) Fast host-side AST syntax check
    candidate_text = file_content if file_content is not None else tool_args.get("content")
    ast_errors = check_ast_syntax_errors(norm_rel, str(candidate_text)) if isinstance(candidate_text, str) else []

    # 2) Container compiler/syntax diagnostic
    diag_cmd = build_container_diagnostic_command(norm_rel)
    rc, compiler_out = (0, "")
    if container_id and diag_cmd:
        rc, compiler_out = await _run_container_check(container_id, diag_cmd, timeout=4.0)

    # Check compiler diagnostics (bounded by `grep -F` on `.ts`/`.tsx` or exit code on compilers)
    ext = Path(norm_rel).suffix.lower()
    has_compiler_diag = bool(compiler_out) and (rc != 0 or ext in (".ts", ".tsx"))

    sections: list[str] = []
    if has_compiler_diag:
        sections.append(compiler_out[:_MAX_DIAG_CHARS])
    elif ast_errors:
        sections.append("\n".join(ast_errors))

    if not sections:
        return None

    body = "\n".join(sections)[:_MAX_DIAG_CHARS]
    return (
        f"[PostToolUse Diagnostics for `{norm_rel}` — fix these errors immediately:]\n"
        f"{body}"
    )
