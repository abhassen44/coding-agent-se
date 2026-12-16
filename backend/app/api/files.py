"""File and repository API endpoints."""
import asyncio
import base64
import io
import logging
from typing import Optional
from fastapi import APIRouter, HTTPException, UploadFile, File, status, Query

from app.api.deps import DbSession, CurrentUser
from app.core.config import get_settings
from app.services.file_service import FileService
from app.services.rag_service import RAGService
from app.schemas.file import (
    FileResponse,
    FileUploadResponse,
    FileListResponse,
)

router = APIRouter(prefix="/files", tags=["files"])
settings = get_settings()
logger = logging.getLogger(__name__)

# ── Supported types ─────────────────────────────────────────────────────────
PDF_TYPES = {"application/pdf", "pdf"}
WORD_TYPES = {"application/vnd.openxmlformats-officedocument.wordprocessingml.document",
              "application/msword", "word", "docx", "doc"}
IMAGE_TYPES = {"image/png", "image/jpeg", "image/jpg", "image/gif", "image/webp",
               "image/bmp", "image/svg+xml", "png", "jpg", "jpeg", "gif", "webp", "bmp"}
TEXT_TYPES = {"text/plain", "text/markdown", "text/csv", "text", "markdown", "txt", "csv",
              "python", "javascript", "typescript", "java", "go", "rust", "cpp", "c",
              "html", "css", "json", "yaml", "sql", "bash", "powershell"}

MAX_EXTRACT_SIZE = 20 * 1024 * 1024  # 20MB
MAX_UPLOAD_SIZE = 10 * 1024 * 1024   # 10MB
UPLOAD_CHUNK_SIZE = 1024 * 1024      # 1MB


async def _read_upload_with_limit(
    file: UploadFile, max_bytes: int, error_detail: str
) -> bytes:
    """Stream UploadFile in chunks and abort early with 413 if limit is exceeded."""
    chunks: list[bytes] = []
    total = 0
    while True:
        chunk = await file.read(UPLOAD_CHUNK_SIZE)
        if not chunk:
            break
        total += len(chunk)
        if total > max_bytes:
            raise HTTPException(
                status_code=status.HTTP_413_REQUEST_ENTITY_TOO_LARGE,
                detail=error_detail,
            )
        chunks.append(chunk)
    return b"".join(chunks)



