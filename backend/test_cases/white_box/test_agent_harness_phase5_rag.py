"""Regression tests for Phase 5 + 2026 Hybrid AST RAG Upgrade:
- Tree-sitter AST chunking, Contextual Retrieval enrichment & code sparse vectorizer
- Modern embedding layer (Gemini MRL/fallback, OpenRouter, Ollama, batching)
- Native Qdrant Hybrid RRF (Dense + Sparse) indexing & search with in-memory QdrantClient
- Aider-style personalized PageRank Repo Map
- PostToolUse immediate AST & container compiler/typecheck diagnostics
"""
from types import SimpleNamespace
from unittest.mock import AsyncMock, MagicMock, patch

import pytest
from langchain_core.messages import AIMessage
from qdrant_client import QdrantClient, models

from app.models.file import File, Repository
from app.services.agent_service import AgentService
from app.services.ast_chunker import (
    build_contextual_chunk_text,
    chunk_code_ast,
    compute_code_sparse_vector,
)
from app.services.diagnostics_hooks import (
    build_container_diagnostic_command,
    check_ast_syntax_errors,
    evaluate_post_tool_use,
)
from app.services.rag_service import RAGService
from app.services.repo_map_service import build_repo_map_from_files, extract_file_symbols_and_refs


# ─────────────────────────────────────────────────────────────────────────────
# 1. Tree-Sitter AST Chunking, Contextual Headers & Code Sparse Vectors
# ─────────────────────────────────────────────────────────────────────────────


def test_ast_chunking_preserves_python_and_ts_symbols_and_builds_contextual_headers():
    py_code = (
        "import jwt\n"
        "from app.core import config\n\n"
        "class TokenVerifier:\n"
        "    def verify_session(self, token: str) -> bool:\n"
        "        return bool(token)\n\n"
        "def helper_cleanup(x: int) -> int:\n"
        "    return x + 1\n"
    )
    chunks = chunk_code_ast(py_code, file_path="backend/auth/tokens.py", language="python", chunk_max_chars=130)
    assert len(chunks) >= 2
    joined_lines = "\n".join(c["content"] for c in chunks)
    assert "verify_session" in joined_lines
    assert "helper_cleanup" in joined_lines
    assert all(1 <= c["start_line"] <= c["end_line"] for c in chunks)

    # Contextual header includes path, symbol/scope, imports while keeping raw chunk clean
    has_meta = any(c.get("symbol_name") for c in chunks)
    assert has_meta
    ctx = build_contextual_chunk_text(chunks[-1], file_path="backend/auth/tokens.py", language="python")
    assert "File: backend/auth/tokens.py" in ctx
    assert "Language: python" in ctx

    # TypeScript AST chunking also preserves symbols cleanly
    ts_code = (
        "import { apiClient } from './api';\n"
        "export class WorkspacePanel {\n"
        "  openTab(path: string): void { apiClient.read(path); }\n"
        "}\n"
    )
    ts_chunks = chunk_code_ast(ts_code, file_path="frontend/WorkspacePanel.tsx", language="typescript")
    assert ts_chunks
    assert any(c.get("symbol_name") in ("WorkspacePanel", "openTab") for c in ts_chunks)


def test_sparse_code_vectorizer_splits_camel_and_snake_case_deterministically():
    idx1, vals1 = compute_code_sparse_vector("def verifySessionToken(user_id): return check_jwt_signature()")
    idx2, vals2 = compute_code_sparse_vector("verifySessionToken check_jwt_signature")
    assert idx1 and idx2
    # Sorted strictly ascending for Qdrant SparseVector contract
    assert idx1 == sorted(idx1)
    # Query tokens overlap indexed function & snake_case tokens
    assert set(idx2).issubset(set(idx1))
    assert all(v > 0 for v in vals1 + vals2)


# ─────────────────────────────────────────────────────────────────────────────
# 2. Modern Hybrid RRF RAG (In-Memory QdrantClient + Mocked Embeddings)
# ─────────────────────────────────────────────────────────────────────────────


