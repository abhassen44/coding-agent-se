"""Workspace service for managing persistent Docker sandbox environments."""
import asyncio
import logging
import os
import re
import shlex
from contextlib import suppress
from datetime import datetime, timedelta
from typing import Optional, List
from urllib.parse import urlparse

import docker
from docker.errors import NotFound, APIError, ImageNotFound
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy import select, desc, func, update

from app.models.workspace import Workspace
from app.models.file import Repository
from app.core.config import get_settings

settings = get_settings()
logger = logging.getLogger(__name__)

# Serialize create_workspace quota checks and track background setup tasks.
_CREATE_QUOTA_LOCK = asyncio.Lock()
_SETUP_TASKS: dict[int, asyncio.Task] = {}
_CANCELLED_WORKSPACES: set[int] = set()
_STALE_CREATING_TIMEOUT = timedelta(minutes=15)
_SETUP_CONTAINER_TIMEOUT_SECONDS = 600

# Language detection for file extensions
EXTENSION_LANGUAGES = {
    ".py": "python", ".js": "javascript", ".ts": "typescript",
    ".tsx": "typescript", ".jsx": "javascript", ".java": "java",
    ".cpp": "cpp", ".c": "c", ".go": "go", ".rs": "rust",
    ".html": "html", ".css": "css", ".json": "json",
    ".yaml": "yaml", ".yml": "yaml", ".md": "markdown",
    ".sh": "bash", ".sql": "sql", ".rb": "ruby", ".php": "php",
}