@router.post("/extract-text")
async def extract_text(
    current_user: CurrentUser,
    file: UploadFile = File(...),
):
    """
    Extract readable text from an uploaded file for use as inline chat context.
    Supports: PDF, Word (.docx/.doc), images (Gemini Vision), and plain text/code.
    Does NOT save to DB — purely for the current chat session.
    """
    content = await _read_upload_with_limit(
        file, MAX_EXTRACT_SIZE, "File too large (max 20MB for extraction)"
    )
    filename = file.filename or "unnamed"
    mime = (file.content_type or "").lower()
    ext = filename.rsplit(".", 1)[-1].lower() if "." in filename else ""

    extracted = ""
    file_type = "unknown"

    # ── PDF ─────────────────────────────────────────────────────────
    if mime in PDF_TYPES or ext == "pdf":
        try:
            from pypdf import PdfReader
            reader = PdfReader(io.BytesIO(content))
            pages = []
            for i, page in enumerate(reader.pages):
                text = page.extract_text() or ""
                if text.strip():
                    pages.append(f"[Page {i+1}]\n{text}")
            extracted = "\n\n".join(pages)
            file_type = "pdf"
            if not extracted.strip():
                extracted = "[PDF contains no extractable text — may be scanned/image-based]"
        except Exception as e:
            raise HTTPException(status_code=422, detail=f"PDF extraction failed: {e}")

    # ── Word (.docx) ──────────────────────────────────────────────
    elif mime in WORD_TYPES or ext in {"docx", "doc"}:
        try:
            from docx import Document
            doc = Document(io.BytesIO(content))
            paragraphs = [p.text for p in doc.paragraphs if p.text.strip()]
            extracted = "\n".join(paragraphs)
            file_type = "word"
            if not extracted.strip():
                extracted = "[Word document contains no extractable text]"
        except Exception as e:
            raise HTTPException(status_code=422, detail=f"Word extraction failed: {e}")

    # ── Images — Free Gemini Vision chain, then OpenRouter free multimodal fallback ──
    elif mime in IMAGE_TYPES or ext in {"png", "jpg", "jpeg", "gif", "webp", "bmp"}:
        if settings.gemini_api_key:
            from google import genai
            from google.genai import types

            client = genai.Client(api_key=settings.gemini_api_key)
            vision_models = [settings.gemini_chat_model]
            for fallback_model in ("gemini-3.5-flash-lite", "gemma-4-31b-it"):
                if fallback_model not in vision_models:
                    vision_models.append(fallback_model)

            for model_id in vision_models:
                try:
                    response = await client.aio.models.generate_content(
                        model=model_id,
                        contents=[
                            types.Part.from_bytes(
                                data=content,
                                mime_type=mime or "image/png",
                            ),
                            "Describe this image in detail. If it contains text, code, "
                            "diagrams, charts, or tables, transcribe and explain them fully.",
                        ],
                    )
                    extracted = (response.text or "").strip()
                    if extracted:
                        file_type = "image"
                        break
                except Exception as exc:
                    logger.warning("Gemini image extraction (%s) failed: %s", model_id, exc)

        if not extracted and settings.openrouter_api_key:
            try:
                import httpx
                from app.services.openai_compat_service import OPENROUTER_BASE_URL

                b64_image = base64.b64encode(content).decode("utf-8")
                data_url = f"data:{mime or 'image/png'};base64,{b64_image}"
                async with httpx.AsyncClient(timeout=120.0) as client:
                    resp = await client.post(
                        f"{OPENROUTER_BASE_URL}/chat/completions",
                        headers={
                            "Authorization": f"Bearer {settings.openrouter_api_key}",
                            "Content-Type": "application/json",
                            "HTTP-Referer": "http://localhost:3000",
                            "X-Title": "Intelligent Coding Agent",
                        },
                        json={
                            "model": "meta/muse-ember-1.1:free",
                            "messages": [{
                                "role": "user",
                                "content": [
                                    {
                                        "type": "text",
                                        "text": "Describe this image in detail. If it contains text, "
                                                "code, diagrams, charts, or tables, transcribe and explain them fully.",
                                    },
                                    {"type": "image_url", "image_url": {"url": data_url}},
                                ],
                            }],
                            "temperature": 0.1,
                        },
                    )
                    if resp.status_code == 200:
                        choices = resp.json().get("choices") or []
                        extracted = ((choices[0].get("message") or {}).get("content") or "").strip() if choices else ""
                        if extracted:
                            file_type = "image"
            except Exception as exc:
                logger.warning("OpenRouter image extraction failed: %s", exc)

        if not extracted:
            raise HTTPException(
                status_code=422,
                detail="Image analysis failed: configure GEMINI_API_KEY or OPENROUTER_API_KEY in backend/.env.",
            )

    # ── Plain text / code ─────────────────────────────────────────
    elif mime in TEXT_TYPES or ext in {"txt", "md", "py", "js", "ts", "tsx", "jsx",
                                        "java", "go", "rs", "cpp", "c", "cs", "html",
                                        "css", "json", "yaml", "yml", "sql", "sh",
                                        "csv", "xml", "toml", "ini", "env"}:
        try:
            extracted = content.decode("utf-8", errors="replace")
            file_type = "code" if ext not in {"txt", "md", "csv"} else ext
        except Exception as e:
            raise HTTPException(status_code=422, detail=f"Text decoding failed: {e}")

    else:
        raise HTTPException(
            status_code=415,
            detail=f"Unsupported file type: {ext or mime}. Supported: PDF, Word (docx), images (png/jpg/gif/webp), text, code files."
        )

    # Truncate to ~50K chars to avoid token overload
    MAX_CHARS = 50_000
    truncated = False
    if len(extracted) > MAX_CHARS:
        extracted = extracted[:MAX_CHARS]
        truncated = True

    return {
        "filename": filename,
        "file_type": file_type,
        "text": extracted,
        "char_count": len(extracted),
        "truncated": truncated,
    }


