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
});
