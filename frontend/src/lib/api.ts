import { clearStoredAuth, getStoredAuthToken, setStoredAuthTokens } from "./auth";

const API_BASE_URL = process.env.NEXT_PUBLIC_API_URL || "http://localhost:8000/api/v1";

export function getErrorMessage(error: unknown, fallback = "Something went wrong") {
    if (error instanceof Error && error.message) {
        return error.message;
    }
    return fallback;
}

export interface ChatMessage {
    role: "user" | "assistant";
    content: string;
    timestamp?: string;
}

export interface ChatRequest {
    message: string;
    conversation_id?: number;
    session_id?: string;
    history?: ChatMessage[];
    repository_id?: number;  // For RAG context injection
    context?: string;        // Pre-fetched context
    provider?: ChatProvider;
}

export interface ChatResponse {
    message: string;
    session_id: string;
    conversation_id?: number;
    context_used?: boolean;
}

export interface ChatStreamMeta {
    conversationId: number | null;
    sessionId: string | null;
}

export interface CodeGenerateRequest {
    task: string;
    language: string;
    context?: string;
}

export interface CodeExplainRequest {
    code: string;
    language: string;
}

export interface CodeDebugRequest {
    code: string;
    error: string;
    language: string;
}

export interface CodeResponse {
    result: string;
    language: string;
}

// Execution Engine types
export interface ExecuteRequest {
    code: string;
    language: string;
    stdin?: string;
    timeout?: number;
}

export interface ExecuteResponse {
    id: number;
    language: string;
    status: string; // pending | running | success | error | timeout
    stdout?: string;
    stderr?: string;
    exit_code?: number;
    execution_time_ms?: number;
    memory_used_kb?: number;
    created_at: string;
}

export interface ExecutionHistoryResponse {
    executions: ExecuteResponse[];
    total: number;
}

export interface DiagnosticResponse {
    execution_id: number;
    diagnostic: string;
}

class ApiClient {
    private baseUrl: string;
    private refreshPromise: Promise<string | null> | null = null;

    constructor(baseUrl: string = API_BASE_URL) {
        this.baseUrl = baseUrl;
    }

    private getAuthHeaders(): Record<string, string> {
        const token = getStoredAuthToken();
        return token ? { Authorization: `Bearer ${token}` } : {};
    }

    private async refreshAccessToken(): Promise<string | null> {
        if (this.refreshPromise) {
            return this.refreshPromise;
        }
        if (typeof window === "undefined") {
            return null;
        }
        const refreshToken = window.localStorage.getItem("refresh_token");
        if (!refreshToken) {
            clearStoredAuth();
            return null;
        }

        this.refreshPromise = (async () => {
            try {
                const resp = await fetch(`${this.baseUrl}/auth/refresh`, {
                    method: "POST",
                    headers: { "Content-Type": "application/json" },
                    body: JSON.stringify({ refresh_token: refreshToken }),
                });
                if (!resp.ok) {
                    clearStoredAuth();
                    return null;
                }
                const data = (await resp.json()) as {
                    access_token?: string;
                    refresh_token?: string;
                };
                if (!data.access_token) {
                    clearStoredAuth();
                    return null;
                }
                setStoredAuthTokens({
                    accessToken: data.access_token,
                    refreshToken: data.refresh_token || refreshToken,
                });
                return data.access_token;
            } catch {
                return null;
            } finally {
                this.refreshPromise = null;
            }
        })();

        return this.refreshPromise;
    }

