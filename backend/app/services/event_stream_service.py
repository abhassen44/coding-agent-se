"""Durable Event-Stream Manager & Cancellation Coordinator (Phase 6).

Coordinates live in-process SSE subscribers, cooperative cancellation, active
container subprocess termination, hot Redis event buffers (`run:{id}:events`),
and durable PostgreSQL `agent_runs` / `agent_events` persistence.
"""
from __future__ import annotations

import asyncio
import logging
from contextlib import suppress
from datetime import datetime, timezone
from typing import Any, AsyncGenerator, Optional

from sqlalchemy import select, update
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.conversation import AgentEvent, AgentRun
from app.services.policy_hooks import approval_broker
from app.services.redis_memory import RedisMemory, get_redis_memory

logger = logging.getLogger(__name__)

TERMINAL_RUN_STATUSES = frozenset({"completed", "cancelled", "error"})


class AgentRunManager:
    """In-process coordinator paired with Redis + PostgreSQL durable run state."""

    def __init__(self) -> None:
        self._cancel_events: dict[str, asyncio.Event] = {}
        self._processes: dict[str, set[asyncio.subprocess.Process]] = {}
        self._subscribers: dict[str, set[asyncio.Queue[Optional[dict[str, Any]]]]] = {}
        self._seq_counters: dict[str, int] = {}
        self._pending_db_events: dict[str, list[AgentEvent]] = {}
        self._background_tasks: dict[str, asyncio.Task[Any]] = {}

    # ── In-Process Cancellation & Child Process Tracking ──────────

    def register_run_runtime(self, run_id: str, initial_seq: int = 0) -> asyncio.Event:
        """Initialize in-memory sequence counter and cancel signal for an active run."""
        ev = self._cancel_events.get(run_id)
        if ev is None:
            ev = asyncio.Event()
            self._cancel_events[run_id] = ev
        self._seq_counters.setdefault(run_id, initial_seq)
        self._pending_db_events.setdefault(run_id, [])
        return ev

    def next_seq(self, run_id: str) -> int:
        cur = self._seq_counters.get(run_id, 0) + 1
        self._seq_counters[run_id] = cur
        return cur

    def register_process(self, run_id: Optional[str], proc: asyncio.subprocess.Process) -> None:
        if not run_id:
            return
        self._processes.setdefault(run_id, set()).add(proc)

    def unregister_process(self, run_id: Optional[str], proc: asyncio.subprocess.Process) -> None:
        if not run_id:
            return
        procs = self._processes.get(run_id)
        if procs:
            procs.discard(proc)
            if not procs:
                self._processes.pop(run_id, None)

    def register_background_task(self, run_id: str, task: asyncio.Task[Any]) -> None:
        self._background_tasks[run_id] = task
        task.add_done_callback(lambda _t: self._background_tasks.pop(run_id, None))

    def mark_cancelled_local(self, run_id: str) -> int:
        """Trigger local cancel signal, unblock approvals, and kill active subprocesses."""
        ev = self._cancel_events.get(run_id)
        if ev is None:
            ev = asyncio.Event()
            self._cancel_events[run_id] = ev
        ev.set()

        approval_broker.cancel_run(run_id)

        killed = 0
        for proc in list(self._processes.get(run_id, ())):
            if proc.returncode is None:
                with suppress(ProcessLookupError, Exception):
                    proc.kill()
                    killed += 1
        return killed

    def is_cancelled_local(self, run_id: Optional[str]) -> bool:
        if not run_id:
            return False
        ev = self._cancel_events.get(run_id)
        return bool(ev and ev.is_set())

    async def is_cancelled(
        self, run_id: Optional[str], redis_mem: Optional[RedisMemory] = None
    ) -> bool:
        """Check local cancel event first, then Redis cooperative flag."""
        if not run_id:
            return False
        if self.is_cancelled_local(run_id):
            return True
        rmem = redis_mem or get_redis_memory()
        if await rmem.is_run_cancelled(run_id):
            self.mark_cancelled_local(run_id)
            return True
        return False

    # ── Live Subscriber Pub/Sub ───────────────────────────────────

    def subscribe(self, run_id: str) -> asyncio.Queue[Optional[dict[str, Any]]]:
        q: asyncio.Queue[Optional[dict[str, Any]]] = asyncio.Queue()
        self._subscribers.setdefault(run_id, set()).add(q)
        return q

    def unsubscribe(self, run_id: str, q: asyncio.Queue[Optional[dict[str, Any]]]) -> None:
        subs = self._subscribers.get(run_id)
        if subs:
            subs.discard(q)
            if not subs:
                self._subscribers.pop(run_id, None)

    def _broadcast_local(self, run_id: str, event: Optional[dict[str, Any]]) -> None:
        for q in list(self._subscribers.get(run_id, ())):
            with suppress(Exception):
                q.put_nowait(event)

    def cleanup_runtime(self, run_id: str) -> None:
        """Close live tail queues after terminal state and release ephemeral tracking."""
        self._broadcast_local(run_id, None)
        self._processes.pop(run_id, None)
        self._pending_db_events.pop(run_id, None)
        self._seq_counters.pop(run_id, None)
        self._cancel_events.pop(run_id, None)

    # ── Durable Postgres + Hot Redis Persistence ──────────────────

    async def create_run(
        self,
        db: AsyncSession,
        *,
        run_id: str,
        conversation_id: int,
        user_id: int,
        workspace_id: int,
        prompt: str,
        model_used: Optional[str] = None,
    ) -> AgentRun:
        """Create a durable `AgentRun` row and register its local runtime structures."""
        self.register_run_runtime(run_id, initial_seq=0)
        run = AgentRun(
            run_id=run_id,
            conversation_id=conversation_id,
            user_id=user_id,
            workspace_id=workspace_id,
            status="running",
            model_used=model_used,
            prompt=prompt,
            last_seq=0,
        )
        db.add(run)
        await db.commit()
        return run

    async def append_event(
        self,
        db: Optional[AsyncSession],
        *,
        run_id: str,
        conversation_id: int,
        event: dict[str, Any],
        redis_mem: Optional[RedisMemory] = None,
        flush_now: Optional[bool] = None,
    ) -> dict[str, Any]:
        """Assign monotonic `seq_id`, fan out live + Redis immediately, and batch/flush DB."""
        seq_id = self.next_seq(run_id)
        enriched = {**event, "run_id": run_id, "seq_id": seq_id}
        etype = str(enriched.get("type") or "unknown")

        # Broadcast immediately to live SSE replay tails and hot Redis buffer
        self._broadcast_local(run_id, enriched)
        rmem = redis_mem or get_redis_memory()
        await rmem.push_run_event(run_id, enriched)

        if db is None:
            return enriched

        row = AgentEvent(
            run_id=run_id,
            conversation_id=conversation_id,
            seq_id=seq_id,
            event_type=etype[:40],
            payload_json=enriched,
        )
        pending = self._pending_db_events.setdefault(run_id, [])
        pending.append(row)

        should_flush = flush_now if flush_now is not None else (etype != "token" or len(pending) >= 16)
        if should_flush:
            await self.flush_db_events(db, run_id=run_id, last_seq=seq_id)

        return enriched

    async def flush_db_events(
        self, db: AsyncSession, *, run_id: str, last_seq: Optional[int] = None
    ) -> None:
        """Persist queued `AgentEvent` rows and advance `AgentRun.last_seq` atomically."""
        pending = self._pending_db_events.get(run_id)
        seq_target = last_seq if last_seq is not None else self._seq_counters.get(run_id, 0)
        if not pending:
            if seq_target:
                try:
                    await db.execute(
                        update(AgentRun)
                        .where(AgentRun.run_id == run_id)
                        .values(last_seq=seq_target)
                    )
                    await db.commit()
                except Exception as exc:
                    with suppress(Exception):
                        await db.rollback()
                    logger.warning("Non-fatal AgentRun last_seq update failed: %s", exc)
            return

        batch = list(pending)
        pending.clear()
        try:
            db.add_all(batch)
            max_seq = max(seq_target, max(ev.seq_id for ev in batch))
            await db.execute(
                update(AgentRun)
                .where(AgentRun.run_id == run_id)
                .values(last_seq=max_seq)
            )
            await db.commit()
        except Exception as exc:
            with suppress(Exception):
                await db.rollback()
            logger.warning("Non-fatal AgentEvent batch commit failed: %s", exc)

    async def update_run_status(
        self,
        db: AsyncSession,
        *,
        run_id: str,
        status: str,
        model_used: Optional[str] = None,
        can_undo: Optional[bool] = None,
        can_redo: Optional[bool] = None,
        error_message: Optional[str] = None,
    ) -> None:
        """Update durable `AgentRun` metadata via targeted SQL update."""
        await self.flush_db_events(db, run_id=run_id)
        values: dict[str, Any] = {"status": status}
        if model_used is not None:
            values["model_used"] = model_used
        if can_undo is not None:
            values["can_undo"] = can_undo
        if can_redo is not None:
            values["can_redo"] = can_redo
        if error_message is not None:
            values["error_message"] = error_message[:4000]
        if status in TERMINAL_RUN_STATUSES:
            values["completed_at"] = datetime.now(timezone.utc)

        try:
            await db.execute(
                update(AgentRun).where(AgentRun.run_id == run_id).values(**values)
            )
            await db.commit()
        except Exception as exc:
            with suppress(Exception):
                await db.rollback()
            logger.warning("Non-fatal AgentRun status update failed: %s", exc)

    async def cancel_run(
        self,
        db: AsyncSession,
        *,
        run_id: str,
        user_id: int,
        redis_mem: Optional[RedisMemory] = None,
    ) -> tuple[bool, Optional[str]]:
        """Stop an active run owned by `user_id` across memory, subprocesses, Redis, and DB."""
        run = await self.get_run(db, run_id)
        if not run:
            return False, None
        if int(run.user_id) != user_id:
            raise PermissionError("Cannot cancel run belonging to another user")

        current_status = str(run.status)
        self.mark_cancelled_local(run_id)
        rmem = redis_mem or get_redis_memory()
        await rmem.set_run_cancelled(run_id)

        if current_status not in TERMINAL_RUN_STATUSES:
            await self.update_run_status(
                db, run_id=run_id, status="cancelled", error_message="Cancelled by user"
            )
            return True, "cancelled"
        return True, current_status

    # ── Durable Run & Replay Queries ──────────────────────────────

    async def get_run(self, db: AsyncSession, run_id: str) -> Optional[AgentRun]:
        result = await db.execute(select(AgentRun).where(AgentRun.run_id == run_id))
        return result.scalar_one_or_none()

    async def get_active_run_for_workspace(
        self, db: AsyncSession, *, workspace_id: int, user_id: int
    ) -> Optional[AgentRun]:
        result = await db.execute(
            select(AgentRun)
            .where(
                AgentRun.workspace_id == workspace_id,
                AgentRun.user_id == user_id,
                AgentRun.status.in_(("running", "awaiting_approval")),
            )
            .order_by(AgentRun.created_at.desc(), AgentRun.id.desc())
            .limit(1)
        )
        return result.scalar_one_or_none()

    async def list_events(
        self,
        db: AsyncSession,
        *,
        run_id: str,
        after_seq: int = 0,
        redis_mem: Optional[RedisMemory] = None,
    ) -> list[dict[str, Any]]:
        """Load ordered replay events (`seq_id > after_seq`), preferring Postgres if complete and merging hot Redis."""
        result = await db.execute(
            select(AgentEvent)
            .where(AgentEvent.run_id == run_id, AgentEvent.seq_id > after_seq)
            .order_by(AgentEvent.seq_id.asc())
        )
        db_rows = result.scalars().all()
        by_seq: dict[int, dict[str, Any]] = {}
        for row in db_rows:
            payload = dict(row.payload_json or {})
            payload.setdefault("run_id", run_id)
            payload.setdefault("seq_id", row.seq_id)
            by_seq[int(row.seq_id)] = payload

        # Merge any very recent buffered Redis events not yet flushed to Postgres
        rmem = redis_mem or get_redis_memory()
        redis_events = await rmem.get_run_events(run_id, after_seq=after_seq)
        for ev in redis_events:
            sid = int(ev.get("seq_id") or 0)
            if sid > after_seq and sid not in by_seq:
                by_seq[sid] = ev

        return [by_seq[k] for k in sorted(by_seq)]

    async def stream_replay_and_tail(
        self,
        db: AsyncSession,
        *,
        run_id: str,
        after_seq: int = 0,
    ) -> AsyncGenerator[dict[str, Any], None]:
        """Yield historical events > `after_seq`, then tail live events until terminal."""
        q = self.subscribe(run_id)
        last_sent = after_seq
        try:
            history = await self.list_events(db, run_id=run_id, after_seq=after_seq)
            for ev in history:
                sid = int(ev.get("seq_id") or 0)
                if sid > last_sent:
                    last_sent = sid
                    yield ev
                    if ev.get("type") in ("done", "error", "cancelled"):
                        return

            run = await self.get_run(db, run_id)
            if run and run.status in TERMINAL_RUN_STATUSES and q.empty():
                # Emit synthetic terminal marker if DB reached terminal without cached final event
                if run.status == "cancelled":
                    yield {"type": "cancelled", "run_id": run_id, "seq_id": last_sent + 1, "conversation_id": run.conversation_id}
                elif run.status == "error":
                    yield {"type": "error", "run_id": run_id, "seq_id": last_sent + 1, "message": run.error_message or "Agent run failed"}
                return

            while True:
                try:
                    ev = await asyncio.wait_for(q.get(), timeout=15.0)
                except asyncio.TimeoutError:
                    run = await self.get_run(db, run_id)
                    if run and run.status in TERMINAL_RUN_STATUSES:
                        break
                    yield {"type": "heartbeat", "run_id": run_id, "seq_id": last_sent}
                    continue

                if ev is None:
                    break
                sid = int(ev.get("seq_id") or 0)
                if sid > last_sent:
                    last_sent = sid
                    yield ev
                    if ev.get("type") in ("done", "error", "cancelled"):
                        break
        finally:
            self.unsubscribe(run_id, q)


run_manager = AgentRunManager()
