"""Tree-sitter AST Chunking, Contextual Enrichment & Code Sparse Vectorizer (Phase 5 + 2026 RAG)."""
from __future__ import annotations

import logging
import math
import re
import zlib
from collections import Counter
from pathlib import Path
from typing import Any, Optional

logger = logging.getLogger(__name__)

_EXT_TO_TS_LANG: dict[str, str] = {
    ".py": "python",
    ".pyw": "python",
    ".js": "javascript",
    ".jsx": "javascript",
    ".mjs": "javascript",
    ".cjs": "javascript",
    ".ts": "typescript",
    ".mts": "typescript",
    ".cts": "typescript",
    ".tsx": "tsx",
    ".go": "go",
    ".rs": "rust",
    ".java": "java",
    ".c": "c",
    ".h": "c",
    ".cpp": "cpp",
    ".cc": "cpp",
    ".cxx": "cpp",
    ".hpp": "cpp",
    ".cs": "csharp",
    ".rb": "ruby",
    ".php": "php",
    ".sh": "bash",
    ".bash": "bash",
    ".html": "html",
    ".css": "css",
    ".scss": "scss",
    ".json": "json",
    ".yaml": "yaml",
    ".yml": "yaml",
    ".sql": "sql",
    ".md": "markdown",
    ".swift": "swift",
    ".kt": "kotlin",
    ".scala": "scala",
}

_LANG_ALIASES: dict[str, str] = {
    "py": "python",
    "js": "javascript",
    "jsx": "javascript",
    "ts": "typescript",
    "rb": "ruby",
    "rs": "rust",
    "sh": "bash",
    "shell": "bash",
    "yml": "yaml",
    "c++": "cpp",
    "c#": "csharp",
    "cs": "csharp",
}

# Tree-sitter-language-pack grammar support check
try:
    import tree_sitter_language_pack as _tslp

    _TSLP_AVAILABLE = True
except ImportError:
    _tslp = None  # type: ignore[assignment]
    _TSLP_AVAILABLE = False

_IDENT_RE = re.compile(r"[A-Za-z_][A-Za-z0-9_]*|[0-9]+")
_CAMEL_SPLIT_RE = re.compile(r"(?<=[a-z0-9])(?=[A-Z])|(?<=[A-Z])(?=[A-Z][a-z])")
_STOP_WORDS = frozenset(
    {
        "the",
        "and",
        "for",
        "with",
        "from",
        "this",
        "that",
        "return",
        "none",
        "null",
        "true",
        "false",
        "self",
        "cls",
        "const",
        "let",
        "var",
        "def",
        "class",
        "function",
        "import",
        "export",
        "async",
        "await",
    }
)


def normalize_ts_language(language: Optional[str] = None, file_path: str = "") -> Optional[str]:
    """Resolve canonical tree-sitter-language-pack identifier from extension or label."""
    if file_path:
        ext = Path(file_path.replace("\\", "/")).suffix.lower()
        if ext in _EXT_TO_TS_LANG:
            return _EXT_TO_TS_LANG[ext]
    if not language:
        return None
    low = language.strip().lower()
    if low == "typescript" and file_path.lower().endswith(".tsx"):
        return "tsx"
    return _LANG_ALIASES.get(low, low)


def tokenize_code_terms(text: str) -> list[tuple[str, float]]:
    """Tokenize source code or queries preserving exact identifiers + camel/snake sub-terms."""
    if not text:
        return []
    weighted: list[tuple[str, float]] = []
    for raw in _IDENT_RE.findall(text):
        low = raw.lower()
        if len(low) < 2 and not raw.isdigit():
            continue
        if low in _STOP_WORDS:
            continue
        # Higher weight on exact full identifier (e.g., verify_jwt_token / getUserByEmail)
        weighted.append((low, 1.5))

        # Decompose snake_case and camelCase sub-tokens for cross-matching
        for underscore_part in raw.split("_"):
            if not underscore_part:
                continue
            camel_parts = _CAMEL_SPLIT_RE.split(underscore_part)
            for part in camel_parts:
                sub = part.lower()
                if len(sub) >= 2 and sub != low and sub not in _STOP_WORDS:
                    weighted.append((sub, 0.75))
    return weighted


def compute_code_sparse_vector(text: str, max_terms: int = 256) -> tuple[list[int], list[float]]:
    """Build deterministic Qdrant-compatible (indices, values) sparse vector for code search."""
    term_weights: dict[int, float] = {}
    counts: Counter[int] = Counter()
    boost_by_idx: dict[int, float] = {}

    for term, weight in tokenize_code_terms(text):
        idx = zlib.crc32(term.encode("utf-8")) & 0x7FFFFFFF
        counts[idx] += 1
        boost_by_idx[idx] = max(boost_by_idx.get(idx, 0.0), weight)

    if not counts:
        return [], []

    for idx, tf in counts.items():
        # Sublinear BM25-like term frequency scaled by identifier exactness
        term_weights[idx] = (1.0 + math.log1p(tf)) * boost_by_idx[idx]

    # Sort descending by weight and trim tail, then sort ascending by index for Qdrant
    top_items = sorted(term_weights.items(), key=lambda kv: (-kv[1], kv[0]))[:max_terms]
    top_items.sort(key=lambda kv: kv[0])
    return [idx for idx, _ in top_items], [float(round(val, 5)) for _, val in top_items]