    async fetchWithAuth(endpoint: string, options: RequestInit = {}): Promise<Response> {
        const buildHeaders = (): Record<string, string> => ({
            ...this.getAuthHeaders(),
            ...((options.headers as Record<string, string> | undefined) || {}),
        });

        let response = await fetch(`${this.baseUrl}${endpoint}`, {
            ...options,
            headers: buildHeaders(),
        });

        if (
            response.status === 401 &&
            !endpoint.startsWith("/auth/login") &&
            !endpoint.startsWith("/auth/register") &&
            !endpoint.startsWith("/auth/refresh")
        ) {
            const refreshed = await this.refreshAccessToken();
            if (refreshed) {
                response = await fetch(`${this.baseUrl}${endpoint}`, {
                    ...options,
                    headers: {
                        ...((options.headers as Record<string, string> | undefined) || {}),
                        Authorization: `Bearer ${refreshed}`,
                    },
                });
            }
            if (response.status === 401) {
                clearStoredAuth();
            }
        } else if (response.status === 403) {
            const cloned = response.clone();
            const err = await cloned.json().catch(() => ({}));
            if (err?.detail === "User is inactive") {
                clearStoredAuth();
            }
        }

        return response;
    }

    private async request<T>(
        endpoint: string,
        options: RequestInit = {}
    ): Promise<T> {
        const response = await this.fetchWithAuth(endpoint, {
            ...options,
            headers: {
                "Content-Type": "application/json",
                ...((options.headers as Record<string, string> | undefined) || {}),
            },
        });

        if (!response.ok) {
            const error = await response.json().catch(() => ({}));
            throw new Error(formatApiErrorDetail(error.detail, `API error: ${response.status}`));
        }

        return response.json();
    }

    async getMe(): Promise<AdminUser> {
        return this.request<AdminUser>("/auth/me");
    }

    async logout(): Promise<void> {
        const token = getStoredAuthToken();
        if (token) {
            await fetch(`${this.baseUrl}/auth/logout`, {
                method: "POST",
                headers: { Authorization: `Bearer ${token}` },
            }).catch(() => undefined);
        }
        clearStoredAuth();
    }

    // Chat endpoints
    async sendMessage(request: ChatRequest): Promise<ChatResponse> {
        return this.request<ChatResponse>("/chat/message", {
            method: "POST",
            body: JSON.stringify(request),
        });
    }

    async streamMessage(
        request: ChatRequest,
        onChunk: (chunk: string) => void,
        onComplete: () => void,
        onError: (error: Error) => void,
        onStart?: (meta: ChatStreamMeta) => void
    ): Promise<ChatStreamMeta> {
        let meta: ChatStreamMeta = { conversationId: null, sessionId: null };
        try {
            const response = await this.fetchWithAuth("/chat/stream", {
                method: "POST",
                headers: {
                    "Content-Type": "application/json",
                },
                body: JSON.stringify(request),
            });

            if (!response.ok) {
                const err = await response.json().catch(() => ({}));
                throw new Error(formatApiErrorDetail(err.detail, `API error: ${response.status}`));
            }

            meta = {
                conversationId: Number(response.headers.get("x-conversation-id")) || null,
                sessionId: response.headers.get("x-session-id"),
            };
            onStart?.(meta);

            const reader = response.body?.getReader();
            if (!reader) {
                throw new Error("No response body");
            }

            const decoder = new TextDecoder();
            let buffer = "";

            while (true) {
                const { done, value } = await reader.read();
                if (done) break;

                buffer += decoder.decode(value, { stream: true });
                let lineEnd = buffer.indexOf("\n");
                while (lineEnd >= 0) {
                    const line = buffer.slice(0, lineEnd).replace(/\r$/, "");
                    buffer = buffer.slice(lineEnd + 1);

                    if (line.startsWith("data: ")) {
                        const data = line.slice(6);
                        if (data === "[DONE]") {
                            onComplete();
                            return meta;
                        }
                        if (data.startsWith("[ERROR] ")) {
                            throw new Error(data.slice(8));
                        }
                        onChunk(data);
                    }
                    lineEnd = buffer.indexOf("\n");
                }
            }

            if (buffer.startsWith("data: ")) {
                const data = buffer.slice(6);
                if (data.startsWith("[ERROR] ")) {
                    throw new Error(data.slice(8));
                }
                if (data !== "[DONE]") onChunk(data);
            }
            onComplete();
            return meta;
        } catch (error) {
            onError(error instanceof Error ? error : new Error(String(error)));
            return meta;
        }
    }

