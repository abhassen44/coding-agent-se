"""RAG service for semantic search and context retrieval."""
import asyncio
import logging
from typing import Optional, List
from dataclasses import dataclass

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.file import File, FileChunk, Repository
from app.schemas.file import ChunkResponse, SearchResult, ContextResponse
from app.core.config import get_settings

try:
    from qdrant_client import QdrantClient
    from qdrant_client.models import Distance, VectorParams, PointStruct, Filter, FieldCondition, MatchValue
    QDRANT_AVAILABLE = True
except ImportError:
    QDRANT_AVAILABLE = False

try:
    from google import genai
    GENAI_AVAILABLE = True
except ImportError:
    GENAI_AVAILABLE = False

settings = get_settings()
logger = logging.getLogger(__name__)

# Embedding dimension for Gemini gemini-embedding-001
EMBEDDING_DIMENSION = 3072


@dataclass
class ChunkWithScore:
    """Chunk with relevance score from vector search."""
    chunk: FileChunk
    score: float
    file_path: str
    file_name: str


_SHARED_QDRANT_CLIENT: Optional["QdrantClient"] = None
_SHARED_GENAI_CLIENT = None


class RAGService:
    """Service for RAG-based semantic search and context retrieval."""

    def __init__(self, db: AsyncSession):
        self.db = db
        self._qdrant_client: Optional[QdrantClient] = None
        self._genai_client = None
        self._initialize_clients()

    def _initialize_clients(self):
        """Initialize or reuse shared Qdrant and Gemini clients without blocking per request."""
        global _SHARED_QDRANT_CLIENT, _SHARED_GENAI_CLIENT

        if QDRANT_AVAILABLE:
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
                    logger.info("Qdrant client initialized successfully")
                else:
                    self._qdrant_client = _SHARED_QDRANT_CLIENT
            except Exception as e:
                logger.warning(f"Qdrant initialization failed: {e}. Using fallback search.")
                self._qdrant_client = None

        if GENAI_AVAILABLE and settings.gemini_api_key:
            try:
                if _SHARED_GENAI_CLIENT is None:
                    _SHARED_GENAI_CLIENT = genai.Client(api_key=settings.gemini_api_key)
                    logger.info("Gemini embedding client initialized")
                self._genai_client = _SHARED_GENAI_CLIENT
            except Exception as e:
                logger.warning(f"Gemini initialization failed: {e}")

    def _ensure_collection(self):
        """Ensure Qdrant collection exists."""
        if not self._qdrant_client:
            return
        
        collections = self._qdrant_client.get_collections().collections
        collection_names = [c.name for c in collections]
        
        if settings.qdrant_collection not in collection_names:
            self._qdrant_client.create_collection(
                collection_name=settings.qdrant_collection,
                vectors_config=VectorParams(
                    size=EMBEDDING_DIMENSION,
                    distance=Distance.COSINE
                )
            )
            logger.info(f"Created Qdrant collection: {settings.qdrant_collection}")

    async def generate_embedding(self, text: str) -> Optional[List[float]]:
        """Generate embedding for text using Gemini off the event loop."""
        if not GENAI_AVAILABLE or not getattr(self, "_genai_client", None):
            logger.warning("Gemini not available for embeddings")
            return None
        
        try:
            result = await asyncio.to_thread(
                self._genai_client.models.embed_content,
                model="models/gemini-embedding-001",
                contents=text,
                config={"task_type": "RETRIEVAL_DOCUMENT"},
            )
            return result.embeddings[0].values
        except Exception as e:
            logger.error(f"Embedding generation failed: {e}")
            return None

    async def generate_query_embedding(self, query: str) -> Optional[List[float]]:
        """Generate embedding for search query off the event loop."""
        if not GENAI_AVAILABLE or not getattr(self, "_genai_client", None):
            return None
        
        try:
            result = await asyncio.to_thread(
                self._genai_client.models.embed_content,
                model="models/gemini-embedding-001",
                contents=query,
                config={"task_type": "RETRIEVAL_QUERY"},
            )
            return result.embeddings[0].values
        except Exception as e:
            logger.error(f"Query embedding generation failed: {e}")
            return None

    def chunk_code(self, content: str, chunk_size: int = 50, overlap: int = 10) -> List[dict]:
        """Split code into overlapping chunks by lines."""
        lines = content.split('\n')
        chunks = []
        
        i = 0
        while i < len(lines):
            end = min(i + chunk_size, len(lines))
            chunk_lines = lines[i:end]
            chunk_content = '\n'.join(chunk_lines)
            
            if chunk_content.strip():  # Skip empty chunks
                chunks.append({
                    'content': chunk_content,
                    'start_line': i + 1,  # 1-indexed
                    'end_line': end
                })
            
            i += chunk_size - overlap
            if i >= len(lines):
                break
        
        return chunks

    async def index_file(self, file: File, content: str) -> int:
        """Index a file's content into vector database."""
        chunks = self.chunk_code(content)
        indexed_count = 0
        
        for chunk_data in chunks:
            # Create chunk record
            chunk = FileChunk(
                file_id=file.id,
                content=chunk_data['content'],
                start_line=chunk_data['start_line'],
                end_line=chunk_data['end_line']
            )
            self.db.add(chunk)
            await self.db.flush()
            
            # Generate embedding and store in Qdrant
            embedding = await self.generate_embedding(chunk_data['content'])
            
            if embedding and self._qdrant_client:
                point_id = f"chunk_{chunk.id}"
                await asyncio.to_thread(
                    self._qdrant_client.upsert,
                    collection_name=settings.qdrant_collection,
                    points=[
                        PointStruct(
                            id=chunk.id,
                            vector=embedding,
                            payload={
                                "chunk_id": chunk.id,
                                "file_id": file.id,
                                "file_path": file.path,
                                "file_name": file.name,
                                "repository_id": file.repository_id,
                                "owner_id": file.owner_id,
                                "start_line": chunk_data['start_line'],
                                "end_line": chunk_data['end_line']
                            }
                        )
                    ],
                )
                chunk.embedding_id = point_id
            
            indexed_count += 1
        
        await self.db.commit()
        return indexed_count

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
        try:
            points_filter = Filter(
                must=[
                    FieldCondition(key=key, match=MatchValue(value=value))
                    for key, value in conditions
                ]
            )
            await asyncio.to_thread(
                self._qdrant_client.delete,
                collection_name=settings.qdrant_collection,
                points_selector=points_filter,
                wait=True,
            )
        except Exception as exc:
            logger.warning("Failed to delete Qdrant points %s: %s", conditions, exc)

    async def search(
        self,
        query: str,
        top_k: int = 5,
        repository_id: Optional[int] = None,
        owner_id: Optional[int] = None
    ) -> List[ChunkWithScore]:
        """Perform semantic search across indexed code."""
        # Generate query embedding
        query_embedding = await self.generate_query_embedding(query)
        
        if not query_embedding or not getattr(self, "_qdrant_client", None):
            # Fallback to keyword search
            return await self._keyword_search(query, top_k, repository_id, owner_id)
        
        # Build tenant/repository filters
        conditions = []
        if repository_id:
            conditions.append(
                FieldCondition(
                    key="repository_id",
                    match=MatchValue(value=repository_id),
                )
            )
        if owner_id:
            conditions.append(
                FieldCondition(
                    key="owner_id",
                    match=MatchValue(value=owner_id),
                )
            )
        search_filter = Filter(must=conditions) if conditions else None
        
        # Search Qdrant off event loop, falling back to keyword search on transient errors
        try:
            search_result = await asyncio.to_thread(
                self._qdrant_client.query_points,
                collection_name=settings.qdrant_collection,
                query=query_embedding,
                limit=top_k,
                query_filter=search_filter,
            )
        except Exception as exc:
            logger.warning("Qdrant search failed, falling back to keyword search: %s", exc)
            return await self._keyword_search(query, top_k, repository_id, owner_id)
        
        # Fetch chunks from database, enforcing ownership again
        chunks_with_scores = []
        for point in search_result.points:
            chunk_id = point.payload.get("chunk_id")
            query = select(FileChunk).join(File).where(FileChunk.id == chunk_id)
            if owner_id:
                query = query.where(File.owner_id == owner_id)
            chunk_result = await self.db.execute(query)
            chunk = chunk_result.scalar_one_or_none()
            
            if chunk:
                chunks_with_scores.append(
                    ChunkWithScore(
                        chunk=chunk,
                        score=point.score,
                        file_path=point.payload.get("file_path", ""),
                        file_name=point.payload.get("file_name", "")
                    )
                )
        
        return chunks_with_scores

    async def _keyword_search(
        self,
        query: str,
        top_k: int,
        repository_id: Optional[int],
        owner_id: Optional[int]
    ) -> List[ChunkWithScore]:
        """Fallback keyword-based search."""
        sql_query = select(FileChunk, File).join(File)
        
        if repository_id:
            sql_query = sql_query.where(File.repository_id == repository_id)
        if owner_id:
            sql_query = sql_query.where(File.owner_id == owner_id)
        
        # Simple LIKE search
        sql_query = sql_query.where(FileChunk.content.ilike(f"%{query}%"))
        sql_query = sql_query.limit(top_k)
        
        result = await self.db.execute(sql_query)
        rows = result.all()
        
        return [
            ChunkWithScore(
                chunk=row[0],
                score=1.0,  # No real score for keyword search
                file_path=row[1].path,
                file_name=row[1].name
            )
            for row in rows
        ]

    async def get_context_for_chat(
        self,
        query: str,
        repository_id: Optional[int] = None,
        max_chunks: int = 5,
        owner_id: Optional[int] = None
    ) -> ContextResponse:
        """Get relevant context for chat based on query."""
        chunks_with_scores = await self.search(query, max_chunks, repository_id, owner_id)
        
        # Build context string
        context_parts = []
        chunk_responses = []
        
        for cws in chunks_with_scores:
            context_parts.append(
                f"File: {cws.file_path} (lines {cws.chunk.start_line}-{cws.chunk.end_line})\n"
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
                    relevance_score=cws.score
                )
            )
        
        # Get repository name if specified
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
                
                from sqlalchemy import func
                file_count = await self.db.scalar(select(func.count(File.id)).where(File.repository_id == repository_id))
                
                repo_info = f"Repository Context:\nName: {repo_name}{repo_desc}\nTotal Files: {file_count or 0}\n\n"
        
        final_context = ""
        if repo_info:
            final_context += repo_info
        if context_parts:
            final_context += "Relevant Code Snippets:\n" + "\n\n".join(context_parts)
            
        return ContextResponse(
            context=final_context,
            chunks=chunk_responses,
            repository_name=repo_name
        )
