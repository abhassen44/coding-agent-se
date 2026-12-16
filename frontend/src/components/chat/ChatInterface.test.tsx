import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import ChatInterface from "./ChatInterface";
import { apiClient } from "@/lib/api";

const replace = vi.fn();

vi.mock("next/navigation", () => ({
    useSearchParams: () => ({ get: () => null }),
    useRouter: () => ({ replace, push: vi.fn() }),
}));

vi.mock("./MessageBubble", () => ({
    default: ({ message }: { message: { content: string } }) => (
        <div>{message.content}</div>
    ),
}));

describe("ChatInterface streaming", () => {
    beforeEach(() => {
        localStorage.setItem("auth_token", "test-token");
        vi.stubGlobal(
            "fetch",
            vi.fn().mockResolvedValue(
                new Response(JSON.stringify({ repositories: [] }), {
                    status: 200,
                    headers: { "Content-Type": "application/json" },
                })
            )
        );
    });

    it("streams an assistant response", async () => {
        const streamSpy = vi
            .spyOn(apiClient, "streamMessage")
            .mockImplementation(async (_request, onChunk, onComplete, _onError, onStart) => {
                onStart?.({ conversationId: 9, sessionId: "s1" });
                onChunk("hello");
                onComplete();
                return { conversationId: 9, sessionId: "s1" };
            });

        render(<ChatInterface />);
        fireEvent.change(screen.getByPlaceholderText("Ask me anything about code..."), {
            target: { value: "hi" },
        });
        fireEvent.click(screen.getByRole("button", { name: /send message/i }));

        await waitFor(() => {
            expect(streamSpy).toHaveBeenCalled();
            expect(screen.getByText("hello")).toBeInTheDocument();
        });
    });

    it("falls back to blocking chat only when no chunks arrived", async () => {
        vi.spyOn(apiClient, "streamMessage").mockImplementation(
            async (_request, _onChunk, _onComplete, onError) => {
                onError(new Error("stream failed"));
                return { conversationId: null, sessionId: null };
            }
        );
        const sendSpy = vi.spyOn(apiClient, "sendMessage").mockResolvedValue({
            message: "fallback",
            session_id: "s2",
            conversation_id: 10,
        });

        render(<ChatInterface />);
        fireEvent.change(screen.getByPlaceholderText("Ask me anything about code..."), {
            target: { value: "hi" },
        });
        fireEvent.click(screen.getByRole("button", { name: /send message/i }));

        await waitFor(() => {
            expect(sendSpy).toHaveBeenCalledTimes(1);
            expect(screen.getByText("fallback")).toBeInTheDocument();
        });
    });

    it("lets users select free Gemini models and sends the chosen provider", async () => {
        const streamSpy = vi
            .spyOn(apiClient, "streamMessage")
            .mockImplementation(async (_request, onChunk, onComplete, _onError, onStart) => {
                onStart?.({ conversationId: 12, sessionId: "s3" });
                onChunk("ok");
                onComplete();
                return { conversationId: 12, sessionId: "s3" };
            });

        render(<ChatInterface />);
        const select = screen.getByRole("combobox", { name: /ai model/i });
        fireEvent.change(select, { target: { value: "gemini-hydrogen" } });
        fireEvent.change(screen.getByPlaceholderText("Ask me anything about code..."), {
            target: { value: "test hydrogen" },
        });
        fireEvent.click(screen.getByRole("button", { name: /send message/i }));

        await waitFor(() => {
            expect(streamSpy).toHaveBeenCalledWith(
                expect.objectContaining({ provider: "gemini-hydrogen" }),
                expect.any(Function),
                expect.any(Function),
                expect.any(Function),
                expect.any(Function)
            );
        });
    });

    it("includes OpenRouter and Groq free models and removes paid options", () => {
        render(<ChatInterface />);
        const select = screen.getByRole("combobox", { name: /ai model/i });
        const values = Array.from(select.querySelectorAll("option")).map((o) => o.value);

        expect(values).toEqual(
            expect.arrayContaining([
                "openrouter-free",
                "or-nemotron-ultra",
                "or-nemotron-lightning",
                "or-muse-ember",
                "groq-gpt-oss-120b",
                "groq-qwen3.8-27b",
            ])
        );
        expect(values).not.toContain("gpt-oss-cloud");
        expect(values).not.toContain("minimax-cloud");
        expect(values).not.toContain("deepseek-cloud");
        expect(values).not.toContain("nemotron-cloud");
    });

    it("attaches extracted file context on stream and preserves conversationId on fallback", async () => {
        vi.spyOn(apiClient, "extractFileText").mockResolvedValue({
            filename: "notes.txt",
            file_type: "text",
            text: "important spec",
            char_count: 14,
            truncated: false,
        });
        const streamSpy = vi
            .spyOn(apiClient, "streamMessage")
            .mockImplementation(async (_req, _onChunk, _onComplete, onError, onStart) => {
                onStart?.({ conversationId: 88, sessionId: "sess-88" });
                onError(new Error("dropped before first chunk"));
                return { conversationId: 88, sessionId: "sess-88" };
            });
        const sendSpy = vi.spyOn(apiClient, "sendMessage").mockResolvedValue({
            message: "recovered reply",
            session_id: "sess-88",
            conversation_id: 88,
        });

        const { container } = render(<ChatInterface />);
        const fileInput = container.querySelector('input[type="file"]') as HTMLInputElement;
        const file = new File(["important spec"], "notes.txt", { type: "text/plain" });
        fireEvent.change(fileInput, { target: { files: [file] } });

        await waitFor(() => {
            expect(screen.getByText("notes.txt")).toBeInTheDocument();
        });

        fireEvent.change(screen.getByPlaceholderText("Ask me anything about code..."), {
            target: { value: "summarize" },
        });
        fireEvent.click(screen.getByRole("button", { name: /send message/i }));

        await waitFor(() => {
            expect(streamSpy).toHaveBeenCalledWith(
                expect.objectContaining({ context: expect.stringContaining("important spec") }),
                expect.any(Function),
                expect.any(Function),
                expect.any(Function),
                expect.any(Function)
            );
            expect(sendSpy).toHaveBeenCalledWith(
                expect.objectContaining({
                    conversation_id: 88,
                    session_id: "sess-88",
                    context: expect.stringContaining("important spec"),
                })
            );
            expect(screen.getByText("recovered reply")).toBeInTheDocument();
        });
    });
});
