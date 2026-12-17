"""Modern RAG service: Tree-sitter AST chunks, batched embeddings, Contextual Retrieval & Qdrant Hybrid RRF."""
from __future__ import annotations

import asyncio
from dataclasses import dataclass
import logging
from typing import Any, List, Optional

import httpx
from sqlalchemy import func, or_, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import get_settings
from app.models.file import File, FileChunk, Repository
from app.schemas.file import ChunkResponse, ContextResponse
from app.services.ast_chunker import (
    chunk_code_ast,
    compute_code_sparse_vector,
    tokenize_code_terms,
)

try:
    from qdrant_client import QdrantClient
    from qdrant_client.models import (
        Distance,
        FieldCondition,
        Filter,
        Fusion,
        FusionQuery,
        MatchValue,
        Modifier,
        PointStruct,
        Prefetch,
        SparseVector,
        SparseVectorParams,
        VectorParams,
    )

    QDRANT_AVAILABLE = True
except ImportError:
    QdrantClient = None  # type: ignore[assignment,misc]
    QDRANT_AVAILABLE = False

try:
    from google import genai
    from google.genai import types as genai_types

    GENAI_AVAILABLE = True
except ImportError:
    genai = None  # type: ignore[assignment]
    genai_types = None  # type: ignore[assignment]
    GENAI_AVAILABLE = False

settings = get_settings()
logger = logging.getLogger(__name__)

# Default MRL dimension; overridden dynamically from settings.embedding_dimension
EMBEDDING_DIMENSION = settings.embedding_dimension
LEGACY_QDRANT_COLLECTION = "ica_code_chunks"
_EMBED_BATCH_SIZE = 20


@dataclass
class ChunkWithScore:
    """Chunk with relevance score and optional AST symbol metadata from retrieval."""

    chunk: FileChunk
    score: float
    file_path: str
    file_name: str
    symbol_name: Optional[str] = None
    symbol_kind: Optional[str] = None


_SHARED_QDRANT_CLIENT: Optional["QdrantClient"] = None
_SHARED_GENAI_CLIENT = None


