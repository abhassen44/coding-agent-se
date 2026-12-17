"""Aider-Style Tree-Sitter Personalized PageRank Repo Map (Phase 5).

Parses workspace source files with Tree-sitter, extracts symbol definitions, signatures,
and cross-file identifier references/imports, ranks files via personalized PageRank
biased toward open/focused files, and packs top architectural signatures into a strict
token budget.
"""
from __future__ import annotations

import asyncio
from collections import Counter, defaultdict
from contextlib import suppress
import logging
import re
import time
from typing import Any, Optional

from app.services.ast_chunker import _flatten_structure_items, normalize_ts_language

logger = logging.getLogger(__name__)

try:
    import tree_sitter_language_pack as _tslp
    from tree_sitter import Parser, Query, QueryCursor

    _TS_AVAILABLE = True
except ImportError:
    _tslp = None  # type: ignore[assignment]
    _TS_AVAILABLE = False

DEFAULT_REPO_MAP_TOKENS = 1100
_CACHE_TTL_SECONDS = 25.0
_MAX_FILES_SCANNED = 85
_MAX_FILE_BYTES = 24_576
_REPO_MAP_CACHE: dict[str, tuple[float, str]] = {}
_FALLBACK_IDENT_RE = re.compile(r"\b[A-Za-z_][A-Za-z0-9_]{2,}\b")


def invalidate_repo_map_cache(container_id: Optional[str]) -> None:
    """Clear cached repo map for a container after file mutations."""
    if not container_id:
        return
    keys = [k for k in _REPO_MAP_CACHE if k.startswith(f"{container_id}:")]
    for k in keys:
        _REPO_MAP_CACHE.pop(k, None)


def extract_file_symbols_and_refs(
    rel_path: str, content: str
) -> tuple[list[dict[str, Any]], Counter[str], list[str]]:
    """Extract (definitions_with_signatures, reference_counts, import_sources) for one file."""
    ts_lang = normalize_ts_language(file_path=rel_path)
    if not ts_lang or not _TS_AVAILABLE or not content.strip():
        return [], Counter(), []

    definitions: list[dict[str, Any]] = []
    ref_counts: Counter[str] = Counter()
    import_sources: list[str] = []

    try:
        proc_res = _tslp.process(
            content,
            _tslp.ProcessConfig(language=ts_lang, chunk_max_size=4000),
        )
        definitions = _flatten_structure_items(getattr(proc_res, "structure", None))
        for imp in getattr(proc_res, "imports", None) or []:
            src = (getattr(imp, "source", "") or "").strip()
            if src:
                import_sources.append(src)
            for item in getattr(imp, "items", None) or []:
                if isinstance(item, str) and len(item) >= 2:
                    ref_counts[item] += 2
    except Exception as exc:
        logger.debug("Structure extraction skipped for %s: %s", rel_path, exc)

    # Extract call/type references via Tree-sitter tags query
    try:
        lang_obj = _tslp.get_language(ts_lang)
        tags_q_src = _tslp.get_tags_query(ts_lang)
        if tags_q_src:
            parser = Parser(lang_obj)
            tree = parser.parse(content.encode("utf-8", errors="replace"))
            query = Query(lang_obj, tags_q_src)
            cursor = QueryCursor(query)
            captures = cursor.captures(tree.root_node)
            def_names = {d["name"] for d in definitions if d.get("name")}
            for cap_name, nodes in captures.items():
                if not cap_name.startswith("reference."):
                    continue
                for node in nodes:
                    text = (node.text or b"").decode("utf-8", errors="ignore").strip()
                    if text and len(text) >= 2 and text not in def_names:
                        ref_counts[text] += 1
        elif definitions:
            def_names = {d["name"] for d in definitions if d.get("name")}
            for tok in _FALLBACK_IDENT_RE.findall(content):
                if tok not in def_names:
                    ref_counts[tok] += 1
    except Exception as exc:
        logger.debug("Tags query reference extraction skipped for %s: %s", rel_path, exc)

    return definitions, ref_counts, import_sources


