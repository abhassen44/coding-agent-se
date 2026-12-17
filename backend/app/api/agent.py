"""API routes for the AI Agent system."""
import asyncio
import json
import uuid
from typing import Optional

from fastapi import APIRouter, Depends, HTTPException, Query
from fastapi.responses import StreamingResponse
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.database import get_db
from app.api.deps import get_current_user
from app.models.user import User
from app.schemas.agent import (
    AgentRequest,
    AgentResponse,
    AgentApplyRequest,
    AgentApplyResponse,
    AgentApprovalRequest,
    AgentApprovalResponse,
    AgentStopRequest,
    AgentStopResponse,
    AgentRunStartResponse,
    AgentRunStatusResponse,
    AgentRunEventsResponse,
)
from app.services.agent_service import AgentService
from app.services.conversation_service import ConversationService
from app.services.event_stream_service import run_manager
from app.services.log_service import LogService, AGENT_RUN
from app.services.policy_hooks import approval_broker
from app.services.workspace_service import WorkspaceService

router = APIRouter(prefix="/agent", tags=["AI Agent"])


@router.post("/act", response_model=AgentResponse)
async def agent_act(
    request: AgentRequest,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """
    Plan AI actions for a workspace (blocking — waits for full response).
    Kept for backward compatibility.
    """
    agent = AgentService(db)
    try:
        response = await agent.plan_actions(
            workspace_id=request.workspace_id,
            user_id=current_user.id,
            prompt=request.prompt,
            file_paths=request.file_paths,
            provider=request.provider or "auto",
            approval_mode=request.approval_mode,
        )
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc))
    return response