    // Code intelligence endpoints
    async generateCode(request: CodeGenerateRequest): Promise<CodeResponse> {
        return this.request<CodeResponse>("/chat/generate", {
            method: "POST",
            body: JSON.stringify(request),
        });
    }

    async explainCode(request: CodeExplainRequest): Promise<CodeResponse> {
        return this.request<CodeResponse>("/chat/explain", {
            method: "POST",
            body: JSON.stringify(request),
        });
    }

    async debugCode(request: CodeDebugRequest): Promise<CodeResponse> {
        return this.request<CodeResponse>("/chat/debug", {
            method: "POST",
            body: JSON.stringify(request),
        });
    }

    // Execution Engine endpoints
    async executeCode(request: ExecuteRequest): Promise<ExecuteResponse> {
        return this.request<ExecuteResponse>("/execute/run", {
            method: "POST",
            body: JSON.stringify(request),
        });
    }

    async getExecutionHistory(limit: number = 20, offset: number = 0): Promise<ExecutionHistoryResponse> {
        return this.request<ExecutionHistoryResponse>(`/execute/history?limit=${limit}&offset=${offset}`);
    }

    async getExecution(id: number): Promise<ExecuteResponse> {
        return this.request<ExecuteResponse>(`/execute/${id}`);
    }

    async diagnoseExecution(id: number): Promise<DiagnosticResponse> {
        return this.request<DiagnosticResponse>(`/execute/${id}/diagnose`, {
            method: "POST",
        });
    }

    // Workspace endpoints
    async createWorkspace(request: WorkspaceCreateRequest): Promise<WorkspaceResponse> {
        return this.request<WorkspaceResponse>("/workspace/create", {
            method: "POST",
            body: JSON.stringify(request),
        });
    }

    async listWorkspaces(limit: number = 20, offset: number = 0): Promise<WorkspaceListResponse> {
        return this.request<WorkspaceListResponse>(`/workspace?limit=${limit}&offset=${offset}`);
    }

    async getWorkspace(id: number): Promise<WorkspaceResponse> {
        return this.request<WorkspaceResponse>(`/workspace/${id}`);
    }

    async startWorkspace(id: number): Promise<WorkspaceResponse> {
        return this.request<WorkspaceResponse>(`/workspace/${id}/start`, { method: "POST" });
    }

    async stopWorkspace(id: number): Promise<WorkspaceResponse> {
        return this.request<WorkspaceResponse>(`/workspace/${id}/stop`, { method: "POST" });
    }

    async destroyWorkspace(id: number): Promise<void> {
        await this.request(`/workspace/${id}`, { method: "DELETE" });
    }

    async listWorkspaceFiles(id: number, path: string = "."): Promise<FileTreeResponse> {
        return this.request<FileTreeResponse>(`/workspace/${id}/files?path=${encodeURIComponent(path)}`);
    }

    async createTerminalTicket(id: number): Promise<{ ticket: string; expires_in: number }> {
        return this.request<{ ticket: string; expires_in: number }>(`/terminal/${id}/ticket`, {
            method: "POST",
        });
    }

    async readWorkspaceFile(id: number, path: string): Promise<FileContentResponse> {
        return this.request<FileContentResponse>(`/workspace/${id}/files/read?path=${encodeURIComponent(path)}`);
    }

    async writeWorkspaceFile(id: number, path: string, content: string): Promise<void> {
        await this.request(`/workspace/${id}/files/write`, {
            method: "POST",
            body: JSON.stringify({ path, content }),
        });
    }

    async createWorkspaceFile(id: number, path: string, isDirectory: boolean = false, content: string = ""): Promise<void> {
        await this.request(`/workspace/${id}/files/create`, {
            method: "POST",
            body: JSON.stringify({ path, is_directory: isDirectory, content }),
        });
    }