@pytest.mark.asyncio
async def test_rag_hybrid_rrf_indexing_search_and_legacy_recreation(db, test_user, monkeypatch):
    # Use small deterministic MRL dimension with real in-memory QdrantClient
    monkeypatch.setattr("app.services.rag_service.settings.embedding_dimension", 8)
    monkeypatch.setattr("app.services.rag_service.settings.qdrant_collection", "ica_test_hybrid_v2")
    monkeypatch.setattr("app.services.rag_service._SHARED_QDRANT_CLIENT", None)
    monkeypatch.setattr("app.services.rag_service._SHARED_GENAI_CLIENT", None)

    mem_qdrant = QdrantClient(":memory:")
    # Seed a legacy unnamed-vector collection first to verify recreate_on_mismatch upgrade
    mem_qdrant.create_collection(
        collection_name="ica_test_hybrid_v2",
        vectors_config=models.VectorParams(size=3072, distance=models.Distance.COSINE),
    )

    with patch("app.services.rag_service.QdrantClient", return_value=mem_qdrant):
        rag = RAGService(db)
        assert rag._supports_hybrid is False  # mismatched legacy detected without data loss
        rag._ensure_collection(recreate_on_mismatch=True)
        assert rag._supports_hybrid is True

    # Seed owned repo + code file
    repo = Repository(name="auth-svc", owner_id=test_user.id, url="https://github.com/x/auth")
    db.add(repo)
    await db.flush()
    f = File(
        name="verifier.py",
        path="backend/verifier.py",
        size=180,
        language="python",
        repository_id=repo.id,
        owner_id=test_user.id,
        storage_path="/tmp/verifier.py",
    )
    db.add(f)
    await db.commit()
    await db.refresh(f)

    code = (
        "class TokenManager:\n"
        "    def verify_session_hmac(self, raw_tok: str) -> bool:\n"
        "        return raw_tok.startswith('v2_')\n\n"
        "def render_welcome_banner() -> str:\n"
        "    return 'hello world'\n"
    )

    async def fake_batch_embed(texts, is_query=False):
        out = []
        for t in texts:
            if "verify_session_hmac" in t or "hmac" in t.lower():
                out.append([1.0, 0.0, 0.0, 0.0, 0.0, 0.0, 0.0, 0.0])
            else:
                out.append([0.0, 1.0, 0.0, 0.0, 0.0, 0.0, 0.0, 0.0])
        return out

    monkeypatch.setattr(rag, "generate_embeddings_batch", fake_batch_embed)
    monkeypatch.setattr(rag, "chunk_code", lambda content, **kw: chunk_code_ast(content, chunk_max_chars=95, **kw))

    indexed = await rag.index_file(f, code)
    assert indexed >= 2

    hits = await rag.search("verify_session_hmac", top_k=2, repository_id=repo.id, owner_id=test_user.id)
    assert hits
    assert hits[0].file_path == "backend/verifier.py"
    assert "verify_session_hmac" in hits[0].chunk.content
    assert hits[0].symbol_name in ("TokenManager", "verify_session_hmac")

    ctx = await rag.get_context_for_chat("verify_session_hmac", repository_id=repo.id, owner_id=test_user.id)
    assert "backend/verifier.py" in ctx.context
    assert ctx.chunks[0].symbol_name is not None


def test_gemini_embed_falls_back_from_embedding2_to_embedding001_with_code_task_type(db, monkeypatch):
    monkeypatch.setattr("app.services.rag_service.settings.embedding_model", "gemini-embedding-2")
    monkeypatch.setattr("app.services.rag_service.settings.embedding_dimension", 1536)

    with patch("app.services.rag_service.QdrantClient", side_effect=RuntimeError("no qdrant")):
        rag = RAGService(db)

    calls: list[tuple[str, object]] = []

    class FakeModels:
        def embed_content(self, *, model, contents, config):
            calls.append((model, getattr(config, "task_type", None)))
            if model == "gemini-embedding-2":
                raise RuntimeError("model not enabled for key")
            return SimpleNamespace(embeddings=[SimpleNamespace(values=[0.1] * 1536)])

    rag._genai_client = SimpleNamespace(models=FakeModels())
    vecs = rag._embed_gemini_sync(["verify jwt token"], is_query=True)

    assert vecs is not None and len(vecs[0]) == 1536
    assert calls[0] == ("gemini-embedding-2", None)
    assert calls[1] == ("models/gemini-embedding-001", "CODE_RETRIEVAL_QUERY")


