"""Pydantic schemas for the AI Agent system."""
from pydantic import BaseModel, Field
from typing import Any, Dict, List, Literal, Optional


class AgentRequest(BaseModel):
    """Request body for POST /agent/act."""
    workspace_id: int
    prompt: str = Field(..., min_length=1, max_length=32000)
    conversation_id: Optional[int] = Field(
        default=None,
        description="Resume an existing conversation. If None, auto-creates one for the workspace.",
    )
    file_paths: Optional[List[str]] = Field(
        default=None,
        description="Specific file paths to include as context. If None, agent auto-discovers key files.",
    )
    provider: Optional[Literal[
        "auto",
        "gemini", "gemini-hydrogen", "gemini-3.6-flash", "gemini-flash-lite",
        "gemma4", "gemma4-26b",
        "openrouter-free", "or-nemotron-ultra", "or-nemotron-lightning", "or-muse-ember",
        "groq-gpt-oss-120b", "groq-qwen3.8-27b",
        "qwen",
    ]] = Field(
        default="auto",
        description="Model selection: auto, Gemini/Gemma4 free models, OpenRouter/Groq free models, or local qwen.",
    )
    approval_mode: Literal["interactive", "auto_all"] = Field(
        default="interactive",
        description="Permission policy mode: prompt interactively on risky shell/delete actions, or auto_all.",
    )


class AgentApprovalRequest(BaseModel):
    """User decision submitted for a pending interactive tool approval."""
    run_id: str = Field(..., min_length=1, max_length=64)
    approval_id: str = Field(..., min_length=1, max_length=64)
    decision: Literal["allow_once", "allow_session", "deny"]


class AgentApprovalResponse(BaseModel):
    """Response after resolving a pending tool approval."""
    resolved: bool
    decision: Literal["allow_once", "allow_session", "deny"]


class AgentStopRequest(BaseModel):
    """Request body to stop/cancel an active agent run."""
    run_id: str = Field(..., min_length=1, max_length=64)


class AgentStopResponse(BaseModel):
    """Response after cancelling an active agent run."""
    stopped: bool
    run_id: str
    status: str


class AgentRunStartResponse(BaseModel):
    """Response when starting a detached durable agent run."""
    run_id: str
    conversation_id: int
    status: str


class AgentRunStatusResponse(BaseModel):
    """Durable agent run metadata returned by active-run lookup."""
    run_id: str
    conversation_id: int
    workspace_id: Optional[int] = None
    status: str
    model_used: Optional[str] = None
    last_seq: int = 0
    can_undo: bool = False
    can_redo: bool = False
    error_message: Optional[str] = None


class AgentRunEventsResponse(BaseModel):
    """Ordered replay events for a durable agent run."""
    run_id: str
    status: str
    last_seq: int
    events: List[Dict[str, Any]]


class AgentAction(BaseModel):
    """A single proposed action the agent wants to take."""
    type: Literal["file_edit", "file_create", "file_delete", "run_command"]
    path: Optional[str] = Field(default=None, description="File path (for file actions)")
    content: Optional[str] = Field(default=None, description="New file content (for file_edit/create)")
    command: Optional[str] = Field(default=None, description="Shell command (for run_command)")
    description: str = Field(..., description="Human-readable description of this action")


class AgentResponse(BaseModel):
    """Response from POST /agent/act — proposed actions for user review."""
    explanation: str = Field(..., description="AI explanation of the proposed changes")
    actions: List[AgentAction]
    model_used: str = Field(..., description="Which model was used: gemini or qwen")
    context_tokens_approx: int = Field(default=0, description="Approximate token count of context sent")


class AgentApplyRequest(BaseModel):
    """Request body for POST /agent/apply — user-approved actions."""
    workspace_id: int
    actions: List[AgentAction]


class AgentApplyResult(BaseModel):
    """Result of a single applied action."""
    action: AgentAction
    success: bool
    output: Optional[str] = None
    error: Optional[str] = None


class AgentApplyResponse(BaseModel):
    """Response from POST /agent/apply."""
    results: List[AgentApplyResult]
    all_succeeded: bool