def _flatten_structure_items(items: Any, parent_name: Optional[str] = None) -> list[dict[str, Any]]:
    """Flatten nested tree-sitter-language-pack StructureItem trees into lookup entries."""
    out: list[dict[str, Any]] = []
    if not items:
        return out
    for item in items:
        name = getattr(item, "name", None)
        kind_obj = getattr(item, "kind", None)
        kind_str = str(kind_obj).split(".")[-1].lower() if kind_obj is not None else "symbol"
        span = getattr(item, "span", None)
        start_1 = (getattr(span, "start_line", 0) + 1) if span is not None else 1
        end_1 = (getattr(span, "end_line", 0) + 1) if span is not None else start_1
        sig = getattr(item, "signature", None) or ""
        out.append(
            {
                "name": name,
                "kind": kind_str,
                "parent": parent_name,
                "start_line": start_1,
                "end_line": end_1,
                "signature": sig[:160],
            }
        )
        children = getattr(item, "children", None)
        if children:
            out.extend(_flatten_structure_items(children, parent_name=name or parent_name))
    return out


def _match_chunk_symbol(
    start_line: int,
    end_line: int,
    flat_structs: list[dict[str, Any]],
    symbols_defined: list[str],
) -> tuple[Optional[str], Optional[str], Optional[str]]:
    """Find best enclosing or defined symbol metadata for a 1-indexed line span."""
    overlapping = [
        s
        for s in flat_structs
        if s["name"] and not (s["end_line"] < start_line or s["start_line"] > end_line)
    ]
    if overlapping:
        # Prefer innermost definition if one contains another, otherwise first top-level hit
        best = max(
            overlapping,
            key=lambda s: (
                1 if s["start_line"] >= start_line and s["end_line"] <= end_line else 0,
                -(s["end_line"] - s["start_line"]),
            ),
        )
        return best["name"], best["kind"], best["parent"]

    if symbols_defined:
        return symbols_defined[0], "symbol", None
    return None, None, None


def _trim_chunk_lines(raw_text: str, base_start_line: int) -> tuple[str, int, int]:
    """Strip leading/trailing empty lines while keeping exact 1-indexed line numbers."""
    lines = raw_text.splitlines()
    if not lines:
        return "", base_start_line, base_start_line

    first = 0
    while first < len(lines) and not lines[first].strip():
        first += 1
    if first == len(lines):
        return "", base_start_line, base_start_line

    last = len(lines) - 1
    while last > first and not lines[last].strip():
        last -= 1

    trimmed = "\n".join(lines[first : last + 1])
    return trimmed, base_start_line + first, base_start_line + last


def build_contextual_chunk_text(
    chunk: dict[str, Any],
    file_path: str = "",
    language: Optional[str] = None,
) -> str:
    """Create Contextual Retrieval text prepending file, scope, symbol & import context."""
    header_parts: list[str] = []
    if file_path:
        header_parts.append(f"File: {file_path}")
    if language:
        header_parts.append(f"Language: {language}")
    if chunk.get("parent_scope"):
        header_parts.append(f"Scope: {chunk['parent_scope']}")
    if chunk.get("symbol_name"):
        kind = chunk.get("symbol_kind") or "symbol"
        header_parts.append(f"Symbol: {kind} {chunk['symbol_name']}")
    if chunk.get("imports_summary"):
        header_parts.append(f"Imports: {chunk['imports_summary']}")

    lines_label = f"Lines: {chunk.get('start_line', 1)}-{chunk.get('end_line', 1)}"
    header_parts.append(lines_label)
    header = " | ".join(header_parts)
    return f"{header}\n---\n{chunk['content']}"


def chunk_code_lines(
    content: str,
    chunk_size: int = 50,
    overlap: int = 10,
    file_path: str = "",
    language: Optional[str] = None,
) -> list[dict[str, Any]]:
    """Deterministic sliding-window line chunker (fallback & sub-splitter for giant nodes)."""
    lines = content.splitlines()
    chunks: list[dict[str, Any]] = []
    step = max(1, chunk_size - overlap)
    i = 0
    while i < len(lines):
        end = min(i + chunk_size, len(lines))
        chunk_content = "\n".join(lines[i:end])
        if chunk_content.strip():
            trimmed, s_line, e_line = _trim_chunk_lines(chunk_content, i + 1)
            if trimmed:
                item: dict[str, Any] = {
                    "content": trimmed,
                    "start_line": s_line,
                    "end_line": e_line,
                    "symbol_name": None,
                    "symbol_kind": None,
                    "parent_scope": None,
                    "imports_summary": None,
                }
                item["contextual_content"] = build_contextual_chunk_text(
                    item, file_path=file_path, language=language
                )
                chunks.append(item)
        if end >= len(lines):
            break
        i += step
    return chunks