@pytest.mark.asyncio
async def test_rag_supports_openrouter_and_ollama_embedding_providers(db, monkeypatch):
    with patch("app.services.rag_service.QdrantClient", side_effect=RuntimeError("no qdrant")):
        rag = RAGService(db)

    class FakeResp:
        def __init__(self, status_code, payload):
            self.status_code = status_code
            self._payload = payload
            self.text = ""

        def json(self):
            return self._payload

    async def fake_or_post(self, url, headers=None, json=None):
        assert "openrouter.ai" in url
        return FakeResp(200, {"data": [{"index": 0, "embedding": [0.25, 0.75]}]})

    monkeypatch.setattr("app.services.rag_service.settings.embedding_provider", "openrouter")
    monkeypatch.setattr("app.services.rag_service.settings.openrouter_api_key", "or-key")
    with patch("app.services.rag_service.httpx.AsyncClient.post", fake_or_post):
        or_vecs = await rag.generate_embeddings_batch(["def a(): pass"], is_query=False)
    assert or_vecs == [[0.25, 0.75]]

    async def fake_ollama_post(self, url, json=None):
        assert "/api/embed" in url
        return FakeResp(200, {"embeddings": [[0.5, 0.5]]})

    monkeypatch.setattr("app.services.rag_service.settings.embedding_provider", "ollama")
    with patch("app.services.rag_service.httpx.AsyncClient.post", fake_ollama_post):
        ol_vecs = await rag.generate_embeddings_batch(["search query"], is_query=True)
    assert ol_vecs == [[0.5, 0.5]]


# ─────────────────────────────────────────────────────────────────────────────
# 3. Aider-Style Tree-Sitter Personalized PageRank Repo Map
# ─────────────────────────────────────────────────────────────────────────────


def test_repo_map_ranks_focused_and_referenced_modules_over_isolated_files():
    files = {
        "backend/core/tokens.py": (
            "def sign_session_jwt(user_id: int) -> str:\n"
            "    return str(user_id)\n\n"
            "def decode_session_jwt(token: str) -> dict:\n"
            "    return {'sub': token}\n"
        ),
        "backend/api/auth_routes.py": (
            "from backend.core.tokens import sign_session_jwt, decode_session_jwt\n\n"
            "def login_endpoint(uid: int) -> str:\n"
            "    tok = sign_session_jwt(uid)\n"
            "    decode_session_jwt(tok)\n"
            "    return tok\n"
        ),
        "backend/misc/unused_banner.py": (
            "def print_ascii_banner() -> None:\n"
            "    print('banner')\n"
        ),
    }

    defs, refs, imps = extract_file_symbols_and_refs("backend/api/auth_routes.py", files["backend/api/auth_routes.py"])
    assert any(d["name"] == "login_endpoint" for d in defs)
    assert "sign_session_jwt" in refs
    assert imps

    repo_map = build_repo_map_from_files(files, focus_paths=["backend/api/auth_routes.py"], max_tokens=200)
    assert "<repo_map>" in repo_map
    assert "backend/api/auth_routes.py" in repo_map
    assert "backend/core/tokens.py" in repo_map
    assert "sign_session_jwt" in repo_map
    # Focused file appears before unrelated file
    assert repo_map.index("backend/api/auth_routes.py") < repo_map.index("backend/misc/unused_banner.py")


# ─────────────────────────────────────────────────────────────────────────────
# 4. PostToolUse Immediate AST & Container Compiler Diagnostics
# ─────────────────────────────────────────────────────────────────────────────


