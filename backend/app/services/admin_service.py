"""AdminService — business logic for the admin panel."""
import asyncio
import logging
from contextlib import suppress
from pathlib import Path
from typing import Optional

import docker
from sqlalchemy import select, func, update, delete as sql_delete
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.user import User, UserRole
from app.models.activity_log import ActivityLog
from app.services.log_service import LogService, USER_BANNED, USER_ROLE_CHANGED, USER_DELETED
from app.schemas.admin import (
    UserListItem,
    UserListResponse,
    StatsResponse,
    LogListItem,
    LogListResponse,
)

logger = logging.getLogger(__name__)


class AdminService:
    def __init__(self, db: AsyncSession):
        self.db = db

    # ── User Management ────────────────────────────────────────────────────

    async def list_users(
        self,
        search: Optional[str] = None,
        page: int = 1,
        limit: int = 20,
    ) -> UserListResponse:
        """List all users with optional email search."""
        q = select(User)
        if search:
            q = q.where(User.email.ilike(f"%{search}%"))

        count_q = select(func.count()).select_from(q.subquery())
        total = (await self.db.execute(count_q)).scalar_one()

        offset = (page - 1) * limit
        rows = (
            await self.db.execute(
                q.order_by(User.created_at.desc()).offset(offset).limit(limit)
            )
        ).scalars().all()

        return UserListResponse(
            users=[UserListItem.model_validate(u) for u in rows],
            total=total,
            page=page,
            limit=limit,
        )

    async def ban_user(self, user_id: int, ban: bool, admin_id: int) -> User:
        """Toggle is_active flag on a user, revoke active tokens, and stop active workspaces when banning."""
        user = await self._get_user_or_404(user_id)
        user.is_active = not ban
        user.token_version = (user.token_version or 1) + 1
        user.refresh_version = (user.refresh_version or 1) + 1
        await self.db.commit()
        await self.db.refresh(user)

        if ban:
            from app.models.workspace import Workspace
            from app.services.workspace_service import WorkspaceService

            ws_rows = (
                await self.db.execute(
                    select(Workspace).where(
                        Workspace.user_id == user_id,
                        Workspace.status.in_(("creating", "starting", "running")),
                    )
                )
            ).scalars().all()
            if ws_rows:
                ws_service = WorkspaceService(self.db)
                for ws in ws_rows:
                    try:
                        await ws_service.stop_workspace(ws.id, user_id)
                    except Exception as exc:
                        logger.warning(
                            "Failed to stop workspace %s while banning user %s: %s",
                            ws.id,
                            user_id,
                            exc,
                        )

        await LogService(self.db).log(
            action=USER_BANNED,
            user_id=admin_id,
            metadata={"target_user_id": user_id, "banned": ban},
        )
        return user

    async def change_role(self, user_id: int, role: str, admin_id: int) -> User:
        """Promote or demote a user's role and invalidate existing tokens."""
        if role not in (UserRole.USER.value, UserRole.ADMIN.value):
            raise ValueError(f"Invalid role: {role}")
        user = await self._get_user_or_404(user_id)
        old_role = user.role
        user.role = role
        user.token_version = (user.token_version or 1) + 1
        user.refresh_version = (user.refresh_version or 1) + 1
        await self.db.commit()
        await self.db.refresh(user)
        await LogService(self.db).log(
            action=USER_ROLE_CHANGED,
            user_id=admin_id,
            metadata={"target_user_id": user_id, "from": old_role, "to": role},
        )
        return user

    async def delete_user_cascade(self, user_id: int, admin_id: int) -> dict:
        """Delete a user and all owned resources (workspaces, files, vectors)."""
        user = await self._get_user_or_404(user_id)
        if user_id == admin_id:
            raise ValueError("Admins cannot delete their own account")
        target_email = user.email

        await self._inline_delete_user(user_id)
        logger.info(f"Admin {admin_id} deleted user {user_id}")

        await LogService(self.db).log(
            action=USER_DELETED,
            user_id=admin_id,
            metadata={"target_user_id": user_id, "email": target_email},
        )
        return {"message": f"User {user_id} deleted", "user_id": user_id}

    async def _inline_delete_user(self, user_id: int):
        """Delete DB rows atomically first, then tear down containers, vectors, Redis memory, and disk files."""
        from app.models.file import Repository, FileChunk, File
        from app.models.workspace import Workspace
        from app.models.conversation import Conversation, ChatMessageRecord
        from app.models.execution import Execution
        from app.services.rag_service import RAGService
        from app.services.redis_memory import get_redis_memory
        from app.services.workspace_service import WorkspaceService

        # Gather side-effect identifiers before removing DB records.
        ws_targets = list(
            (
                await self.db.execute(
                    select(Workspace.id, Workspace.container_id, Workspace.volume_name).where(
                        Workspace.user_id == user_id
                    )
                )
            ).all()
        )
        conv_ids_list = list(
            (
                await self.db.execute(
                    select(Conversation.id).where(Conversation.user_id == user_id)
                )
            ).scalars().all()
        )
        repo_ids = list(
            (
                await self.db.execute(
                    select(Repository.id).where(Repository.owner_id == user_id)
                )
            ).scalars().all()
        )
        owned_file_rows = list(
            (
                await self.db.execute(
                    select(File.id, File.storage_path).where(File.owner_id == user_id)
                )
            ).all()
        )
        repo_file_rows = (
            list(
                (
                    await self.db.execute(
                        select(File.id, File.storage_path).where(
                            File.repository_id.in_(repo_ids)
                        )
                    )
                ).all()
            )
            if repo_ids
            else []
        )
        all_files_map = {fid: spath for fid, spath in (*owned_file_rows, *repo_file_rows)}
        file_ids = list(all_files_map.keys())
        candidate_paths = {p for p in all_files_map.values() if p}

        try:
            # 1. Delete chat messages & conversations BEFORE workspaces/users (FK-safe).
            conv_ids = select(Conversation.id).where(Conversation.user_id == user_id)
            await self.db.execute(
                sql_delete(ChatMessageRecord).where(
                    ChatMessageRecord.conversation_id.in_(conv_ids)
                )
            )
            await self.db.execute(
                sql_delete(Conversation).where(Conversation.user_id == user_id)
            )
            await self.db.execute(
                sql_delete(Execution).where(Execution.user_id == user_id)
            )

            # 2. Delete repository/file chunks, files, and repositories.
            if repo_ids:
                repo_file_ids_subq = select(File.id).where(
                    File.repository_id.in_(repo_ids)
                )
                await self.db.execute(
                    sql_delete(FileChunk).where(FileChunk.file_id.in_(repo_file_ids_subq))
                )
                await self.db.execute(
                    sql_delete(File).where(File.repository_id.in_(repo_ids))
                )
            owned_file_ids_subq = select(File.id).where(File.owner_id == user_id)
            await self.db.execute(
                sql_delete(FileChunk).where(FileChunk.file_id.in_(owned_file_ids_subq))
            )
            await self.db.execute(
                sql_delete(File).where(File.owner_id == user_id)
            )
            await self.db.execute(
                sql_delete(Repository).where(Repository.owner_id == user_id)
            )

            # 3. Delete workspaces, activity logs, and user row inside the same commit.
            await self.db.execute(
                sql_delete(Workspace).where(Workspace.user_id == user_id)
            )
            await self.db.execute(
                sql_delete(ActivityLog).where(ActivityLog.user_id == user_id)
            )
            await self.db.execute(
                sql_delete(User).where(User.id == user_id)
            )
            await self.db.commit()
        except Exception:
            await self.db.rollback()
            raise

        # Recompute shared storage paths still referenced by surviving rows before unlinking.
        still_referenced: set[str] = set()
        if candidate_paths:
            ref_rows = (
                await self.db.execute(
                    select(File.storage_path).where(File.storage_path.in_(candidate_paths))
                )
            ).scalars().all()
            still_referenced = {p for p in ref_rows if p}

        # Best-effort external cleanup after DB state is committed.
        ws_service = WorkspaceService(self.db)
        for ws_id, container_id, volume_name in ws_targets:
            with suppress(Exception):
                ws_service.cancel_setup_task(ws_id)
            try:
                if ws_service.docker_client:
                    await asyncio.to_thread(
                        ws_service._destroy_resources, container_id, volume_name
                    )
            except Exception as exc:
                logger.warning("Failed to destroy workspace %s resources: %s", ws_id, exc)

        redis_mem = get_redis_memory()
        for conv_id in conv_ids_list:
            with suppress(Exception):
                await redis_mem.clear(conv_id)

        rag = RAGService(self.db)
        for repo_id in repo_ids:
            with suppress(Exception):
                await rag.delete_repository_vectors(repo_id)
        for file_id in file_ids:
            with suppress(Exception):
                await rag.delete_file_vectors(file_id)
        with suppress(Exception):
            await rag.delete_owner_vectors(user_id)

        for storage_path in candidate_paths - still_referenced:
            with suppress(Exception):
                Path(storage_path).unlink(missing_ok=True)

    # ── Stats ──────────────────────────────────────────────────────────────

    async def get_stats(self) -> StatsResponse:
        """Compute platform-wide statistics."""
        from app.models.file import Repository
        from app.models.workspace import Workspace

        total_users = (await self.db.execute(select(func.count(User.id)))).scalar_one()
        active_users = (
            await self.db.execute(select(func.count(User.id)).where(User.is_active == True))
        ).scalar_one()
        total_repos = (await self.db.execute(select(func.count(Repository.id)))).scalar_one()
        total_workspaces = (await self.db.execute(select(func.count(Workspace.id)))).scalar_one()

        # Count running Docker containers (workspace names are `ica_ws_*`)
        active_containers = 0
        try:
            client = docker.from_env()
            containers = await asyncio.to_thread(
                client.containers.list,
                filters={"name": "ica_ws_", "status": "running"},
            )
            active_containers = len(containers)
        except Exception as e:
            logger.warning(f"Could not query Docker for container count: {e}")

        return StatsResponse(
            total_users=total_users,
            active_users=active_users,
            total_repos=total_repos,
            total_workspaces=total_workspaces,
            active_containers=active_containers,
        )

    # ── Logs ───────────────────────────────────────────────────────────────

    async def get_logs(
        self,
        user_id: Optional[int] = None,
        action: Optional[str] = None,
        start=None,
        end=None,
        page: int = 1,
        limit: int = 50,
    ) -> LogListResponse:
        """Fetch activity logs with optional filters, enriched with user email."""
        from app.services.log_service import LogService

        raw_logs, total = await LogService(self.db).get_logs(
            user_id=user_id, action=action, start=start, end=end, page=page, limit=limit
        )

        # Bulk-fetch emails for all user_ids found in logs
        user_ids = list({log.user_id for log in raw_logs if log.user_id})
        email_map: dict[int, str] = {}
        if user_ids:
            result = await self.db.execute(select(User.id, User.email).where(User.id.in_(user_ids)))
            email_map = {row.id: row.email for row in result}

        items = [
            LogListItem(
                id=log.id,
                user_id=log.user_id,
                user_email=email_map.get(log.user_id) if log.user_id else None,
                action=log.action,
                metadata=log.metadata_,
                created_at=log.created_at,
            )
            for log in raw_logs
        ]

        return LogListResponse(logs=items, total=total, page=page, limit=limit)

    # ── Helpers ────────────────────────────────────────────────────────────

    async def _get_user_or_404(self, user_id: int) -> User:
        result = await self.db.execute(select(User).where(User.id == user_id))
        user = result.scalar_one_or_none()
        if not user:
            from fastapi import HTTPException
            raise HTTPException(status_code=404, detail=f"User {user_id} not found")
        return user