def chunk_code_ast(
    content: str,
    file_path: str = "",
    language: Optional[str] = None,
    chunk_max_chars: int = 1800,
    fallback_lines: int = 50,
    fallback_overlap: int = 10,
) -> list[dict[str, Any]]:
    """Split code along Tree-sitter AST boundaries with contextual headers and line accuracy."""
    if not content or not content.strip():
        return []

    ts_lang = normalize_ts_language(language, file_path)
    if not _TSLP_AVAILABLE or not ts_lang:
        return chunk_code_lines(
            content,
            chunk_size=fallback_lines,
            overlap=fallback_overlap,
            file_path=file_path,
            language=language or ts_lang,
        )

    try:
        proc_res = _tslp.process(
            content,
            _tslp.ProcessConfig(
                language=ts_lang,
                chunk_max_size=chunk_max_chars,
            ),
        )
    except Exception as exc:
        logger.debug("AST chunking unavailable for '%s' (%s): %s", file_path, ts_lang, exc)
        return chunk_code_lines(
            content,
            chunk_size=fallback_lines,
            overlap=fallback_overlap,
            file_path=file_path,
            language=language or ts_lang,
        )

    ast_chunks = getattr(proc_res, "chunks", None) or []
    if not ast_chunks:
        return chunk_code_lines(
            content,
            chunk_size=fallback_lines,
            overlap=fallback_overlap,
            file_path=file_path,
            language=language or ts_lang,
        )

    flat_structs = _flatten_structure_items(getattr(proc_res, "structure", None))
    import_items: list[str] = []
    for imp in getattr(proc_res, "imports", None) or []:
        src = (getattr(imp, "source", "") or "").strip()
        if src:
            import_items.append(src)
    imports_summary = "; ".join(import_items[:6])[:240] if import_items else None

    max_hard_chars = max(chunk_max_chars * 2, 3600)
    results: list[dict[str, Any]] = []

    for c in ast_chunks:
        raw_chunk = getattr(c, "content", "") or ""
        if not raw_chunk.strip():
            continue

        base_start_1 = int(getattr(c, "start_line", 0)) + 1
        trimmed, start_1, end_1 = _trim_chunk_lines(raw_chunk, base_start_1)
        if not trimmed:
            continue

        meta = getattr(c, "metadata", None)
        syms_defined = list(getattr(meta, "symbols_defined", []) or []) if meta else []
        sym_name, sym_kind, parent_scope = _match_chunk_symbol(
            start_1, end_1, flat_structs, syms_defined
        )

        # If a single AST node is huge (e.g. giant class/monolith), sub-split cleanly preserving lines
        if len(trimmed) > max_hard_chars:
            sub_lines = trimmed.splitlines()
            step = max(1, fallback_lines - fallback_overlap)
            idx = 0
            while idx < len(sub_lines):
                sub_end = min(idx + fallback_lines, len(sub_lines))
                sub_body = "\n".join(sub_lines[idx:sub_end])
                sub_trimmed, sub_s, sub_e = _trim_chunk_lines(sub_body, start_1 + idx)
                if sub_trimmed:
                    sub_sym, sub_kind, sub_parent = _match_chunk_symbol(
                        sub_s, sub_e, flat_structs, syms_defined
                    )
                    entry: dict[str, Any] = {
                        "content": sub_trimmed,
                        "start_line": sub_s,
                        "end_line": sub_e,
                        "symbol_name": sub_sym or sym_name,
                        "symbol_kind": sub_kind or sym_kind,
                        "parent_scope": sub_parent or parent_scope,
                        "imports_summary": imports_summary,
                        "symbols_defined": syms_defined[:12],
                    }
                    entry["contextual_content"] = build_contextual_chunk_text(
                        entry, file_path=file_path, language=language or ts_lang
                    )
                    results.append(entry)
                if sub_end >= len(sub_lines):
                    break
                idx += step
            continue

        entry = {
            "content": trimmed,
            "start_line": start_1,
            "end_line": end_1,
            "symbol_name": sym_name,
            "symbol_kind": sym_kind,
            "parent_scope": parent_scope,
            "imports_summary": imports_summary,
            "symbols_defined": syms_defined[:12],
        }
        entry["contextual_content"] = build_contextual_chunk_text(
            entry, file_path=file_path, language=language or ts_lang
        )
        results.append(entry)

    return results