@router.post("/stream")
async def agent_stream(
    request: AgentRequest,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """
    Stream AI agent responses in real-time via SSE.
    
    Yields events:
      - {"type": "status", "status": "thinking", "model": "gemini"}
      - {"type": "token", "content": "..."}
      - {"type": "tool_start", "name": "list_files", "args": {...}}
      - {"type": "tool_result", "name": "list_files", "output": "..."}
      - {"type": "done", "model_used": "gemini", "actions": [...]}
      - {"type": "error", "message": "..."}
    """
    agent = AgentService(db)

    # Log agent run (fire-and-forget style — don't block the stream)
    await LogService(db).log(
        action=AGENT_RUN,
        user_id=current_user.id,
        metadata={"workspace_id": request.workspace_id, "prompt_len": len(request.prompt or "")},
    )

    async def event_generator():
        async for event in agent.stream_agent(
            workspace_id=request.workspace_id,
            user_id=current_user.id,
            prompt=request.prompt,
            file_paths=request.file_paths,
            provider=request.provider or "auto",
            conversation_id=request.conversation_id,
            approval_mode=request.approval_mode,
        ):
            yield f"data: {json.dumps(event)}\n\n"

    return StreamingResponse(
        event_generator(),
        media_type="text/event-stream",
        headers={
            "Cache-Control": "no-cache",
            "Connection": "keep-alive",
            "X-Accel-Buffering": "no",
        },
    )


@router.post("/apply", response_model=AgentApplyResponse)
async def agent_apply(
    request: AgentApplyRequest,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """
    Apply user-approved AI actions to a workspace.
    Only actions the user explicitly accepted should be sent here.
    """
    agent = AgentService(db)
    results = await agent.apply_actions(
        workspace_id=request.workspace_id,
        user_id=current_user.id,
        actions=request.actions,
    )
    return AgentApplyResponse(
        results=results,
        all_succeeded=all(r.success for r in results),
    )


@router.post("/approve", response_model=AgentApprovalResponse)
async def agent_approve(
    request: AgentApprovalRequest,
    current_user: User = Depends(get_current_user),
):
    """Resolve an interactive `approval_required` SSE pause for the current user."""
    try:
        resolved = approval_broker.resolve(
            run_id=request.run_id,
            approval_id=request.approval_id,
            user_id=current_user.id,
            decision=request.decision,
        )
    except PermissionError as exc:
        raise HTTPException(status_code=403, detail=str(exc))

    if not resolved:
        raise HTTPException(status_code=404, detail="Approval request not found or expired")
    return AgentApprovalResponse(resolved=True, decision=request.decision)


async def _require_owned_run(db: AsyncSession, run_id: str, user_id: int):
    run = await run_manager.get_run(db, run_id)
    if not run:
        raise HTTPException(status_code=404, detail="Agent run not found")
    if run.user_id != user_id:
        raise HTTPException(status_code=403, detail="Access denied for this agent run")
    return run


@router.post("/stop", response_model=AgentStopResponse)
async def agent_stop(
    request: AgentStopRequest,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """Cooperatively stop an active agent run and terminate running container subprocesses."""
    try:
        found, status_str = await run_manager.cancel_run(
            db, run_id=request.run_id, user_id=current_user.id
        )
    except PermissionError as exc:
        raise HTTPException(status_code=403, detail=str(exc))

    if not found or not status_str:
        raise HTTPException(status_code=404, detail="Agent run not found")
    return AgentStopResponse(stopped=True, run_id=request.run_id, status=status_str)


@router.post("/runs/start", response_model=AgentRunStartResponse)
async def agent_start_detached_run(
    request: AgentRequest,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """Start a durable detached agent run that continues across browser disconnects."""
    ws = await WorkspaceService(db).get_workspace(request.workspace_id, current_user.id)
    if not ws or ws.status != "running" or not ws.container_id:
        raise HTTPException(status_code=400, detail="Workspace is not running or not accessible")

    conv_service = ConversationService(db)
    if request.conversation_id:
        conv = await conv_service.get_for_user(request.conversation_id, current_user.id)
        if not conv or conv.workspace_id != request.workspace_id:
            raise HTTPException(status_code=404, detail="Conversation not found for this workspace")
    else:
        conv = await conv_service.get_or_create_for_workspace(current_user.id, request.workspace_id)

    conv_id = int(conv.id)
    ws_id = int(ws.id)

    await LogService(db).log(
        action=AGENT_RUN,
        user_id=current_user.id,
        metadata={"workspace_id": request.workspace_id, "prompt_len": len(request.prompt or ""), "detached": True},
    )

    run_id = uuid.uuid4().hex[:12]
    await run_manager.create_run(
        db,
        run_id=run_id,
        conversation_id=conv_id,
        user_id=current_user.id,
        workspace_id=ws_id,
        prompt=request.prompt,
        model_used=request.provider or "auto",
    )

    async def _detached_runner() -> None:
        from app.core.database import async_session_maker

        async with async_session_maker() as bg_db:
            bg_agent = AgentService(bg_db)
            async for _ in bg_agent.stream_agent(
                workspace_id=request.workspace_id,
                user_id=current_user.id,
                prompt=request.prompt,
                file_paths=request.file_paths,
                provider=request.provider or "auto",
                conversation_id=conv_id,
                approval_mode=request.approval_mode,
                run_id=run_id,
            ):
                pass

    task = asyncio.create_task(_detached_runner())
    run_manager.register_background_task(run_id, task)
    return AgentRunStartResponse(run_id=run_id, conversation_id=conv_id, status="running")


@router.get("/runs/workspace/{workspace_id}/active", response_model=Optional[AgentRunStatusResponse])
async def get_active_workspace_run(
    workspace_id: int,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """Return the latest active (`running` / `awaiting_approval`) run for this workspace & user."""
    run = await run_manager.get_active_run_for_workspace(
        db, workspace_id=workspace_id, user_id=current_user.id
    )
    if not run:
        return None
    return AgentRunStatusResponse(
        run_id=run.run_id,
        conversation_id=run.conversation_id,
        workspace_id=run.workspace_id,
        status=run.status,
        model_used=run.model_used,
        last_seq=run.last_seq,
        can_undo=run.can_undo,
        can_redo=run.can_redo,
        error_message=run.error_message,
    )


@router.get("/runs/{run_id}/events", response_model=AgentRunEventsResponse)
async def get_run_events(
    run_id: str,
    after_seq: int = Query(default=0, ge=0),
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """Return ordered durable events for a run (`seq_id > after_seq`)."""
    run = await _require_owned_run(db, run_id, current_user.id)
    run_status = str(run.status)
    run_last_seq = int(run.last_seq)
    events = await run_manager.list_events(db, run_id=run_id, after_seq=after_seq)
    return AgentRunEventsResponse(
        run_id=run_id,
        status=run_status,
        last_seq=run_last_seq,
        events=events,
    )


@router.get("/runs/{run_id}/stream")
async def stream_run_replay(
    run_id: str,
    after_seq: int = Query(default=0, ge=0),
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """Replay persisted run events (`seq_id > after_seq`) and tail live events via SSE."""
    await _require_owned_run(db, run_id, current_user.id)

    async def replay_generator():
        async for ev in run_manager.stream_replay_and_tail(
            db, run_id=run_id, after_seq=after_seq
        ):
            yield f"data: {json.dumps(ev)}\n\n"

    return StreamingResponse(
        replay_generator(),
        media_type="text/event-stream",
        headers={
            "Cache-Control": "no-cache",
            "Connection": "keep-alive",
            "X-Accel-Buffering": "no",
        },
    )