    async deleteWorkspaceFile(id: number, path: string): Promise<void> {
        await this.request(`/workspace/${id}/files?path=${encodeURIComponent(path)}`, { method: "DELETE" });
    }

    async getWorkspacePreviewToken(id: number, port: number): Promise<PreviewTokenResponse> {
        return this.request<PreviewTokenResponse>(`/workspace/${id}/preview-token`, {
            method: "POST",
            body: JSON.stringify({ port }),
        });
    }

    async listRepositories(): Promise<RepositoryListResponse> {
        return this.request<RepositoryListResponse>("/repo");
    }

    // Workspace checkpoints (Phase 4 Shadow Git Undo/Redo)
    async getWorkspaceCheckpoints(workspaceId: number): Promise<WorkspaceCheckpointStatusResponse> {
        return this.request<WorkspaceCheckpointStatusResponse>(`/workspace/${workspaceId}/checkpoints`);
    }

    async undoWorkspaceChanges(workspaceId: number): Promise<WorkspaceUndoResponse> {
        return this.request<WorkspaceUndoResponse>(`/workspace/${workspaceId}/undo`, { method: "POST" });
    }

    async redoWorkspaceChanges(workspaceId: number): Promise<WorkspaceUndoResponse> {
        return this.request<WorkspaceUndoResponse>(`/workspace/${workspaceId}/redo`, { method: "POST" });
    }

    // Agent endpoints (Phase 4D + Phase 6 Durable Run Controls)
    async agentAct(request: AgentRequest): Promise<AgentResponse> {
        return this.request<AgentResponse>("/agent/act", {
            method: "POST",
            body: JSON.stringify(request),
        });
    }

    async approveAgentAction(request: AgentApprovalRequest): Promise<AgentApprovalResponse> {
        return this.request<AgentApprovalResponse>("/agent/approve", {
            method: "POST",
            body: JSON.stringify(request),
        });
    }

    async stopAgentRun(runId: string): Promise<AgentStopResponse> {
        return this.request<AgentStopResponse>("/agent/stop", {
            method: "POST",
            body: JSON.stringify({ run_id: runId }),
        });
    }

    async startDetachedAgentRun(request: AgentRequest): Promise<AgentRunStartResponse> {
        return this.request<AgentRunStartResponse>("/agent/runs/start", {
            method: "POST",
            body: JSON.stringify(request),
        });
    }

    async getActiveWorkspaceRun(workspaceId: number): Promise<AgentRunStatusResponse | null> {
        return this.request<AgentRunStatusResponse | null>(`/agent/runs/workspace/${workspaceId}/active`);
    }

    async getAgentRunEvents(runId: string, afterSeq: number = 0): Promise<AgentRunEventsResponse> {
        return this.request<AgentRunEventsResponse>(`/agent/runs/${runId}/events?after_seq=${afterSeq}`);
    }

    async agentApply(workspaceId: number, actions: AgentAction[]): Promise<AgentApplyResponse> {
        return this.request<AgentApplyResponse>("/agent/apply", {
            method: "POST",
            body: JSON.stringify({ workspace_id: workspaceId, actions }),
        });
    }

    private _consumeAgentSse(
        path: string,
        init: RequestInit,
        controller: AbortController,
        onEvent: (event: AgentStreamEvent) => void,
        onError: (error: Error) => void,
        onComplete: () => void,
    ): void {
        (async () => {
            try {
                const response = await this.fetchWithAuth(path, {
                    ...init,
                    signal: controller.signal,
                });

                if (!response.ok) {
                    const err = await response.json().catch(() => ({}));
                    throw new Error(formatApiErrorDetail(err.detail, `API error: ${response.status}`));
                }

                const reader = response.body?.getReader();
                if (!reader) throw new Error("No response body");

                const decoder = new TextDecoder();
                let buffer = "";

                while (true) {
                    const { done, value } = await reader.read();
                    if (done) break;

                    buffer += decoder.decode(value, { stream: true });
                    const lines = buffer.split("\n");
                    buffer = lines.pop() || "";

                    for (const line of lines) {
                        if (line.startsWith("data: ")) {
                            try {
                                const event = JSON.parse(line.slice(6)) as AgentStreamEvent;
                                onEvent(event);
                            } catch {
                                // Skip malformed JSON lines
                            }
                        }
                    }
                }

                if (buffer.startsWith("data: ")) {
                    try {
                        const event = JSON.parse(buffer.slice(6)) as AgentStreamEvent;
                        onEvent(event);
                    } catch { /* skip */ }
                }

                onComplete();
            } catch (error) {
                if ((error as Error).name !== "AbortError") {
                    onError(error instanceof Error ? error : new Error(String(error)));
                }
            }
        })();
    }

