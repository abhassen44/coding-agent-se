"""Batch re-index existing repositories into the upgraded AST + Hybrid RRF Qdrant collection.

Usage (from backend/ or repo root using .venv):
    python backend/scripts/reindex_repos.py
    python backend/scripts/reindex_repos.py --repo-id 17
    python backend/scripts/reindex_repos.py --recreate --dry-run
"""
from __future__ import annotations

import argparse
import asyncio
from datetime import datetime
from pathlib import Path
import sys

_BACKEND_DIR = Path(__file__).resolve().parent.parent
if str(_BACKEND_DIR) not in sys.path:
    sys.path.insert(0, str(_BACKEND_DIR))

from dotenv import load_dotenv

load_dotenv(dotenv_path=_BACKEND_DIR / ".env", override=True)

from sqlalchemy import delete as sql_delete, select

from app.core.config import get_settings
from app.core.database import async_session_maker
from app.models.file import File, FileChunk, Repository
from app.services.file_service import FileService
from app.services.rag_service import RAGService


async def reindex_all(
    repo_id: int | None = None,
    recreate: bool = False,
    dry_run: bool = False,
) -> int:
    settings = get_settings()
    print(
        f"[ICA Re-index] collection={settings.qdrant_collection} "
        f"provider={settings.embedding_provider} model={settings.embedding_model} "
        f"dim={settings.embedding_dimension}"
    )

    async with async_session_maker() as session:
        stmt = select(Repository).order_by(Repository.id)
        if repo_id is not None:
            stmt = stmt.where(Repository.id == repo_id)
        repos = list((await session.execute(stmt)).scalars().all())

        if not repos:
            print("No matching repositories found in database.")
            return 0

        rag = RAGService(session)
        if not dry_run:
            rag._ensure_collection(recreate_on_mismatch=recreate or True)

        file_svc = FileService(session)
        total_chunks = 0
        total_files = 0

        for repo in repos:
            files = list(
                (
                    await session.execute(
                        select(File).where(File.repository_id == repo.id).order_by(File.id)
                    )
                ).scalars().all()
            )
            code_files = [f for f in files if f.language]
            print(f"- Repo #{repo.id} '{repo.name}': {len(code_files)}/{len(files)} code files")
            if dry_run:
                continue

            file_ids = [f.id for f in files]
            if file_ids:
                await session.execute(
                    sql_delete(FileChunk).where(FileChunk.file_id.in_(file_ids))
                )
                await session.commit()

            await rag.delete_repository_vectors(repo.id)

            indexed_files = 0
            for f in code_files:
                raw_bytes = await file_svc.get_file_content(f)
                if not raw_bytes:
                    continue
                text = raw_bytes.decode("utf-8", errors="replace")
                chunk_count = await rag.index_file(f, text)
                if chunk_count > 0:
                    indexed_files += 1
                    total_files += 1
                    total_chunks += chunk_count

            repo.indexed_at = datetime.utcnow()
            await session.commit()
            print(f"  -> indexed {indexed_files} file(s)")

        print(f"Done. Indexed {total_files} file(s), {total_chunks} AST chunk(s).")
        return total_chunks


def main() -> None:
    parser = argparse.ArgumentParser(description="Batch re-index repositories with AST + Hybrid RAG.")
    parser.add_argument("--repo-id", type=int, default=None, help="Re-index only this repository ID")
    parser.add_argument(
        "--recreate",
        action="store_true",
        help="Recreate Qdrant collection if its schema differs from current settings",
    )
    parser.add_argument("--dry-run", action="store_true", help="List target repositories without modifying DB/Qdrant")
    args = parser.parse_args()
    asyncio.run(reindex_all(repo_id=args.repo_id, recreate=args.recreate, dry_run=args.dry_run))


if __name__ == "__main__":
    main()
