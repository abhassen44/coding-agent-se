import { beforeEach, describe, expect, it, vi } from "vitest";
import { apiClient, formatApiErrorDetail } from "./api";

describe("formatApiErrorDetail", () => {
    it("formats FastAPI 422 validation arrays without [object Object]", () => {
        const msg = formatApiErrorDetail(
            [{ loc: ["body", "provider"], msg: "Input should be 'gemini'" }],
            "API error: 422"
        );
        expect(msg).toBe("body.provider: Input should be 'gemini'");
        expect(msg).not.toContain("[object Object]");
    });
});

describe("apiClient.streamMessage", () => {
    beforeEach(() => {
        localStorage.setItem("auth_token", "test-token");
    });

    it("sends auth, buffers split SSE lines, and returns conversation metadata", async () => {
        const encoder = new TextEncoder();
        const fetchMock = vi.fn().mockResolvedValue(
            new Response(
                new ReadableStream({
                    start(controller) {
                        controller.enqueue(encoder.encode("data: hel"));
                        controller.enqueue(encoder.encode("lo\n\ndata: [DONE]\n\n"));
                        controller.close();
                    },
                }),
                {
                    status: 200,
                    headers: {
                        "x-conversation-id": "42",
                        "x-session-id": "s1",
                    },
                }
            )
        );
        vi.stubGlobal("fetch", fetchMock);

        const chunks: string[] = [];
        const onStart = vi.fn();
        const meta = await apiClient.streamMessage(
            { message: "hi" },
            (chunk) => chunks.push(chunk),
            () => undefined,
            (error) => {
                throw error;
            },
            onStart
        );

        expect(fetchMock.mock.calls[0][1].headers.Authorization).toBe("Bearer test-token");
        expect(chunks.join("")).toBe("hello");
        expect(onStart).toHaveBeenCalledWith({ conversationId: 42, sessionId: "s1" });
        expect(meta).toEqual({ conversationId: 42, sessionId: "s1" });
    });

    it("surfaces SSE [ERROR] frames to onError so callers can recover", async () => {
        const encoder = new TextEncoder();
        const fetchMock = vi.fn().mockResolvedValue(
            new Response(
                new ReadableStream({
                    start(controller) {
                        controller.enqueue(encoder.encode("data: [ERROR] boom\n\n"));
                        controller.close();
                    },
                }),
                {
                    status: 200,
                    headers: { "x-conversation-id": "77", "x-session-id": "s2" },
                }
            )
        );
        vi.stubGlobal("fetch", fetchMock);

        const errors: Error[] = [];
        await apiClient.streamMessage(
            { message: "hi" },
            () => undefined,
            () => undefined,
            (err) => errors.push(err)
        );

        expect(errors).toHaveLength(1);
        expect(errors[0].message).toBe("boom");
    });
});

describe("apiClient auth state transitions", () => {
    beforeEach(() => {
        localStorage.clear();
    });

    it("deduplicates concurrent 401 refreshes into a single /auth/refresh request", async () => {
        localStorage.setItem("auth_token", "expired-access");
        localStorage.setItem("refresh_token", "valid-refresh");

        let meCalls = 0;
        let refreshCalls = 0;
        const fetchMock = vi.fn().mockImplementation(async (url: string, init?: RequestInit) => {
            if (url.endsWith("/auth/refresh")) {
                refreshCalls += 1;
                return new Response(
                    JSON.stringify({ access_token: "fresh-access", refresh_token: "fresh-refresh" }),
                    { status: 200, headers: { "Content-Type": "application/json" } }
                );
            }
            if (url.endsWith("/auth/me")) {
                meCalls += 1;
                const authHeader = (init?.headers as Record<string, string>)?.Authorization;
                if (authHeader === "Bearer fresh-access") {
                    return new Response(
                        JSON.stringify({ id: 1, email: "a@b.com", role: "user", is_active: true }),
                        { status: 200, headers: { "Content-Type": "application/json" } }
                    );
                }
                return new Response(JSON.stringify({ detail: "Expired" }), { status: 401 });
            }
            return new Response("{}", { status: 404 });
        });
        vi.stubGlobal("fetch", fetchMock);

        const [a, b] = await Promise.all([apiClient.getMe(), apiClient.getMe()]);
        expect(a.email).toBe("a@b.com");
        expect(b.email).toBe("a@b.com");
        expect(refreshCalls).toBe(1);
        expect(meCalls).toBe(4);
        expect(localStorage.getItem("auth_token")).toBe("fresh-access");
        expect(localStorage.getItem("refresh_token")).toBe("fresh-refresh");
    });

    it("clears auth tokens and cached user storage when refresh fails", async () => {
        localStorage.setItem("auth_token", "expired");
        localStorage.setItem("refresh_token", "revoked");
        localStorage.setItem("recent_chats", JSON.stringify([{ id: "1", title: "secret", timestamp: 1 }]));
        localStorage.setItem("recent_searches", JSON.stringify(["secret query"]));

        vi.stubGlobal(
            "fetch",
            vi.fn().mockResolvedValue(new Response(JSON.stringify({ detail: "Unauthorized" }), { status: 401 }))
        );

        await expect(apiClient.getMe()).rejects.toThrow();
        expect(localStorage.getItem("auth_token")).toBeNull();
        expect(localStorage.getItem("refresh_token")).toBeNull();
        expect(localStorage.getItem("recent_chats")).toBeNull();
        expect(localStorage.getItem("recent_searches")).toBeNull();
    });

    it("calls /auth/logout and clears client state", async () => {
        localStorage.setItem("auth_token", "tok");
        localStorage.setItem("refresh_token", "ref");
        localStorage.setItem("recent_chats", "[]");

        const fetchMock = vi.fn().mockResolvedValue(new Response("{}", { status: 200 }));
        vi.stubGlobal("fetch", fetchMock);

        await apiClient.logout();
        expect(fetchMock).toHaveBeenCalledWith(
            expect.stringMatching(/\/auth\/logout$/),
            expect.objectContaining({ method: "POST" })
        );
        expect(localStorage.getItem("auth_token")).toBeNull();
        expect(localStorage.getItem("refresh_token")).toBeNull();
        expect(localStorage.getItem("recent_chats")).toBeNull();
    });
});