@router.post("/upload", response_model=FileUploadResponse)
async def upload_file(
    db: DbSession,
    current_user: CurrentUser,
    file: UploadFile = File(...),
    repository_id: Optional[int] = None
):
    """Upload a file and optionally associate with a repository."""
    # Stream-check file size (max 10MB)
    content = await _read_upload_with_limit(
        file,
        MAX_UPLOAD_SIZE,
        f"File too large. Maximum size is {MAX_UPLOAD_SIZE // (1024 * 1024)}MB",
    )
    
    file_service = FileService(db)
    
    # Upload file
    try:
        stored_file = await file_service.upload_file(
            file_content=content,
            filename=file.filename or "unnamed",
            owner_id=current_user.id,
            repository_id=repository_id,
            original_path=FileService.sanitize_filename(file.filename or "unnamed")
        )
    except ValueError as exc:
        raise HTTPException(status_code=404, detail=str(exc))
    
    # Index for RAG if it's a code file
    if stored_file.language:
        try:
            rag_service = RAGService(db)
            await rag_service.index_file(stored_file, content.decode('utf-8', errors='ignore'))
        except Exception as e:
            # Don't fail upload if indexing fails
            pass
    
    return FileUploadResponse(
        file=FileResponse.model_validate(stored_file),
        message="File uploaded successfully"
    )


@router.get("", response_model=FileListResponse)
async def list_files(
    db: DbSession,
    current_user: CurrentUser,
    repository_id: Optional[int] = None,
    offset: int = Query(default=0, ge=0),
    limit: int = Query(default=50, ge=1, le=100)
):
    """List files owned by the current user."""
    file_service = FileService(db)
    files, total = await file_service.list_files(
        owner_id=current_user.id,
        repository_id=repository_id,
        offset=offset,
        limit=limit
    )
    
    return FileListResponse(
        files=[FileResponse.model_validate(f) for f in files],
        total=total
    )


@router.get("/{file_id}", response_model=FileResponse)
async def get_file(
    file_id: int,
    db: DbSession,
    current_user: CurrentUser
):
    """Get file metadata by ID."""
    file_service = FileService(db)
    file = await file_service.get_file(file_id, current_user.id)
    
    if not file:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="File not found"
        )
    
    return FileResponse.model_validate(file)


@router.get("/{file_id}/content")
async def get_file_content(
    file_id: int,
    db: DbSession,
    current_user: CurrentUser
):
    """Get file content."""
    file_service = FileService(db)
    file = await file_service.get_file(file_id, current_user.id)
    
    if not file:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="File not found"
        )
    
    content = await file_service.get_file_content(file)
    
    if content is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="File content not found"
        )
    
    # Return as text for code files
    try:
        text_content = content.decode('utf-8')
        return {"content": text_content, "file": FileResponse.model_validate(file)}
    except UnicodeDecodeError:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="File is not a text file"
        )


@router.delete("/{file_id}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_file(
    file_id: int,
    db: DbSession,
    current_user: CurrentUser
):
    """Delete a file."""
    file_service = FileService(db)
    file = await file_service.get_file(file_id, current_user.id)
    if not file:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="File not found"
        )
    await RAGService(db).delete_file_vectors(file_id)
    deleted = await file_service.delete_file(file_id, current_user.id)
    
    if not deleted:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="File not found"
        )