    // Agent SSE streaming (Phase 4D+)
    agentStream(
        request: AgentRequest,
        onEvent: (event: AgentStreamEvent) => void,
        onError: (error: Error) => void,
        onComplete: () => void,
    ): AbortController {
        const controller = new AbortController();
        this._consumeAgentSse(
            "/agent/stream",
            {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify(request),
            },
            controller,
            onEvent,
            onError,
            onComplete,
        );
        return controller;
    }

    streamAgentRunReplay(
        runId: string,
        afterSeq: number,
        onEvent: (event: AgentStreamEvent) => void,
        onError: (error: Error) => void,
        onComplete: () => void,
    ): AbortController {
        const controller = new AbortController();
        this._consumeAgentSse(
            `/agent/runs/${runId}/stream?after_seq=${afterSeq}`,
            { method: "GET" },
            controller,
            onEvent,
            onError,
            onComplete,
        );
        return controller;
    }

    // ── Admin endpoints (Phase 5) ──────────────────────────────────────────

    async getAdminUsers(params: { search?: string; page?: number; limit?: number } = {}): Promise<AdminUserListResponse> {
        const q = new URLSearchParams();
        if (params.search) q.set("search", params.search);
        if (params.page) q.set("page", String(params.page));
        if (params.limit) q.set("limit", String(params.limit));
        return this.request<AdminUserListResponse>(`/admin/users?${q}`);
    }

    async banUser(userId: number, ban: boolean): Promise<AdminUser> {
        return this.request<AdminUser>(`/admin/users/${userId}/ban`, {
            method: "PATCH",
            body: JSON.stringify({ ban }),
        });
    }

    async changeUserRole(userId: number, role: string): Promise<AdminUser> {
        return this.request<AdminUser>(`/admin/users/${userId}/role`, {
            method: "PATCH",
            body: JSON.stringify({ role }),
        });
    }

    async deleteAdminUser(userId: number): Promise<{ message: string }> {
        return this.request<{ message: string }>(`/admin/users/${userId}`, { method: "DELETE" });
    }

    async getAdminStats(): Promise<AdminStatsResponse> {
        return this.request<AdminStatsResponse>("/admin/stats");
    }

    async getAdminLogs(params: { user_id?: number; action?: string; page?: number; limit?: number } = {}): Promise<AdminLogListResponse> {
        const q = new URLSearchParams();
        if (params.user_id) q.set("user_id", String(params.user_id));
        if (params.action) q.set("action", params.action);
        if (params.page) q.set("page", String(params.page));
        if (params.limit) q.set("limit", String(params.limit));
        return this.request<AdminLogListResponse>(`/admin/logs?${q}`);
    }

    // ── Conversation Memory endpoints (Phase 6) ──────────────────────────

    async listConversations(workspaceId?: number): Promise<ConversationListResponse> {
        const q = new URLSearchParams();
        if (workspaceId != null) q.set("workspace_id", String(workspaceId));
        return this.request<ConversationListResponse>(`/conversations?${q}`);
    }

    async getConversationMessages(conversationId: number, limit: number = 50): Promise<MessageListResponse> {
        return this.request<MessageListResponse>(`/conversations/${conversationId}/messages?limit=${limit}`);
    }