class WorkspaceService:
    """Manages persistent Docker workspace containers."""

    def __init__(self, db: AsyncSession):
        self.db = db
        try:
            self.docker_client = docker.from_env()
        except Exception as e:
            logger.warning(f"Docker client not available: {e}")
            self.docker_client = None

    @classmethod
    def cancel_setup_task(cls, workspace_id: int) -> None:
        """Mark a workspace setup as cancelled and cancel any in-flight setup task."""
        _CANCELLED_WORKSPACES.add(workspace_id)
        task = _SETUP_TASKS.pop(workspace_id, None)
        if task and not task.done():
            task.cancel()

    @staticmethod
    def _validate_repo_url(repo_url: str) -> str:
        """Allow only clean https:// repository URLs without embedded credentials or option injection."""
        cleaned = repo_url.strip()
        if not cleaned or cleaned.startswith("-") or any(c.isspace() for c in cleaned):
            raise ValueError("Invalid repository URL")
        parsed = urlparse(cleaned)
        if parsed.scheme != "https" or not parsed.netloc:
            raise ValueError("Only https:// repository URLs are allowed")
        if parsed.username is not None or parsed.password is not None:
            raise ValueError("Repository URL must not include embedded credentials")
        return cleaned

    async def _expire_stale_pending_workspaces(self) -> None:
        """Mark abandoned 'creating'/'starting' workspaces older than threshold as error."""
        cutoff = datetime.utcnow() - _STALE_CREATING_TIMEOUT
        stale_rows = (
            await self.db.execute(
                select(Workspace).where(
                    Workspace.status.in_(("creating", "starting")),
                    Workspace.created_at < cutoff,
                )
            )
        ).scalars().all()
        changed = False
        for ws in stale_rows:
            active_task = _SETUP_TASKS.get(ws.id)
            if active_task and not active_task.done():
                continue
            ws.status = "error"
            ws.error_message = "Workspace setup timed out"
            changed = True
        if changed:
            await self.db.commit()

    # ── Lifecycle ──────────────────────────────────────────────

    async def create_workspace(
        self,
        user_id: int,
        repo_url: Optional[str] = None,
        repo_id: Optional[int] = None,
        name: Optional[str] = None,
    ) -> Workspace:
        """Create a new workspace from a repo URL or DB repo."""
        if not self.docker_client:
            raise RuntimeError("Docker is not available. Please ensure Docker Desktop is running.")

        # Always verify repository ownership when repo_id is provided.
        if repo_id is not None:
            result = await self.db.execute(
                select(Repository).where(
                    Repository.id == repo_id,
                    Repository.owner_id == user_id,
                )
            )
            repo = result.scalar_one_or_none()
            if not repo:
                raise ValueError(f"Repository {repo_id} not found")
            repo_url = repo_url or repo.url
            name = name or repo.name

        if not repo_url and repo_id is None:
            raise ValueError("Either repo_url or repo_id must be provided")

        if repo_url:
            repo_url = self._validate_repo_url(repo_url)

        active_statuses = ("creating", "starting", "running")
        pending_statuses = ("creating", "starting")

        async with _CREATE_QUOTA_LOCK:
            await self._expire_stale_pending_workspaces()

            pending_user = await self.db.scalar(
                select(func.count(Workspace.id)).where(
                    Workspace.user_id == user_id,
                    Workspace.status.in_(pending_statuses),
                )
            )
            pending_global = await self.db.scalar(
                select(func.count(Workspace.id)).where(
                    Workspace.status.in_(pending_statuses)
                )
            )
            user_count = pending_user or 0
            total_count = pending_global or 0
            if self.docker_client:
                try:
                    user_count += len(
                        await asyncio.to_thread(
                            self.docker_client.containers.list,
                            filters={
                                "label": f"ica.user_id={user_id}",
                                "status": "running",
                            },
                        )
                    )
                    total_count += len(
                        await asyncio.to_thread(
                            self.docker_client.containers.list,
                            filters={"name": "ica_ws_", "status": "running"},
                        )
                    )
                except Exception as exc:
                    logger.warning("Could not count live workspace containers: %s", exc)
                    # Fall back to DB status when Docker cannot be queried.
                    user_count = await self.db.scalar(
                        select(func.count(Workspace.id)).where(
                            Workspace.user_id == user_id,
                            Workspace.status.in_(active_statuses),
                        )
                    ) or 0
                    total_count = await self.db.scalar(
                        select(func.count(Workspace.id)).where(
                            Workspace.status.in_(active_statuses)
                        )
                    ) or 0
            else:
                user_count = await self.db.scalar(
                    select(func.count(Workspace.id)).where(
                        Workspace.user_id == user_id,
                        Workspace.status.in_(active_statuses),
                    )
                ) or 0
                total_count = await self.db.scalar(
                    select(func.count(Workspace.id)).where(
                        Workspace.status.in_(active_statuses)
                    )
                ) or 0

            if user_count >= settings.max_workspaces_per_user:
                raise ValueError(
                    f"Workspace limit reached ({settings.max_workspaces_per_user}). "
                    "Stop or destroy an existing workspace first."
                )
            if total_count >= settings.max_workspaces_global:
                raise ValueError("Server workspace capacity reached. Try again later.")

            if not name:
                name = repo_url.rstrip("/").rsplit("/", 1)[-1].replace(".git", "") if repo_url else f"workspace_{repo_id}"
            docker_name = self._safe_docker_name(name)
            volume_name = f"ica_ws_{user_id}_{docker_name}_{int(datetime.utcnow().timestamp())}"
            base_image = settings.workspace_base_image

            # Create DB record while holding quota lock so concurrent requests see it immediately.
            workspace = Workspace(
                user_id=user_id,
                repo_id=repo_id,
                name=name,
                status="creating",
                base_image=base_image,
                volume_name=volume_name,
                repo_url=repo_url,
            )
            self.db.add(workspace)
            await self.db.commit()
            await self.db.refresh(workspace)

        _CANCELLED_WORKSPACES.discard(workspace.id)
        task = asyncio.create_task(
            self._background_setup(
                workspace.id,
                volume_name,
                base_image,
                repo_url,
                docker_name,
                user_id,
            )
        )
        _SETUP_TASKS[workspace.id] = task
        task.add_done_callback(lambda _t, wid=workspace.id: _SETUP_TASKS.pop(wid, None))

        return workspace

    async def _background_setup(
        self, workspace_id: int, volume_name: str, base_image: str, repo_url: Optional[str], name: str, user_id: int
    ):
        """Runs the blocking Docker setup and updates the DB with a new session."""
        from app.core.database import async_session_maker

        try:
            container_id = await asyncio.wait_for(
                asyncio.get_event_loop().run_in_executor(
                    None,
                    self._setup_container,
                    volume_name,
                    base_image,
                    repo_url,
                    name,
                    user_id,
                ),
                timeout=_SETUP_CONTAINER_TIMEOUT_SECONDS,
            )
            async with async_session_maker() as db:
                workspace = await db.get(Workspace, workspace_id)
                if (
                    workspace is None
                    or workspace.status == "destroyed"
                    or workspace_id in _CANCELLED_WORKSPACES
                ):
                    await asyncio.to_thread(self._destroy_resources, container_id, volume_name)
                    _CANCELLED_WORKSPACES.discard(workspace_id)
                    return
                workspace.container_id = container_id
                workspace.status = "running"
                workspace.last_accessed_at = datetime.utcnow()
                await db.commit()
        except asyncio.CancelledError:
            await asyncio.to_thread(self._destroy_resources, None, volume_name)
            async with async_session_maker() as db:
                workspace = await db.get(Workspace, workspace_id)
                if workspace and workspace.status == "creating":
                    workspace.status = "error"
                    workspace.error_message = "Workspace setup was cancelled"
                    await db.commit()
            _CANCELLED_WORKSPACES.discard(workspace_id)
        except Exception as e:
            logger.error(f"Failed to create workspace in background: {e}")
            await asyncio.to_thread(self._destroy_resources, None, volume_name)
            async with async_session_maker() as db:
                workspace = await db.get(Workspace, workspace_id)
                if workspace and workspace.status != "destroyed":
                    workspace.status = "error"
                    workspace.error_message = (
                        "Workspace setup timed out"
                        if isinstance(e, asyncio.TimeoutError)
                        else str(e)
                    )
                    await db.commit()
            _CANCELLED_WORKSPACES.discard(workspace_id)

    def _setup_container(
        self, volume_name: str, base_image: str, repo_url: Optional[str], name: str, user_id: int
    ) -> str:
        """Create volume, start container, clone repo. Runs in thread pool."""
        # Ensure image exists
        try:
            self.docker_client.images.get(base_image)
        except ImageNotFound:
            logger.info(f"Pulling image {base_image}...")
            self.docker_client.images.pull(base_image)

        # Create volume
        self.docker_client.volumes.create(name=volume_name)

        # Define port bindings for local previewing (loopback only by default)
        bind_host = settings.preview_bind_host
        port_bindings = {
            "3000/tcp": (bind_host, None),
            "5000/tcp": (bind_host, None),
            "5173/tcp": (bind_host, None),
            "8000/tcp": (bind_host, None),
            "8080/tcp": (bind_host, None),
        }

        # Start container with volume mounted and security hardening
        run_kwargs: dict = {
            "image": base_image,
            "command": "sleep infinity",  # Keep alive
            "volumes": {volume_name: {"bind": "/workspace", "mode": "rw"}},
            "working_dir": "/workspace",
            "name": f"ica_ws_{name}_{volume_name[-8:]}",
            "detach": True,
            "mem_limit": settings.workspace_memory_limit,
            "cpu_period": 100000,
            "cpu_quota": settings.workspace_cpu_quota,
            "pids_limit": settings.workspace_pids_limit,
            "cap_drop": ["ALL"],
            "security_opt": ["no-new-privileges:true"],
            "labels": {"ica.workspace": "true", "ica.user_id": str(user_id)},
        }
        if settings.workspace_network_disabled:
            run_kwargs["network_disabled"] = True
        else:
            run_kwargs["ports"] = port_bindings
            if settings.workspace_network_mode:
                run_kwargs["network_mode"] = settings.workspace_network_mode

        try:
            container = self.docker_client.containers.run(**run_kwargs)
        except Exception:
            with suppress(Exception):
                self.docker_client.volumes.get(volume_name).remove(force=True)
            raise

        # Clone repo inside container (skip for local repos with no URL)
        if repo_url:
            exit_code, output = container.exec_run(
                [
                    "/bin/sh",
                    "-c",
                    f"GIT_TERMINAL_PROMPT=0 git -c core.hooksPath=/dev/null clone -- {shlex.quote(repo_url)} .",
                ],
                workdir="/workspace",
            )
            if exit_code != 0:
                error_msg = output.decode("utf-8", errors="replace")
                # If directory not empty (already cloned), that's okay
                if "already exists and is not an empty directory" not in error_msg:
                    with suppress(Exception):
                        container.remove(force=True)
                    with suppress(Exception):
                        self.docker_client.volumes.get(volume_name).remove(force=True)
                    raise ValueError(f"Git clone failed: {error_msg.strip()[:300]}")
        else:
            logger.info(f"Local repo — skipping git clone for workspace '{name}'")

        return container.id

    async def start_workspace(self, workspace_id: int, user_id: int) -> Workspace:
        """Start a stopped workspace after reconciling live container state."""
        workspace = await self._get_owned(workspace_id, user_id)
        if not workspace:
            raise ValueError("Workspace not found")
        if workspace.status == "creating":
            raise ValueError("Workspace is still being created")
        if not workspace.container_id:
            raise ValueError("No container associated with this workspace")

        if self.docker_client:
            actual_status = await asyncio.get_event_loop().run_in_executor(
                None, self._check_container_status, workspace.container_id
            )
            if workspace.status == "running" and actual_status == "running":
                return workspace

        await asyncio.get_event_loop().run_in_executor(
            None, self._start_container, workspace.container_id
        )
        workspace.status = "running"
        workspace.error_message = None
        workspace.last_accessed_at = datetime.utcnow()
        await self.db.commit()
        await self.db.refresh(workspace)
        return workspace

    def _start_container(self, container_id: str):
        try:
            container = self.docker_client.containers.get(container_id)
            container.start()
        except NotFound:
            raise ValueError("Container no longer exists")
        except APIError as exc:
            raise ValueError(f"Failed to start container: {exc}")

    async def stop_workspace(self, workspace_id: int, user_id: int) -> Workspace:
        """Stop a running or creating workspace cleanly."""
        workspace = await self._get_owned(workspace_id, user_id)
        if not workspace:
            raise ValueError("Workspace not found")

        if workspace.status in ("creating", "starting"):
            self.cancel_setup_task(workspace_id)

        if self.docker_client and workspace.container_id:
            actual_status = await asyncio.get_event_loop().run_in_executor(
                None, self._check_container_status, workspace.container_id
            )
            if workspace.status == "stopped" and actual_status != "running":
                return workspace
            await asyncio.get_event_loop().run_in_executor(
                None, self._stop_container, workspace.container_id
            )
        elif workspace.status == "stopped":
            return workspace

        workspace.status = "stopped"
        await self.db.commit()
        await self.db.refresh(workspace)
        return workspace

    def _stop_container(self, container_id: str):
        try:
            container = self.docker_client.containers.get(container_id)
            container.stop(timeout=5)
        except (NotFound, APIError):
            pass

    async def destroy_workspace(self, workspace_id: int, user_id: int) -> None:
        """Cancel any active setup, detach conversations, delete DB row, then remove container and volume."""
        from app.models.conversation import Conversation

        workspace = await self._get_owned(workspace_id, user_id)
        if not workspace:
            raise ValueError("Workspace not found")

        self.cancel_setup_task(workspace_id)
        container_id = workspace.container_id
        volume_name = workspace.volume_name

        try:
            await self.db.execute(
                update(Conversation)
                .where(Conversation.workspace_id == workspace_id)
                .values(workspace_id=None)
            )
            await self.db.delete(workspace)
            await self.db.commit()
        except Exception:
            await self.db.rollback()
            raise

        if self.docker_client:
            try:
                await asyncio.get_event_loop().run_in_executor(
                    None, self._destroy_resources, container_id, volume_name
                )
            except Exception as exc:
                logger.warning("Docker resource cleanup failed for workspace %s: %s", workspace_id, exc)

    def _destroy_resources(self, container_id: Optional[str], volume_name: Optional[str]):
        if not self.docker_client:
            return
        if container_id:
            try:
                container = self.docker_client.containers.get(container_id)
                container.remove(force=True)
            except (NotFound, APIError):
                pass
        if volume_name:
            try:
                volume = self.docker_client.volumes.get(volume_name)
                volume.remove(force=True)
            except (NotFound, APIError):
                pass

    # ── Queries ────────────────────────────────────────────────

    async def get_workspace(self, workspace_id: int, user_id: int) -> Optional[Workspace]:
        """Get workspace with live status refresh."""
        workspace = await self._get_owned(workspace_id, user_id)
        if workspace and workspace.container_id and workspace.status not in ("destroyed", "creating"):
            # Refresh status from Docker
            actual_status = await asyncio.get_event_loop().run_in_executor(
                None, self._check_container_status, workspace.container_id
            )
            if actual_status and actual_status != workspace.status:
                workspace.status = actual_status
                await self.db.commit()
                await self.db.refresh(workspace)
        return workspace

    def _check_container_status(self, container_id: str) -> Optional[str]:
        try:
            container = self.docker_client.containers.get(container_id)
            docker_status = container.status  # running, exited, paused, etc.
            if docker_status == "running":
                return "running"
            elif docker_status in ("exited", "dead"):
                return "stopped"
            return None
        except NotFound:
            return "stopped"

    async def list_workspaces(
        self, user_id: int, limit: int = 20, offset: int = 0
    ) -> tuple[list[Workspace], int]:
        """List user's workspaces."""
        count_result = await self.db.execute(
            select(func.count()).select_from(Workspace).where(
                Workspace.user_id == user_id,
                Workspace.status != "destroyed",
            )
        )
        total = count_result.scalar() or 0

        result = await self.db.execute(
            select(Workspace)
            .where(Workspace.user_id == user_id, Workspace.status != "destroyed")
            .order_by(desc(Workspace.created_at))
            .limit(limit)
            .offset(offset)
        )
        return list(result.scalars().all()), total

    async def _get_owned(self, workspace_id: int, user_id: int) -> Optional[Workspace]:
        result = await self.db.execute(
            select(Workspace).where(
                Workspace.id == workspace_id,
                Workspace.user_id == user_id,
            )
        )
        return result.scalar_one_or_none()

    async def touch_activity(self, workspace: Workspace, min_interval_seconds: int = 60) -> None:
        """Update last_accessed_at throttled to reduce redundant commits."""
        now = datetime.utcnow()
        if (
            workspace.last_accessed_at is None
            or (now - workspace.last_accessed_at).total_seconds() >= min_interval_seconds
        ):
            workspace.last_accessed_at = now
            await self.db.commit()

    # ── File System Operations ─────────────────────────────────

    async def list_files(self, workspace_id: int, user_id: int, path: str = ".") -> list[dict]:
        """List files/dirs in a workspace path."""
        workspace = await self._get_running(workspace_id, user_id)
        full_path = self._resolve_path(workspace.work_dir, path)
        root_q = self._shell_quote(workspace.work_dir.rstrip("/"))
        target_q = self._shell_quote(full_path)

        output = await self._exec(
            workspace.container_id,
            f'ROOT=$(readlink -f -- {root_q}); TARGET=$(readlink -f -- {target_q}); '
            f'case "$TARGET" in "$ROOT"|"$ROOT"/*) ls -laF --group-directories-first -- {target_q} ;; '
            f'*) echo "Path escapes workspace" >&2; exit 1 ;; esac',
        )
        entries = []
        clean_dir = path.strip("/")
        for line in output.strip().split("\n"):
            if line.startswith("total") or not line.strip():
                continue
            parts = line.split(None, 8)
            if len(parts) < 9:
                continue
            mode = parts[0]
            raw_name = parts[8]
            if " -> " in raw_name:
                raw_name = raw_name.split(" -> ", 1)[0]

            is_dir = mode.startswith("d")
            # Strip only the single type indicator added by ls -F matching the entry type.
            if raw_name:
                if is_dir and raw_name.endswith("/"):
                    raw_name = raw_name[:-1]
                elif mode.startswith("l") and raw_name.endswith("@"):
                    raw_name = raw_name[:-1]
                elif mode.startswith("-") and "x" in mode[:10] and raw_name.endswith("*"):
                    raw_name = raw_name[:-1]
                elif mode.startswith(("s", "p")) and raw_name[-1] in ("=", "|"):
                    raw_name = raw_name[:-1]

            name = raw_name.strip()
            if name in ("", ".", ".."):
                continue

            size = int(parts[4]) if (not is_dir and parts[4].isdigit()) else None
            entry_path = name if clean_dir in ("", ".") else f"{clean_dir}/{name}"
            entries.append({
                "name": name,
                "path": entry_path,
                "type": "dir" if is_dir else "file",
                "size": size,
            })

        await self.touch_activity(workspace)
        return entries

    async def read_file(self, workspace_id: int, user_id: int, path: str) -> dict:
        """Read file content from workspace."""
        workspace = await self._get_running(workspace_id, user_id)
        full_path = self._resolve_path(workspace.work_dir, path)
        root_q = self._shell_quote(workspace.work_dir.rstrip("/"))
        target_q = self._shell_quote(full_path)

        content = await self._exec(
            workspace.container_id,
            f'ROOT=$(readlink -f -- {root_q}); TARGET=$(readlink -f -- {target_q}); '
            f'case "$TARGET" in "$ROOT"|"$ROOT"/*) cat -- {target_q} ;; '
            f'*) echo "Path escapes workspace via symlink" >&2; exit 1 ;; esac',
        )

        # Detect language
        ext = ""
        if "." in path:
            ext = "." + path.rsplit(".", 1)[-1].lower()
        language = EXTENSION_LANGUAGES.get(ext)

        workspace.last_accessed_at = datetime.utcnow()
        await self.db.commit()

        return {"path": path, "content": content, "language": language}

    async def write_file(self, workspace_id: int, user_id: int, path: str, content: str) -> dict:
        """Write content to a file in the workspace."""
        workspace = await self._get_running(workspace_id, user_id)
        full_path = self._resolve_path(workspace.work_dir, path)
        quoted_path = self._shell_quote(full_path)
        root_q = self._shell_quote(workspace.work_dir.rstrip("/"))

        # Ensure parent directory exists, write via base64 with symlink check, and verify bytes in one exec
        import base64
        parent_dir = "/".join(full_path.split("/")[:-1]) or workspace.work_dir
        parent_q = self._shell_quote(parent_dir)
        encoded = base64.b64encode(content.encode("utf-8")).decode("ascii")
        verify_out = await self._exec(
            workspace.container_id,
            f'mkdir -p -- {parent_q} && '
            f'ROOT=$(readlink -f -- {root_q}) && PARENT=$(readlink -f -- {parent_q}) && '
            f'TARGET=$(readlink -f -- {quoted_path} 2>/dev/null || printf "%s" "$PARENT/$(basename -- {quoted_path})") && '
            f'case "$PARENT" in "$ROOT"|"$ROOT"/*) '
            f'case "$TARGET" in "$ROOT"|"$ROOT"/*) '
            f'printf \'%s\' {self._shell_quote(encoded)} | base64 -d > {quoted_path} && '
            f'wc -c < {quoted_path} ;; '
            f'*) echo "Path escapes workspace via symlink" >&2; exit 1 ;; esac ;; '
            f'*) echo "Parent path escapes workspace via symlink" >&2; exit 1 ;; esac',
        )
        expected_bytes = len(content.encode("utf-8"))
        try:
            actual_bytes = int(verify_out.strip())
        except ValueError:
            raise ValueError(f"Write verification failed for {path}: unexpected wc output: {verify_out!r}")
        if actual_bytes != expected_bytes:
            raise ValueError(
                f"Write verification failed for {path}: "
                f"expected {expected_bytes} bytes, got {actual_bytes}"
            )

        workspace.last_accessed_at = datetime.utcnow()
        await self.db.commit()

        return {"path": path, "status": "written"}

    async def create_file(
        self, workspace_id: int, user_id: int, path: str, is_directory: bool = False, content: str = ""
    ) -> dict:
        """Create a new file or directory."""
        workspace = await self._get_running(workspace_id, user_id)
        full_path = self._resolve_path(workspace.work_dir, path)
        quoted_path = self._shell_quote(full_path)
        root_q = self._shell_quote(workspace.work_dir.rstrip("/"))
        parent = "/".join(full_path.split("/")[:-1]) or workspace.work_dir
        parent_q = self._shell_quote(parent)

        if is_directory:
            await self._exec(
                workspace.container_id,
                f"mkdir -p -- {quoted_path} && "
                f'ROOT=$(readlink -f -- {root_q}) && TARGET=$(readlink -f -- {quoted_path}) && '
                f'case "$TARGET" in "$ROOT"|"$ROOT"/*) true ;; *) echo "Path escapes workspace" >&2; exit 1 ;; esac',
            )
        else:
            await self._exec(
                workspace.container_id,
                f"mkdir -p -- {parent_q}",
            )
            if content:
                import base64
                encoded = base64.b64encode(content.encode("utf-8")).decode("ascii")
                await self._exec(
                    workspace.container_id,
                    f'ROOT=$(readlink -f -- {root_q}); PARENT=$(readlink -f -- {parent_q}); '
                    f'TARGET=$(readlink -f -- {quoted_path} 2>/dev/null || printf "%s" "$PARENT/$(basename -- {quoted_path})"); '
                    f'case "$PARENT" in "$ROOT"|"$ROOT"/*) '
                    f'case "$TARGET" in "$ROOT"|"$ROOT"/*) '
                    f'printf \'%s\' {self._shell_quote(encoded)} | base64 -d > {quoted_path} ;; '
                    f'*) echo "Path escapes workspace via symlink" >&2; exit 1 ;; esac ;; '
                    f'*) echo "Parent path escapes workspace via symlink" >&2; exit 1 ;; esac',
                )
            else:
                await self._exec(
                    workspace.container_id,
                    f'ROOT=$(readlink -f -- {root_q}); PARENT=$(readlink -f -- {parent_q}); '
                    f'case "$PARENT" in "$ROOT"|"$ROOT"/*) touch -- {quoted_path} ;; '
                    f'*) echo "Parent path escapes workspace via symlink" >&2; exit 1 ;; esac',
                )

        workspace.last_accessed_at = datetime.utcnow()
        await self.db.commit()

        return {"path": path, "type": "dir" if is_directory else "file", "status": "created"}

    async def delete_file(self, workspace_id: int, user_id: int, path: str) -> dict:
        """Delete a file or directory."""
        workspace = await self._get_running(workspace_id, user_id)
        full_path = self._resolve_path(workspace.work_dir, path)

        # Safety: prevent deleting workspace root
        if full_path.rstrip("/") == workspace.work_dir.rstrip("/"):
            raise ValueError("Cannot delete workspace root directory")

        parent_dir = "/".join(full_path.split("/")[:-1]) or workspace.work_dir
        root_q = self._shell_quote(workspace.work_dir.rstrip("/"))
        parent_q = self._shell_quote(parent_dir)
        target_q = self._shell_quote(full_path)

        await self._exec(
            workspace.container_id,
            f'ROOT=$(readlink -f -- {root_q}); PARENT=$(readlink -f -- {parent_q}); '
            f'case "$PARENT" in "$ROOT"|"$ROOT"/*) rm -rf -- {target_q} ;; '
            f'*) echo "Path escapes workspace via symlink" >&2; exit 1 ;; esac',
        )
        workspace.last_accessed_at = datetime.utcnow()
        await self.db.commit()
        return {"path": path, "status": "deleted"}

    async def undo_workspace(self, workspace_id: int, user_id: int):
        """Restore the previous shadow Git checkpoint inside a running workspace."""
        from app.services.shadow_git import undo_snapshot

        workspace = await self._get_running(workspace_id, user_id)
        result = await undo_snapshot(workspace.container_id)
        await self.touch_activity(workspace)
        return result

    async def redo_workspace(self, workspace_id: int, user_id: int):
        """Re-apply a previously undone shadow Git checkpoint inside a running workspace."""
        from app.services.shadow_git import redo_snapshot

        workspace = await self._get_running(workspace_id, user_id)
        result = await redo_snapshot(workspace.container_id)
        await self.touch_activity(workspace)
        return result

    async def get_workspace_checkpoints(self, workspace_id: int, user_id: int):
        """Return shadow Git undo/redo status and current diff for a running workspace."""
        from app.services.shadow_git import get_checkpoint_status

        workspace = await self._get_running(workspace_id, user_id)
        return await get_checkpoint_status(workspace.container_id)

    async def get_workspace_ports(self, workspace_id: int, user_id: int) -> dict[str, int]:
        """Get the mapped host ports for the workspace container."""
        workspace = await self._get_owned(workspace_id, user_id)
        if not workspace or not workspace.container_id:
            return {}

        try:
            return await asyncio.get_event_loop().run_in_executor(
                None, self._resolve_container_ports, workspace.container_id
            )
        except Exception as e:
            logger.warning(f"Failed to get container ports for {workspace_id}: {e}")
            return {}

    def _resolve_container_ports(self, container_id: str) -> dict[str, int]:
        if not self.docker_client:
            return {}
        try:
            container = self.docker_client.containers.get(container_id)
            ports = container.attrs.get('NetworkSettings', {}).get('Ports', {}) or {}
            mapping = {}
            for container_port, host_bindings in ports.items():
                if host_bindings:
                    host_port = host_bindings[0].get('HostPort')
                    if host_port:
                        port_num = container_port.split('/')[0]
                        mapping[port_num] = int(host_port)
            return mapping
        except Exception:
            return {}

    # ── Helpers ─────────────────────────────────────────────────

    async def _get_running(self, workspace_id: int, user_id: int) -> Workspace:
        """Get workspace and verify it's running."""
        workspace = await self._get_owned(workspace_id, user_id)
        if not workspace:
            raise ValueError("Workspace not found")
        if workspace.status != "running":
            raise ValueError(f"Workspace is not running (status: {workspace.status})")
        if not workspace.container_id:
            raise ValueError("No container associated with this workspace")
        return workspace

    @staticmethod
    def _safe_docker_name(name: str) -> str:
        """Convert a display name into a valid, bounded Docker name."""
        slug = re.sub(r"[^a-zA-Z0-9_.-]+", "-", name or "").strip(".-_")
        return (slug or "workspace")[:48]

    @staticmethod
    def _resolve_path(work_dir: str, relative_path: str) -> str:
        """Resolve and sanitize a path inside the workspace."""
        # Prevent path traversal
        clean = relative_path.replace("\\", "/").strip("/")
        if ".." in clean.split("/"):
            raise ValueError("Path traversal is not allowed")
        if clean == "." or clean == "":
            return work_dir
        return f"{work_dir}/{clean}"

    @staticmethod
    def _shell_quote(value: str) -> str:
        """Quote shell arguments before passing them to `docker exec`."""
        return shlex.quote(value)

    async def _exec(self, container_id: str, command: str, check: bool = True) -> str:
        """Execute a command inside a container and return stdout."""
        output = await asyncio.get_event_loop().run_in_executor(
            None, self._exec_sync, container_id, command, check
        )
        return output

    def _exec_sync(self, container_id: str, command: str, check: bool = True) -> str:
        """Blocking exec inside container."""
        try:
            container = self.docker_client.containers.get(container_id)
            exit_code, output = container.exec_run(
                ["/bin/sh", "-c", command], workdir="/workspace"
            )
            text = output.decode("utf-8", errors="replace")
            if exit_code != 0:
                logger.debug(f"Command '{command[:50]}' exited with {exit_code}: {text[:200]}")
                if check:
                    error_text = text.strip() or f"Command failed with exit code {exit_code}"
                    raise ValueError(error_text)
            return text
        except NotFound:
            raise ValueError("Workspace container not found. It may have been removed.")
        except APIError as e:
            raise RuntimeError(f"Docker API error: {e}")
