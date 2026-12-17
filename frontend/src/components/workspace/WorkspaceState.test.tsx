import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { FileExplorer } from "./FileExplorer";
import { WorkspaceChat } from "./WorkspaceChat";
import { apiClient, AgentStreamEvent, FileNode } from "@/lib/api";

describe("Workspace UI state transitions", () => {
    beforeEach(() => {
        Element.prototype.scrollIntoView = vi.fn();
    });

    it("keeps FileExplorer folders expanded across refreshTrigger updates", async () => {
        const rootEntries: FileNode[] = [
            { name: "src", path: "src", type: "dir" },
        ];
        const fetchChildren = vi
            .fn<(path: string) => Promise<FileNode[]>>()
            .mockResolvedValueOnce([{ name: "app.py", path: "src/app.py", type: "file", size: 12 }])
            .mockResolvedValueOnce([
                { name: "app.py", path: "src/app.py", type: "file", size: 12 },
                { name: "new.py", path: "src/new.py", type: "file", size: 8 },
            ]);

        const { rerender } = render(
            <FileExplorer
                entries={rootEntries}
                onFileSelect={vi.fn()}
                currentPath="."
                onFetchChildren={fetchChildren}
                refreshTrigger={0}
            />
        );

        fireEvent.click(screen.getByText("src"));
        await waitFor(() => {
            expect(screen.getByText("app.py")).toBeInTheDocument();
        });

        rerender(
            <FileExplorer
                entries={rootEntries}
                onFileSelect={vi.fn()}
                currentPath="."
                onFetchChildren={fetchChildren}
                refreshTrigger={1}
            />
        );

        await waitFor(() => {
            expect(screen.getByText("new.py")).toBeInTheDocument();
        });
    });

    it("groups DB tool_summary rows into agent bubbles and resolves first matching running tool", async () => {
        vi.spyOn(apiClient, "listConversations").mockResolvedValue({
            conversations: [
                {
                    id: 5,
                    title: "WS chat",
                    workspace_id: 1,
                    created_at: new Date().toISOString(),
                    updated_at: new Date().toISOString(),
                },
            ],
        });
        vi.spyOn(apiClient, "getConversationMessages").mockResolvedValue({
            conversation_id: 5,
            messages: [
                { id: 1, role: "user", content: "Inspect main.py", metadata_json: null, created_at: new Date().toISOString() },
                { id: 2, role: "tool_summary", content: "read main.py", metadata_json: { tool_name: "read_file", full_output: "print(1)" }, created_at: new Date().toISOString() },
                { id: 3, role: "assistant", content: "Looks good", metadata_json: null, created_at: new Date().toISOString() },
            ],
        });

        let emitEvent: ((ev: AgentStreamEvent) => void) | null = null;
        let finishStream: (() => void) | null = null;
        vi.spyOn(apiClient, "agentStream").mockImplementation((_req, onEvent, _onErr, onComplete) => {
            emitEvent = onEvent;
            finishStream = onComplete;
            return new AbortController();
        });

        render(<WorkspaceChat workspaceId={1} isVisible />);

        await waitFor(() => {
            expect(screen.getByText("Looks good")).toBeInTheDocument();
            expect(screen.getByText("read_file")).toBeInTheDocument();
        });

        fireEvent.change(screen.getByPlaceholderText("Ask anything ..."), {
            target: { value: "run two reads" },
        });
        fireEvent.click(screen.getByRole("button", { name: "Send message" }));

        act(() => {
            emitEvent!({ type: "tool_start", name: "list_files", args: { path: "a" } });
            emitEvent!({ type: "tool_start", name: "list_files", args: { path: "b" } });
            emitEvent!({ type: "tool_result", name: "list_files", output: "first output" });
        });

        await waitFor(() => {
            // Only the first running tool should be completed; the second stays running
            const badges = screen.getAllByText("list_files");
            expect(badges).toHaveLength(2);
            const firstBtn = badges[0].closest("button");
            const secondBtn = badges[1].closest("button");
            expect(firstBtn?.querySelector(".animate-spin")).toBeNull();
            expect(secondBtn?.querySelector(".animate-spin")).not.toBeNull();
        });

        act(() => {
            emitEvent!({ type: "done", model_used: "gemini", context_tokens_approx: 10, actions: [], conversation_id: 5 });
            finishStream!();
        });
    });

    it("renders inline approval card, submits decision, and triggers Undo workspace refresh", async () => {
        vi.spyOn(apiClient, "listConversations").mockResolvedValue({ conversations: [] });
        vi.spyOn(apiClient, "getWorkspaceCheckpoints").mockResolvedValue({
            available: true,
            can_undo: false,
            can_redo: false,
            undo_count: 0,
            redo_count: 0,
            changed_files: [],
            diff: "",
        });
        const approveSpy = vi.spyOn(apiClient, "approveAgentAction").mockResolvedValue({
            resolved: true,
            decision: "allow_session",
        });
        const undoSpy = vi.spyOn(apiClient, "undoWorkspaceChanges").mockResolvedValue({
            restored: true,
            can_undo: false,
            can_redo: true,
            changed_files: ["src/app.py"],
            message: "Reverted 1 file(s) to previous snapshot.",
        });
        const onFileChanged = vi.fn();

        let emitEvent: ((ev: AgentStreamEvent) => void) | null = null;
        let finishStream: (() => void) | null = null;
        vi.spyOn(apiClient, "agentStream").mockImplementation((_req, onEvent, _onErr, onComplete) => {
            emitEvent = onEvent;
            finishStream = onComplete;
            return new AbortController();
        });

        render(<WorkspaceChat workspaceId={1} isVisible onFileChanged={onFileChanged} />);

        fireEvent.change(screen.getByPlaceholderText("Ask anything ..."), {
            target: { value: "install lodash" },
        });
        fireEvent.click(screen.getByRole("button", { name: "Send message" }));

        act(() => {
            emitEvent!({
                type: "approval_required",
                run_id: "run_1",
                approval_id: "appr_1",
                tool_name: "run_command",
                args: { command: "npm install lodash" },
                category: "shell",
                reason: "Execute shell command `npm install lodash`",
                risk: "high",
            });
        });

        await waitFor(() => {
            expect(screen.getByText(/Approval Required/i)).toBeInTheDocument();
        });

        fireEvent.click(screen.getByRole("button", { name: "Allow Session" }));
        await waitFor(() => {
            expect(approveSpy).toHaveBeenCalledWith({
                run_id: "run_1",
                approval_id: "appr_1",
                decision: "allow_session",
            });
        });

        act(() => {
            emitEvent!({
                type: "done",
                model_used: "gemini",
                context_tokens_approx: 20,
                actions: [{ type: "file_edit", path: "src/app.py", description: "updated" }],
                conversation_id: 9,
                can_undo: true,
                can_redo: false,
            });
            finishStream!();
        });

        const undoBtn = await waitFor(() => {
            const btn = screen.getByRole("button", { name: "Undo workspace changes" });
            expect(btn).not.toBeDisabled();
            return btn;
        });

        fireEvent.click(undoBtn);
        await waitFor(() => {
            expect(undoSpy).toHaveBeenCalledWith(1);
            expect(onFileChanged).toHaveBeenCalledWith(["src/app.py"], { refreshOpenEditors: true });
        });
    });

    it("stops an active run server-side using run_id and renders context_reset badge", async () => {
        vi.spyOn(apiClient, "listConversations").mockResolvedValue({ conversations: [] });
        vi.spyOn(apiClient, "getWorkspaceCheckpoints").mockResolvedValue({
            available: false,
            can_undo: false,
            can_redo: false,
            undo_count: 0,
            redo_count: 0,
            changed_files: [],
            diff: "",
        });
        vi.spyOn(apiClient, "getActiveWorkspaceRun").mockResolvedValue(null);
        const stopSpy = vi.spyOn(apiClient, "stopAgentRun").mockResolvedValue({
            stopped: true,
            run_id: "run_stop_99",
            status: "cancelled",
        });

        let emitEvent: ((ev: AgentStreamEvent) => void) | null = null;
        vi.spyOn(apiClient, "agentStream").mockImplementation((_req, onEvent) => {
            emitEvent = onEvent;
            return new AbortController();
        });

        render(<WorkspaceChat workspaceId={1} isVisible />);

        fireEvent.change(screen.getByPlaceholderText("Ask anything ..."), {
            target: { value: "run long migration" },
        });
        fireEvent.click(screen.getByRole("button", { name: "Send message" }));

        act(() => {
            emitEvent!({
                type: "status",
                status: "thinking",
                model: "gemini",
                run_id: "run_stop_99",
                seq_id: 1,
            });
            emitEvent!({
                type: "context_reset",
                reset_count: 1,
                iteration: 18,
                steps_completed: 5,
                run_id: "run_stop_99",
                seq_id: 2,
            });
        });

        await waitFor(() => {
            expect(screen.getByText(/Context reset #1/i)).toBeInTheDocument();
        });

        fireEvent.click(screen.getByRole("button", { name: "Stop generation" }));
        await waitFor(() => {
            expect(stopSpy).toHaveBeenCalledWith("run_stop_99");
        });
    });

    it("reconnects to an active workspace run on mount and replays events via SSE", async () => {
        vi.spyOn(apiClient, "listConversations").mockResolvedValue({ conversations: [] });
        vi.spyOn(apiClient, "getWorkspaceCheckpoints").mockResolvedValue({
            available: false,
            can_undo: false,
            can_redo: false,
            undo_count: 0,
            redo_count: 0,
            changed_files: [],
            diff: "",
        });
        vi.spyOn(apiClient, "getActiveWorkspaceRun").mockResolvedValue({
            run_id: "active_r1",
            conversation_id: 5,
            workspace_id: 1,
            status: "running",
            model_used: "gemini",
            last_seq: 1,
            can_undo: false,
            can_redo: false,
            error_message: null,
        });

        let emitReplay: ((ev: AgentStreamEvent) => void) | null = null;
        const replaySpy = vi
            .spyOn(apiClient, "streamAgentRunReplay")
            .mockImplementation((_runId, _afterSeq, onEvent) => {
                emitReplay = onEvent;
                return new AbortController();
            });

        render(<WorkspaceChat workspaceId={1} isVisible />);

        await waitFor(() => {
            expect(replaySpy).toHaveBeenCalledWith(
                "active_r1",
                0,
                expect.any(Function),
                expect.any(Function),
                expect.any(Function),
            );
        });

        act(() => {
            emitReplay!({
                type: "token",
                content: "Recovered response",
                run_id: "active_r1",
                seq_id: 2,
            });
            emitReplay!({
                type: "done",
                model_used: "gemini",
                context_tokens_approx: 100,
                actions: [],
                conversation_id: 5,
                run_id: "active_r1",
                seq_id: 3,
            });
        });

        await waitFor(() => {
            expect(screen.getByText("Recovered response")).toBeInTheDocument();
        });
    });
});