@pytest.mark.asyncio
async def test_post_tool_use_catches_syntax_errors_via_ast_and_compiler():
    # Host AST check detects broken Python and broken TypeScript without container
    py_errs = check_ast_syntax_errors("app/broken.py", "def bad(x:\n    return x\n")
    assert py_errs and "Line 1:" in py_errs[0]

    ts_errs = check_ast_syntax_errors("src/app.ts", "export function f(a: number { return a; }\n")
    assert ts_errs and "Line 1:" in ts_errs[0]

    # Clean JSON passes; malformed JSON caught cleanly
    assert check_ast_syntax_errors("package.json", '{"name": "ica"}') == []
    assert check_ast_syntax_errors("package.json", '{"name": }')

    # Command construction for Python / JS / TS
    assert "py_compile" in (build_container_diagnostic_command("src/main.py") or "")
    assert "node --check" in (build_container_diagnostic_command("src/index.js") or "")
    assert "tsc --noEmit" in (build_container_diagnostic_command("src/app.tsx") or "")

    # Failed edit does NOT emit PostToolUse diagnostics
    skipped = await evaluate_post_tool_use(
        "apply_patch",
        {"path": "src/main.py"},
        "[Error patching 'src/main.py': 'old_text' not found]",
        file_content="def bad(:\n",
    )
    assert skipped is None

    # Broken edit reports compiler/AST error cleanly
    with patch(
        "app.services.diagnostics_hooks._run_container_check",
        new=AsyncMock(return_value=(1, "SyntaxError: invalid syntax (main.py, line 1)")),
    ):
        diag = await evaluate_post_tool_use(
            "apply_patch",
            {"path": "src/main.py"},
            "✅ Successfully patched 'src/main.py'",
            container_id="c1",
            file_content="def bad(:\n",
        )
    assert diag is not None
    assert "PostToolUse Diagnostics" in diag
    assert "SyntaxError" in diag


@pytest.mark.asyncio
async def test_agent_loop_attaches_post_tool_use_diagnostics_on_write_file(db, test_user, test_workspace):
    ws_svc = MagicMock()
    ws_svc.get_workspace = AsyncMock(return_value=test_workspace)
    ws_svc.write_file = AsyncMock(return_value={"status": "written"})

    class BoundLLM:
        def __init__(self):
            self.step = 0

        async def ainvoke(self, _messages):
            self.step += 1
            if self.step == 1:
                return AIMessage(
                    content="",
                    tool_calls=[
                        {
                            "name": "write_file",
                            "args": {"path": "src/broken.py", "content": "def broken(x:\n    return x\n"},
                            "id": "w1",
                        }
                    ],
                )
            return AIMessage(content="Fixed the syntax issue after diagnostic feedback.", tool_calls=[])

    class FakeLLM:
        def bind_tools(self, _tools):
            return BoundLLM()

    with patch("app.services.workspace_service.docker.from_env", return_value=MagicMock()):
        agent = AgentService(db)
    agent.workspace_service = ws_svc

    with patch.object(agent, "_get_llm", return_value=(FakeLLM(), "gemini")), patch(
        "app.services.agent_service.load_workspace_instructions", new=AsyncMock(return_value="")
    ), patch("app.services.agent_service.load_workspace_policy", new=AsyncMock(return_value=SimpleNamespace(tools={}, shell_allow_prefixes=[], shell_deny_patterns=[]))), patch(
        "app.services.agent_service.load_workspace_repo_map", new=AsyncMock(return_value="<repo_map>\nsrc/app.py\n</repo_map>")
    ), patch("app.services.agent_service.capture_pre_turn_snapshot", new=AsyncMock(return_value="sha0")), patch(
        "app.services.agent_service.get_checkpoint_status", new=AsyncMock(return_value=SimpleNamespace(can_undo=True, can_redo=False))
    ), patch("app.services.diagnostics_hooks._run_container_check", new=AsyncMock(return_value=(0, ""))):
        events = [
            ev
            async for ev in agent.stream_agent(
                test_workspace.id,
                test_user.id,
                "write broken.py",
                provider="gemini",
            )
        ]

    tool_outputs = [ev["output"] for ev in events if ev["type"] == "tool_result"]
    assert tool_outputs
    assert "PostToolUse Diagnostics for `src/broken.py`" in tool_outputs[0]
    assert "Line 1:" in tool_outputs[0]