def _personalized_pagerank(
    nodes: list[str],
    edges: dict[str, dict[str, float]],
    personalization: dict[str, float],
    damping: float = 0.85,
    iterations: int = 25,
) -> dict[str, float]:
    """Compute personalized PageRank over the file dependency graph in pure Python."""
    if not nodes:
        return {}
    n = len(nodes)
    p_sum = sum(personalization.get(u, 0.0) for u in nodes)
    pers = {
        u: (personalization.get(u, 0.0) / p_sum if p_sum > 0 else 1.0 / n)
        for u in nodes
    }
    ranks = dict(pers)

    # Precompute outgoing edge weights
    out_totals = {u: sum(edges.get(u, {}).values()) for u in nodes}

    for _ in range(iterations):
        next_ranks = {u: (1.0 - damping) * pers[u] for u in nodes}
        dangling_mass = 0.0
        for u in nodes:
            tot = out_totals[u]
            if tot <= 0.0:
                dangling_mass += ranks[u]
                continue
            share = damping * ranks[u] / tot
            for v, weight in edges[u].items():
                next_ranks[v] += share * weight
        if dangling_mass > 0.0:
            for u in nodes:
                next_ranks[u] += damping * dangling_mass * pers[u]
        ranks = next_ranks

    return ranks


def _format_file_entry(rel_path: str, defs: list[dict[str, Any]], max_defs: int) -> str:
    """Format one file and its top symbol definitions concisely."""
    if not defs or max_defs <= 0:
        return f"{rel_path}"

    lines = [f"{rel_path}:"]
    shown = 0
    for item in defs:
        name = item.get("name")
        if not name:
            continue
        sig = (item.get("signature") or name).strip()
        indent = "    " if item.get("parent") else "  "
        lines.append(f"{indent}- {sig} (L{item.get('start_line', 1)})")
        shown += 1
        if shown >= max_defs:
            break
    return "\n".join(lines)


def build_repo_map_from_files(
    files_content: dict[str, str],
    focus_paths: Optional[list[str]] = None,
    max_tokens: int = DEFAULT_REPO_MAP_TOKENS,
) -> str:
    """Rank repository files via personalized PageRank and pack top signatures within budget."""
    if not files_content:
        return ""

    file_defs: dict[str, list[dict[str, Any]]] = {}
    file_refs: dict[str, Counter[str]] = {}
    file_imports: dict[str, list[str]] = {}
    symbol_owners: dict[str, set[str]] = defaultdict(set)

    for raw_path, content in sorted(files_content.items()):
        norm_path = raw_path.replace("\\", "/").lstrip("./")
        defs, refs, imps = extract_file_symbols_and_refs(norm_path, content)
        file_defs[norm_path] = defs
        file_refs[norm_path] = refs
        file_imports[norm_path] = imps
        for d in defs:
            name = d.get("name")
            if name and len(name) >= 2:
                symbol_owners[name].add(norm_path)

    nodes = list(file_defs.keys())
    if not nodes:
        return ""

    edges: dict[str, dict[str, float]] = {u: defaultdict(float) for u in nodes}
    stem_to_paths: dict[str, list[str]] = defaultdict(list)
    for path in nodes:
        stem = path.rsplit("/", 1)[-1].rsplit(".", 1)[0]
        if stem and stem not in ("index", "__init__", "main"):
            stem_to_paths[stem].append(path)

    for src in nodes:
        # Cross-file symbol reference edges (inversely weighted by definition fan-out)
        for sym, count in file_refs[src].items():
            owners = symbol_owners.get(sym)
            if not owners:
                continue
            weight = min(count, 5) / (len(owners) ** 1.15)
            for dst in owners:
                if dst != src:
                    edges[src][dst] += weight

        # Direct import path stem edges
        for imp_str in file_imports[src]:
            for stem, candidates in stem_to_paths.items():
                if stem in imp_str:
                    for dst in candidates:
                        if dst != src:
                            edges[src][dst] += 1.5

    focus_set = {
        fp.replace("\\", "/").lstrip("./")
        for fp in (focus_paths or [])
        if fp and fp.strip()
    }
    personalization = {
        u: (5.0 if u in focus_set else (1.2 if file_defs[u] else 0.3))
        for u in nodes
    }
    ranks = _personalized_pagerank(nodes, edges, personalization)

    ordered = sorted(
        nodes,
        key=lambda u: (1 if u in focus_set else 0, ranks.get(u, 0.0), len(file_defs[u])),
        reverse=True,
    )

    max_chars = max(600, max_tokens * 4)
    entries: list[str] = []
    used_chars = len("<repo_map>\n</repo_map>")

    for path in ordered:
        defs = file_defs[path]
        defs_cap = 14 if path in focus_set else 8
        block = _format_file_entry(path, defs, max_defs=defs_cap)
        if used_chars + len(block) + 2 > max_chars:
            # Try fitting fewer symbols before dropping the file completely
            compact_block = _format_file_entry(path, defs, max_defs=2)
            if used_chars + len(compact_block) + 2 <= max_chars:
                entries.append(compact_block)
                used_chars += len(compact_block) + 2
            elif used_chars + len(path) + 2 <= max_chars and len(entries) < 25:
                entries.append(path)
                used_chars += len(path) + 2
            continue
        entries.append(block)
        used_chars += len(block) + 2

    if not entries:
        return ""

    return "<repo_map>\n" + "\n".join(entries) + "\n</repo_map>"