    async deleteConversation(conversationId: number): Promise<{ status: string }> {
        return this.request<{ status: string }>(`/conversations/${conversationId}`, { method: "DELETE" });
    }

    async renameConversation(conversationId: number, title: string): Promise<{ status: string; title: string }> {
        return this.request<{ status: string; title: string }>(`/conversations/${conversationId}`, {
            method: "PATCH",
            body: JSON.stringify({ title }),
        });
    }

    // ── File extraction (Phase 6 — attachment context) ───────────────────

    async extractFileText(file: File): Promise<{ filename: string; file_type: string; text: string; char_count: number; truncated: boolean }> {
        const formData = new FormData();
        formData.append("file", file);
        const response = await this.fetchWithAuth("/files/extract-text", {
            method: "POST",
            body: formData,
        });
        if (!response.ok) {
            const err = await response.json().catch(() => ({}));
            throw new Error(formatApiErrorDetail(err.detail, `Extraction failed: ${response.status}`));
        }
        return response.json();
    }
}

export function formatApiErrorDetail(detail: unknown, fallback: string): string {
    if (typeof detail === "string" && detail.trim()) {
        return detail;
    }
    if (Array.isArray(detail)) {
        const parts = detail
            .map((item) => {
                if (typeof item === "string") return item;
                if (item && typeof item === "object") {
                    const obj = item as { msg?: unknown; loc?: unknown };
                    const msg = typeof obj.msg === "string" ? obj.msg : JSON.stringify(item);
                    const loc = Array.isArray(obj.loc) ? obj.loc.join(".") : "";
                    return loc ? `${loc}: ${msg}` : msg;
                }
                return String(item);
            })
            .filter(Boolean);
        if (parts.length > 0) return parts.join("; ");
    }
    if (detail && typeof detail === "object") {
        return JSON.stringify(detail);
    }
    return fallback;
}

export const apiClient = new ApiClient();

// Workspace types
export interface WorkspaceCreateRequest {
    repo_id?: number;
    repo_url?: string;
    name?: string;
}

export interface WorkspaceResponse {
    id: number;
    name: string;
    status: string;
    repo_id?: number;
    repo_url?: string;
    base_image: string;
    work_dir: string;
    created_at: string;
    last_accessed_at?: string;
    error_message?: string;
    ports?: Record<string, number>;
}

export interface WorkspaceListResponse {
    workspaces: WorkspaceResponse[];
    total: number;
}

export interface PreviewTokenResponse {
    token: string;
    expires_in: number;
}

export interface RepositorySummary {
    id: number;
    name: string;
}

export interface RepositoryListResponse {
    repositories: RepositorySummary[];
    total: number;
}

export interface FileNode {
    name: string;
    path: string;
    type: "file" | "dir";
    size?: number;
}

export interface FileTreeResponse {
    path: string;
    entries: FileNode[];
}

export interface FileContentResponse {
    path: string;
    content: string;
    language?: string;
}

// Agent types (Phase 4D)
export interface AgentAction {
    type: "file_edit" | "file_create" | "file_delete" | "run_command";
    path?: string;
    content?: string;
    command?: string;
    description: string;
}

export type AgentProvider =
    | "auto"
    | "gemini"
    | "gemini-hydrogen"
    | "gemini-3.6-flash"
    | "gemini-flash-lite"
    | "qwen"
    | "gemma4"
    | "gemma4-26b"
    | "openrouter-free"
    | "or-nemotron-ultra"
    | "or-nemotron-lightning"
    | "or-muse-ember"
    | "groq-gpt-oss-120b"
    | "groq-qwen3.8-27b";









export type ChatProvider = Exclude<AgentProvider, "auto">;

export interface AgentRequest {
    workspace_id: number;
    prompt: string;
    conversation_id?: number;
    file_paths?: string[];
    provider?: AgentProvider;
    approval_mode?: "interactive" | "auto_all";
}