class RAGService:
    """Service for AST-aware hybrid semantic + lexical code search and RAG context."""

    def __init__(self, db: AsyncSession):
        self.db = db
        self._qdrant_client: Optional[QdrantClient] = None
        self._genai_client = None
        self._supports_hybrid = True
        self._initialize_clients()

    def _current_dimension(self) -> int:
        dim = int(getattr(settings, "embedding_dimension", EMBEDDING_DIMENSION) or 1536)
        return max(4, min(dim, 4096))

    def _current_collection(self) -> str:
        return (getattr(settings, "qdrant_collection", "") or "ica_code_chunks_v2").strip()

    def _initialize_clients(self) -> None:
        """Initialize or reuse shared Qdrant and Gemini clients without blocking per request."""
        global _SHARED_QDRANT_CLIENT, _SHARED_GENAI_CLIENT

        if QDRANT_AVAILABLE and QdrantClient is not None:
            try:
                if _SHARED_QDRANT_CLIENT is None:
                    client = QdrantClient(
                        host=settings.qdrant_host,
                        port=settings.qdrant_port,
                        check_compatibility=False,
                    )
                    self._qdrant_client = client
                    self._ensure_collection()
                    _SHARED_QDRANT_CLIENT = client
                    logger.info("Qdrant client initialized (collection=%s)", self._current_collection())
                else:
                    self._qdrant_client = _SHARED_QDRANT_CLIENT
            except Exception as e:
                logger.warning("Qdrant initialization failed: %s. Using DB fallback search.", e)
                self._qdrant_client = None

        if GENAI_AVAILABLE and settings.gemini_api_key:
            try:
                if _SHARED_GENAI_CLIENT is None:
                    _SHARED_GENAI_CLIENT = genai.Client(api_key=settings.gemini_api_key)
                    logger.info("Gemini embedding client initialized")
                self._genai_client = _SHARED_GENAI_CLIENT
            except Exception as e:
                logger.warning("Gemini embedding client init failed: %s", e)

    def _collection_is_hybrid_compatible(self, col_name: str, expected_dim: int) -> tuple[bool, bool]:
        """Inspect Qdrant collection vectors config -> (exists, is_hybrid_compatible)."""
        if not self._qdrant_client:
            return False, False
        collections = self._qdrant_client.get_collections().collections
        if col_name not in [c.name for c in collections]:
            return False, True

        try:
            info = self._qdrant_client.get_collection(col_name)
            params = info.config.params
            vecs = getattr(params, "vectors", None)
            sparse_vecs = getattr(params, "sparse_vectors", None)
            if isinstance(vecs, dict) and "dense" in vecs:
                dense_size = getattr(vecs["dense"], "size", None)
                has_sparse = isinstance(sparse_vecs, dict) and "sparse" in sparse_vecs
                return True, (dense_size == expected_dim and has_sparse)
            return True, False
        except Exception as exc:
            logger.debug("Could not inspect collection %s schema: %s", col_name, exc)
            return True, False

    def _ensure_collection(self, recreate_on_mismatch: bool = False) -> None:
        """Ensure Qdrant collection exists with named dense + sparse vectors for RRF hybrid search."""
        if not self._qdrant_client:
            return

        col_name = self._current_collection()
        dim = self._current_dimension()
        exists, compatible = self._collection_is_hybrid_compatible(col_name, dim)

        if exists and not compatible:
            if recreate_on_mismatch:
                logger.info("Recreating incompatible Qdrant collection '%s' for hybrid AST schema (dim=%s)", col_name, dim)
                self._qdrant_client.delete_collection(collection_name=col_name)
                exists = False
            else:
                self._supports_hybrid = False
                logger.warning(
                    "Existing Qdrant collection '%s' uses legacy vector layout; run repo re-index or use versioned collection.",
                    col_name,
                )
                return

        if not exists:
            self._qdrant_client.create_collection(
                collection_name=col_name,
                vectors_config={
                    "dense": VectorParams(size=dim, distance=Distance.COSINE),
                },
                sparse_vectors_config={
                    "sparse": SparseVectorParams(modifier=Modifier.IDF),
                },
            )
            self._supports_hybrid = True
            logger.info("Created Qdrant hybrid collection '%s' (dense dim=%s + sparse IDF)", col_name, dim)

    # ── Embeddings (Gemini 2026 / OpenRouter / Ollama, Batched) ─────────────

    @staticmethod
    def _normalize_gemini_embed_model(model_name: str) -> str:
        clean = (model_name or "gemini-embedding-2").strip()
        if clean.startswith("models/"):
            return clean
        return f"models/{clean}"

    def _embed_gemini_sync(self, contents: list[str], is_query: bool) -> Optional[list[list[float]]]:
        """Run synchronous Gemini batch embedding with MRL dimensionality & fallback."""
        client = getattr(self, "_genai_client", None)
        if not GENAI_AVAILABLE or client is None or genai_types is None:
            return None

        dim = self._current_dimension()
        primary_model = (getattr(settings, "embedding_model", "") or "gemini-embedding-2").strip()
        candidates: list[tuple[str, Optional[str]]] = []

        if "embedding-2" in primary_model:
            # Prefer modern gemini-embedding-2 cleanly (no task_type error if unsupported on preview);
            # fall back seamlessly to gemini-embedding-001 with CODE_RETRIEVAL_QUERY / RETRIEVAL_DOCUMENT
            candidates.append((primary_model, None))
            candidates.append(
                ("models/gemini-embedding-001", "CODE_RETRIEVAL_QUERY" if is_query else "RETRIEVAL_DOCUMENT")
            )
        else:
            task = "CODE_RETRIEVAL_QUERY" if is_query else "RETRIEVAL_DOCUMENT"
            candidates.append((self._normalize_gemini_embed_model(primary_model), task))
            candidates.append(("models/gemini-embedding-001", task))

        last_err: Optional[Exception] = None
        for model_id, task_type in candidates:
            try:
                cfg_kwargs: dict[str, Any] = {"output_dimensionality": dim}
                if task_type:
                    cfg_kwargs["task_type"] = task_type
                payload_contents: Any = contents[0] if len(contents) == 1 else contents
                resp = client.models.embed_content(
                    model=model_id,
                    contents=payload_contents,
                    config=genai_types.EmbedContentConfig(**cfg_kwargs),
                )
                embs = [list(e.values) for e in (getattr(resp, "embeddings", None) or []) if getattr(e, "values", None)]
                if len(embs) == len(contents):
                    return embs
            except Exception as exc:
                last_err = exc
                logger.debug("Gemini embed attempt model=%s failed: %s", model_id, exc)
                continue

        if last_err is not None:
            logger.error("Embedding generation failed across Gemini candidates: %s", last_err)
        return None

    async def _embed_openrouter(self, contents: list[str]) -> Optional[list[list[float]]]:
        """Generate dense embeddings via OpenRouter `/api/v1/embeddings`."""
        api_key = (settings.openrouter_api_key or "").strip()
        if not api_key:
            logger.warning("OPENROUTER_API_KEY missing for OpenRouter embeddings")
            return None
        model_id = (getattr(settings, "openrouter_embedding_model", "") or "qwen/qwen3-embedding-8b").strip()
        payload: dict[str, Any] = {"model": model_id, "input": contents}
        dim = self._current_dimension()
        if dim:
            payload["dimensions"] = dim

        try:
            async with httpx.AsyncClient(timeout=30.0) as client:
                resp = await client.post(
                    "https://openrouter.ai/api/v1/embeddings",
                    headers={
                        "Authorization": f"Bearer {api_key}",
                        "Content-Type": "application/json",
                        "HTTP-Referer": "http://localhost:3000",
                        "X-Title": "Intelligent Coding Agent",
                    },
                    json=payload,
                )
            if resp.status_code != 200:
                logger.warning("OpenRouter embeddings HTTP %s: %s", resp.status_code, resp.text[:200])
                return None
            items = sorted(resp.json().get("data") or [], key=lambda x: x.get("index", 0))
            vectors = [item["embedding"] for item in items if "embedding" in item]
            return vectors if len(vectors) == len(contents) else None
        except Exception as exc:
            logger.warning("OpenRouter embedding failed: %s", exc)
            return None

    async def _embed_ollama(self, contents: list[str]) -> Optional[list[list[float]]]:
        """Generate dense embeddings locally via Ollama `/api/embed`."""
        model_id = (getattr(settings, "ollama_embedding_model", "") or "qwen3-embedding").strip()
        base_url = (settings.ollama_base_url or "http://127.0.0.1:11434").rstrip("/")
        try:
            async with httpx.AsyncClient(timeout=45.0) as client:
                resp = await client.post(
                    f"{base_url}/api/embed",
                    json={"model": model_id, "input": contents},
                )
            if resp.status_code != 200:
                logger.warning("Ollama embeddings HTTP %s: %s", resp.status_code, resp.text[:200])
                return None
            vectors = resp.json().get("embeddings") or []
            return vectors if len(vectors) == len(contents) else None
        except Exception as exc:
            logger.warning("Ollama embedding failed: %s", exc)
            return None

    async def generate_embeddings_batch(
        self, texts: list[str], *, is_query: bool = False
    ) -> list[Optional[list[float]]]:
        """Embed a batch of texts using the configured embedding provider (with safe fallbacks)."""
        if not texts:
            return []

        provider = (getattr(settings, "embedding_provider", "gemini") or "gemini").strip().lower()
        results: list[Optional[list[float]]] = [None] * len(texts)

        for start in range(0, len(texts), _EMBED_BATCH_SIZE):
            batch = texts[start : start + _EMBED_BATCH_SIZE]
            vecs: Optional[list[list[float]]] = None

            if provider == "openrouter":
                vecs = await self._embed_openrouter(batch)
            elif provider == "ollama":
                vecs = await self._embed_ollama(batch)
            else:
                vecs = await asyncio.to_thread(self._embed_gemini_sync, batch, is_query)

            if vecs and len(vecs) == len(batch):
                for idx, v in enumerate(vecs):
                    results[start + idx] = v
                continue

            # If a multi-item batch failed (e.g. one oversized snippet), retry items individually
            if len(batch) > 1:
                for idx, single_text in enumerate(batch):
                    single_vec: Optional[list[list[float]]] = None
                    if provider == "openrouter":
                        single_vec = await self._embed_openrouter([single_text])
                    elif provider == "ollama":
                        single_vec = await self._embed_ollama([single_text])
                    else:
                        single_vec = await asyncio.to_thread(self._embed_gemini_sync, [single_text], is_query)
                    if single_vec:
                        results[start + idx] = single_vec[0]

        return results

    async def generate_embedding(self, text: str) -> Optional[List[float]]:
        """Generate document embedding for a single chunk."""
        vecs = await self.generate_embeddings_batch([text], is_query=False)
        return vecs[0] if vecs else None

    async def generate_query_embedding(self, query: str) -> Optional[List[float]]:
        """Generate query embedding tuned for code retrieval."""
        vecs = await self.generate_embeddings_batch([query], is_query=True)
        return vecs[0] if vecs else None

    # ── AST Chunking & Indexing ──────────────────────────────────────────────

    def chunk_code(
        self,
        content: str,
        chunk_size: int = 50,
        overlap: int = 10,
        file_path: str = "",
        language: Optional[str] = None,
    ) -> List[dict]:
        """Split code along Tree-sitter AST boundaries (falling back cleanly to line windows)."""
        return chunk_code_ast(
            content,
            file_path=file_path,
            language=language,
            fallback_lines=chunk_size,
            fallback_overlap=overlap,
        )

    async def index_file(self, file: File, content: str) -> int:
        """AST-chunk a file, flush FileChunks, batch-embed, and upsert hybrid points into Qdrant."""
        chunks_meta = self.chunk_code(
            content,
            file_path=file.path,
            language=file.language,
        )
        if not chunks_meta:
            return 0

        chunk_rows: list[FileChunk] = []
        contextual_texts: list[str] = []

        for chunk_data in chunks_meta:
            chunk = FileChunk(
                file_id=file.id,
                content=chunk_data["content"],
                start_line=chunk_data["start_line"],
                end_line=chunk_data["end_line"],
            )
            self.db.add(chunk)
            chunk_rows.append(chunk)
            contextual_texts.append(
                chunk_data.get("contextual_content") or chunk_data["content"]
            )

        await self.db.flush()

        # Batch-generate dense embeddings alongside deterministic code sparse vectors
        dense_vectors = await self.generate_embeddings_batch(contextual_texts, is_query=False)

        points: list[Any] = []
        col_name = self._current_collection()

        for chunk, chunk_data, dense_vec, ctx_text in zip(
            chunk_rows, chunks_meta, dense_vectors, contextual_texts
        ):
            if not dense_vec or not self._qdrant_client:
                continue

            sp_idx, sp_vals = compute_code_sparse_vector(ctx_text)
            if self._supports_hybrid:
                vector_payload: Any = {"dense": dense_vec}
                if sp_idx:
                    vector_payload["sparse"] = SparseVector(indices=sp_idx, values=sp_vals)
            else:
                vector_payload = dense_vec

            payload: dict[str, Any] = {
                "chunk_id": chunk.id,
                "file_id": file.id,
                "file_path": file.path,
                "file_name": file.name,
                "repository_id": file.repository_id,
                "owner_id": file.owner_id,
                "start_line": chunk_data["start_line"],
                "end_line": chunk_data["end_line"],
            }
            if chunk_data.get("symbol_name"):
                payload["symbol_name"] = chunk_data["symbol_name"]
            if chunk_data.get("symbol_kind"):
                payload["symbol_kind"] = chunk_data["symbol_kind"]
            if chunk_data.get("parent_scope"):
                payload["parent_scope"] = chunk_data["parent_scope"]

            points.append(
                PointStruct(
                    id=chunk.id,
                    vector=vector_payload,
                    payload=payload,
                )
            )
            chunk.embedding_id = f"chunk_{chunk.id}"

        if points and self._qdrant_client:
            await asyncio.to_thread(
                self._qdrant_client.upsert,
                collection_name=col_name,
                points=points,
            )

        await self.db.commit()
        return len(chunk_rows)

    # ── Vector Deletion ──────────────────────────────────────────────────────

    async def delete_file_vectors(self, file_id: int) -> None:
        """Remove all Qdrant points for a file."""
        await self._delete_vectors([("file_id", file_id)])

    async def delete_repository_vectors(self, repository_id: int) -> None:
        """Remove all Qdrant points for a repository."""
        await self._delete_vectors([("repository_id", repository_id)])

    async def delete_owner_vectors(self, owner_id: int) -> None:
        """Remove all Qdrant points owned by a user."""
        await self._delete_vectors([("owner_id", owner_id)])

    async def _delete_vectors(self, conditions: list[tuple[str, int]]) -> None:
        if not getattr(self, "_qdrant_client", None):
            return
        targets = [self._current_collection()]
        if LEGACY_QDRANT_COLLECTION not in targets:
            targets.append(LEGACY_QDRANT_COLLECTION)

        try:
            points_filter = Filter(
                must=[
                    FieldCondition(key=key, match=MatchValue(value=value))
                    for key, value in conditions
                ]
            )
            existing = {
                c.name
                for c in (
                    await asyncio.to_thread(self._qdrant_client.get_collections)
                ).collections
            }
            for col in targets:
                if col not in existing:
                    continue
                await asyncio.to_thread(
                    self._qdrant_client.delete,
                    collection_name=col,
                    points_selector=points_filter,
                    wait=True,
                )
        except Exception as exc:
            logger.warning("Failed to delete Qdrant points %s: %s", conditions, exc)

    # ── Hybrid Dense + Sparse RRF Search ─────────────────────────────────────

    async def search(
        self,
        query: str,
        top_k: int = 5,
        repository_id: Optional[int] = None,
        owner_id: Optional[int] = None,
    ) -> List[ChunkWithScore]:
        """Perform Hybrid RRF (Dense + Sparse Code Tokens) search, falling back cleanly."""
        if not getattr(self, "_qdrant_client", None):
            return await self._keyword_search(query, top_k, repository_id, owner_id)

        query_embedding = await self.generate_query_embedding(query)
        sp_idx, sp_vals = compute_code_sparse_vector(query)

        if not query_embedding and not (self._supports_hybrid and sp_idx):
            return await self._keyword_search(query, top_k, repository_id, owner_id)

        conditions = []
        if repository_id:
            conditions.append(
                FieldCondition(key="repository_id", match=MatchValue(value=repository_id))
            )
        if owner_id:
            conditions.append(
                FieldCondition(key="owner_id", match=MatchValue(value=owner_id))
            )
        search_filter = Filter(must=conditions) if conditions else None
        col_name = self._current_collection()

        try:
            if self._supports_hybrid:
                prefetches: list[Any] = []
                prefetch_limit = max(top_k * 3, 15)
                if query_embedding:
                    prefetches.append(
                        Prefetch(
                            query=query_embedding,
                            using="dense",
                            filter=search_filter,
                            limit=prefetch_limit,
                        )
                    )
                if sp_idx:
                    prefetches.append(
                        Prefetch(
                            query=SparseVector(indices=sp_idx, values=sp_vals),
                            using="sparse",
                            filter=search_filter,
                            limit=prefetch_limit,
                        )
                    )

                if len(prefetches) == 2:
                    search_result = await asyncio.to_thread(
                        self._qdrant_client.query_points,
                        collection_name=col_name,
                        prefetch=prefetches,
                        query=FusionQuery(fusion=Fusion.RRF),
                        limit=top_k,
                    )
                elif query_embedding:
                    search_result = await asyncio.to_thread(
                        self._qdrant_client.query_points,
                        collection_name=col_name,
                        query=query_embedding,
                        using="dense",
                        limit=top_k,
                        query_filter=search_filter,
                    )
                else:
                    search_result = await asyncio.to_thread(
                        self._qdrant_client.query_points,
                        collection_name=col_name,
                        query=SparseVector(indices=sp_idx, values=sp_vals),
                        using="sparse",
                        limit=top_k,
                        query_filter=search_filter,
                    )
            else:
                search_result = await asyncio.to_thread(
                    self._qdrant_client.query_points,
                    collection_name=col_name,
                    query=query_embedding,
                    limit=top_k,
                    query_filter=search_filter,
                )
        except Exception as exc:
            logger.warning("Qdrant hybrid search failed, falling back to DB keyword search: %s", exc)
            return await self._keyword_search(query, top_k, repository_id, owner_id)

        chunks_with_scores: list[ChunkWithScore] = []
        for point in search_result.points:
            payload = point.payload or {}
            chunk_id = payload.get("chunk_id")
            if chunk_id is None:
                continue
            stmt = select(FileChunk).join(File).where(FileChunk.id == chunk_id)
            if owner_id:
                stmt = stmt.where(File.owner_id == owner_id)
            chunk = (await self.db.execute(stmt)).scalar_one_or_none()

            if chunk:
                chunks_with_scores.append(
                    ChunkWithScore(
                        chunk=chunk,
                        score=float(point.score),
                        file_path=payload.get("file_path", ""),
                        file_name=payload.get("file_name", ""),
                        symbol_name=payload.get("symbol_name"),
                        symbol_kind=payload.get("symbol_kind"),
                    )
                )

        return chunks_with_scores

    async def _keyword_search(
        self,
        query: str,
        top_k: int,
        repository_id: Optional[int],
        owner_id: Optional[int],
    ) -> List[ChunkWithScore]:
        """Tenant-scoped keyword fallback supporting both exact phrase and multi-token code matching."""
        base = select(FileChunk, File).join(File)
        if repository_id:
            base = base.where(File.repository_id == repository_id)
        if owner_id:
            base = base.where(File.owner_id == owner_id)

        terms = [t for t, _ in tokenize_code_terms(query)]
        # Preserve exact substring semantics first (required by multi-tenant security tests & exact hits)
        if terms and len(terms) > 1:
            clauses = [FileChunk.content.ilike(f"%{t}%") for t in terms[:6]]
            stmt = base.where(or_(FileChunk.content.ilike(f"%{query}%"), *clauses)).limit(top_k * 3)
        else:
            stmt = base.where(FileChunk.content.ilike(f"%{query}%")).limit(top_k)

        rows = (await self.db.execute(stmt)).all()
        if not rows:
            return []

        if terms and len(terms) > 1:
            scored: list[tuple[float, Any, Any]] = []
            q_low = query.lower()
            unique_terms = list(dict.fromkeys(terms[:8]))
            for chunk, file_obj in rows:
                low_body = chunk.content.lower()
                exact_bonus = 1.0 if q_low in low_body else 0.0
                hits = sum(1 for t in unique_terms if t in low_body)
                score = round(min(1.0, (exact_bonus * 0.5) + 0.5 * (hits / max(len(unique_terms), 1))), 4)
                scored.append((score, chunk, file_obj))
            scored.sort(key=lambda item: -item[0])
            return [
                ChunkWithScore(
                    chunk=chunk,
                    score=score,
                    file_path=file_obj.path,
                    file_name=file_obj.name,
                )
                for score, chunk, file_obj in scored[:top_k]
            ]

        return [
            ChunkWithScore(
                chunk=row[0],
                score=1.0,
                file_path=row[1].path,
                file_name=row[1].name,
            )
            for row in rows[:top_k]
        ]

    # ── Chat RAG Context Builder ─────────────────────────────────────────────

    async def get_context_for_chat(
        self,
        query: str,
        repository_id: Optional[int] = None,
        max_chunks: int = 5,
        owner_id: Optional[int] = None,
    ) -> ContextResponse:
        """Get relevant AST/hybrid RAG context for chat based on query."""
        chunks_with_scores = await self.search(query, max_chunks, repository_id, owner_id)

        context_parts: list[str] = []
        chunk_responses: list[ChunkResponse] = []

        for cws in chunks_with_scores:
            symbol_tag = f" | Symbol: {cws.symbol_name}" if cws.symbol_name else ""
            context_parts.append(
                f"File: {cws.file_path}{symbol_tag} (lines {cws.chunk.start_line}-{cws.chunk.end_line})\n"
                f"```\n{cws.chunk.content}\n```"
            )
            chunk_responses.append(
                ChunkResponse(
                    id=cws.chunk.id,
                    file_id=cws.chunk.file_id,
                    content=cws.chunk.content,
                    start_line=cws.chunk.start_line,
                    end_line=cws.chunk.end_line,
                    file_path=cws.file_path,
                    file_name=cws.file_name,
                    symbol_name=cws.symbol_name,
                    symbol_kind=cws.symbol_kind,
                    relevance_score=cws.score,
                )
            )

        repo_name = None
        repo_info = ""
        if repository_id:
            repo_result = await self.db.execute(
                select(Repository).where(Repository.id == repository_id)
            )
            repo = repo_result.scalar_one_or_none()
            if repo:
                repo_name = repo.name
                repo_desc = f"\nDescription: {repo.description}" if repo.description else ""
                file_count = await self.db.scalar(
                    select(func.count(File.id)).where(File.repository_id == repository_id)
                )
                repo_info = f"Repository Context:\nName: {repo_name}{repo_desc}\nTotal Files: {file_count or 0}\n\n"

        final_context = ""
        if repo_info:
            final_context += repo_info
        if context_parts:
            final_context += "Relevant Code Snippets:\n" + "\n\n".join(context_parts)

        return ContextResponse(
            context=final_context,
            chunks=chunk_responses,
            repository_name=repo_name,
        )