async def load_workspace_repo_map(
    container_id: str,
    focus_paths: Optional[list[str]] = None,
    max_tokens: int = DEFAULT_REPO_MAP_TOKENS,
    timeout: float = 4.0,
) -> str:
    """Collect source files from container `/workspace` in one exec call and build Repo Map."""
    if not container_id:
        return ""

    focus_key = ",".join(sorted(focus_paths or []))
    cache_key = f"{container_id}:{focus_key}:{max_tokens}"
    now = time.monotonic()
    cached = _REPO_MAP_CACHE.get(cache_key)
    if cached and (now - cached[0]) < _CACHE_TTL_SECONDS:
        return cached[1]

    script = (
        "cd /workspace 2>/dev/null || exit 0; "
        "find . -maxdepth 5 -type f "
        r"\( -name '*.py' -o -name '*.ts' -o -name '*.tsx' -o -name '*.js' -o -name '*.jsx' "
        r"-o -name '*.go' -o -name '*.rs' -o -name '*.java' \) "
        "-not -path '*/.git/*' -not -path '*/node_modules/*' -not -path '*/.next/*' "
        "-not -path '*/dist/*' -not -path '*/build/*' -not -path '*/__pycache__/*' "
        "-not -path '*/.venv/*' -not -path '*/.ica/*' "
        f"-size -{_MAX_FILE_BYTES}c 2>/dev/null | head -n {_MAX_FILES_SCANNED} | "
        "while IFS= read -r f; do "
        '  echo "===ICA_MAP_FILE:${f#./}==="; '
        f'  head -c {_MAX_FILE_BYTES} "$f" 2>/dev/null; '
        '  echo ""; '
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

    if getattr(proc, "returncode", 1) != 0 or not stdout_b:
        return ""

    raw = stdout_b.decode("utf-8", errors="replace")
    files_content: dict[str, str] = {}
    cur_path: Optional[str] = None
    buf: list[str] = []

    for line in raw.splitlines():
        if line.startswith("===ICA_MAP_FILE:") and line.endswith("==="):
            if cur_path is not None and buf:
                files_content[cur_path] = "\n".join(buf)
            cur_path = line[len("===ICA_MAP_FILE:") : -3].strip()
            buf = []
        else:
            buf.append(line)
    if cur_path is not None and buf:
        files_content[cur_path] = "\n".join(buf)

    repo_map = await asyncio.to_thread(
        build_repo_map_from_files,
        files_content,
        focus_paths,
        max_tokens,
    )
    if len(_REPO_MAP_CACHE) > 64:
        _REPO_MAP_CACHE.clear()
    _REPO_MAP_CACHE[cache_key] = (now, repo_map)
    return repo_map