export interface AgentApprovalRequest {
    run_id: string;
    approval_id: string;
    decision: "allow_once" | "allow_session" | "deny";
}

export interface AgentApprovalResponse {
    resolved: boolean;
    decision: "allow_once" | "allow_session" | "deny";
}

export interface WorkspaceUndoResponse {
    restored: boolean;
    can_undo: boolean;
    can_redo: boolean;
    changed_files: string[];
    message: string;
}

export interface WorkspaceCheckpointStatusResponse {
    available: boolean;
    can_undo: boolean;
    can_redo: boolean;
    undo_count: number;
    redo_count: number;
    changed_files: string[];
    diff: string;
}

export interface AgentResponse {
    explanation: string;
    actions: AgentAction[];
    model_used: string;
    context_tokens_approx: number;
}

export interface AgentApplyResult {
    action: AgentAction;
    success: boolean;
    output?: string;
    error?: string;
}

export interface AgentApplyResponse {
    results: AgentApplyResult[];
    all_succeeded: boolean;
}

// Agent SSE stream event types (Phase 4D+ / Phase 6 Durable Runs)
export type AgentStreamEvent = (
    | { type: "status"; status: string; model?: string }
    | { type: "token"; content: string }
    | { type: "tool_start"; name: string; args: Record<string, unknown> }
    | { type: "tool_result"; name: string; output: string; args?: Record<string, unknown> }
    | {
        type: "context_reset";
        reset_count: number;
        iteration: number;
        steps_completed: number;
        modified_files?: string[];
    }
    | {
        type: "approval_required";
        run_id: string;
        approval_id: string;
        tool_name: string;
        args: Record<string, unknown>;
        category?: string;
        reason: string;
        risk: string;
    }
    | {
        type: "done" | "cancelled";
        model_used: string;
        context_tokens_approx: number;
        actions: AgentAction[];
        conversation_id?: number;
        can_undo?: boolean;
        can_redo?: boolean;
    }
    | { type: "heartbeat" }
    | { type: "error"; message: string }
) & { run_id?: string; seq_id?: number };

export interface AgentStopResponse {
    stopped: boolean;
    run_id: string;
    status: string;
}

export interface AgentRunStartResponse {
    run_id: string;
    conversation_id: number;
    status: string;
}

export interface AgentRunStatusResponse {
    run_id: string;
    conversation_id: number;
    workspace_id: number | null;
    status: string;
    model_used: string | null;
    last_seq: number;
    can_undo: boolean;
    can_redo: boolean;
    error_message: string | null;
}

export interface AgentRunEventsResponse {
    run_id: string;
    status: string;
    last_seq: number;
    events: AgentStreamEvent[];
}

// ── Admin Panel types (Phase 5) ────────────────────────────────────────────

export interface AdminUser {
    id: number;
    email: string;
    full_name: string | null;
    role: string;
    is_active: boolean;
    created_at: string;
}

export interface AdminUserListResponse {
    users: AdminUser[];
    total: number;
    page: number;
    limit: number;
}

export interface AdminStatsResponse {
    total_users: number;
    active_users: number;
    total_repos: number;
    total_workspaces: number;
    active_containers: number;
}

export interface AdminLogItem {
    id: number;
    user_id: number | null;
    user_email: string | null;
    action: string;
    metadata: Record<string, unknown>;
    created_at: string;
}

export interface AdminLogListResponse {
    logs: AdminLogItem[];
    total: number;
    page: number;
    limit: number;
}

// ── Conversation Memory types (Phase 6) ────────────────────────────────────

export interface ConversationListItem {
    id: number;
    title: string | null;
    workspace_id: number | null;
    created_at: string;
    updated_at: string;
}

export interface ConversationMessage {
    id: number;
    role: string;
    content: string;
    metadata_json: Record<string, unknown> | null;
    created_at: string;
}

export interface ConversationListResponse {
    conversations: ConversationListItem[];
}

export interface MessageListResponse {
    messages: ConversationMessage[];
    conversation_id: number;
}

