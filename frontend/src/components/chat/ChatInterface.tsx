"use client";

import { useState, useRef, useEffect, useCallback } from "react";
import { useSearchParams, useRouter } from "next/navigation";
import { motion } from "motion/react";
import MessageBubble from "./MessageBubble";
import { apiClient, ChatMessage as ApiChatMessage, ChatProvider, ChatStreamMeta, ConversationMessage } from "@/lib/api";
import { BorderBeam, ScrollToBottomButton } from "@/components/motion";
import { VectorCloud3D } from "@/components/three/VectorCloud3D";

interface Message {
    id: string;
    role: "user" | "assistant";
    content: string;
    timestamp: Date;
}

interface Repository {
    id: number;
    name: string;
    description?: string;
    file_count: number;
}

interface AttachedFile {
    name: string;
    fileType: string;
    text: string;
    charCount: number;
    truncated: boolean;
    status: "extracting" | "ready" | "error";
    error?: string;
}

const INITIAL_MESSAGES: Message[] = [
    {
        id: "welcome",
        role: "assistant",
        content: "👋 Hello! I'm your **Intelligent Coding Agent**. I can help you with:\n\n- 💡 Answering coding questions\n- 🔧 Generating code in multiple languages\n- 🐛 Debugging errors\n- 📁 Analyzing your repositories\n\nHow can I help you today?",
        timestamp: new Date(),
    },
];

export default function ChatInterface() {
    const [messages, setMessages] = useState<Message[]>(INITIAL_MESSAGES);
    const [input, setInput] = useState("");
    const [isLoading, setIsLoading] = useState(false);
    const isLoadingRef = useRef(false);
    const [streamingContent, setStreamingContent] = useState("");
    const [sessionId, setSessionId] = useState<string | null>(null);
    const [conversationId, setConversationId] = useState<number | null>(null);
    const [attachedFiles, setAttachedFiles] = useState<AttachedFile[]>([]);
    const useStreaming = true;
    const [repositories, setRepositories] = useState<Repository[]>([]);
    const [selectedRepoId, setSelectedRepoId] = useState<number | null>(null);
    const [showRepoDropdown, setShowRepoDropdown] = useState(false);
    const [showScrollAnchor, setShowScrollAnchor] = useState(false);
    const [provider, setProvider] = useState<ChatProvider>("gemini");
    const messagesContainerRef = useRef<HTMLDivElement>(null);
    const messagesEndRef = useRef<HTMLDivElement>(null);
    const inputRef = useRef<HTMLTextAreaElement>(null);
    const fileInputRef = useRef<HTMLInputElement>(null);
    const searchParams = useSearchParams();
    const router = useRouter();

    const getToken = () => {
        if (typeof window !== "undefined") {
            return localStorage.getItem("auth_token");
        }
        return null;
    };

    /** Persist the session to localStorage for the Recent sidebar section */
    const saveRecentChat = (id: string, title: string) => {
        if (typeof window === "undefined") return;
        try {
            const raw = localStorage.getItem("recent_chats");
            const existing: { id: string; title: string; timestamp: number }[] = raw ? JSON.parse(raw) : [];
            const filtered = existing.filter((c) => c.id !== id);
            filtered.unshift({ id, title, timestamp: Date.now() });
            localStorage.setItem("recent_chats", JSON.stringify(filtered.slice(0, 20)));
            window.dispatchEvent(new StorageEvent("storage", { key: "recent_chats" }));
        } catch {
            // ignore
        }
    };

    // ── Session management: load history or reset for new chat ──
    useEffect(() => {
        const newParam = searchParams.get("new");
        const sessionParam = searchParams.get("session");

        // "New Chat" clicked — always flush all state
        if (newParam) {
            setMessages(INITIAL_MESSAGES);
            setSessionId(null);
            setConversationId(null);
            setAttachedFiles([]);
            setStreamingContent("");
            setInput("");
            return;
        }

        // Load existing conversation
        if (!sessionParam) return;
        const convId = parseInt(sessionParam, 10);
        if (isNaN(convId)) return;

        let cancelled = false;
        (async () => {
            try {
                const res = await apiClient.getConversationMessages(convId, 50);
                if (cancelled) return;
                const loaded: Message[] = res.messages
                    .filter((m: ConversationMessage) => m.role !== "tool_summary")
                    .map((m: ConversationMessage) => ({
                        id: String(m.id),
                        role: (m.role === "user" ? "user" : "assistant") as "user" | "assistant",
                        content: m.content,
                        timestamp: new Date(m.created_at),
                    }));
                setMessages(loaded.length > 0 ? loaded : INITIAL_MESSAGES);
                setConversationId(convId);
                setAttachedFiles([]);
                setStreamingContent("");
            } catch (err) {
                console.warn("Failed to load conversation history:", err);
            }
        })();
        return () => { cancelled = true; };
    }, [searchParams]);

    // Fetch user repositories
    useEffect(() => {
        const fetchRepos = async () => {
            const token = getToken();
            if (!token) return;
            try {
                const data = await apiClient.listRepositories();
                setRepositories(
                    (data.repositories || []).map((repo) => ({
                        id: repo.id,
                        name: repo.name,
                        file_count: 0,
                    }))
                );
            } catch (err) {
                console.error("Failed to fetch repositories:", err);
            }
        };
        void fetchRepos();
    }, []);

    const scrollToBottom = useCallback(() => {
        messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
        setShowScrollAnchor(false);
    }, []);

    const handleScroll = useCallback(() => {
        const el = messagesContainerRef.current;
        if (!el) return;
        const distanceFromBottom = el.scrollHeight - el.scrollTop - el.clientHeight;
        setShowScrollAnchor(distanceFromBottom > 120);
    }, []);

    useEffect(() => {
        scrollToBottom();
    }, [messages, streamingContent, scrollToBottom]);

    // Auto-submit query from global search bar (?q=...)
    useEffect(() => {
        const q = searchParams.get("q");
        if (!q) return;
        router.replace("/chat", { scroll: false });
        setInput(q);
        const timeoutId = setTimeout(() => {
            if (isLoadingRef.current) return;
            const userMessage: Message = {
                id: Date.now().toString(),
                role: "user",
                content: q,
                timestamp: new Date(),
            };
            setMessages(prev => [...prev, userMessage]);
            setInput("");
            setIsLoading(true);
            isLoadingRef.current = true;
            setStreamingContent("");
            const history: ApiChatMessage[] = [];
            apiClient.sendMessage({ message: q, session_id: undefined, history, repository_id: undefined, provider: "gemini" })
                .then(response => {
                    const aiMessage: Message = { id: (Date.now() + 1).toString(), role: "assistant", content: response.message, timestamp: new Date() };
                    setMessages(prev => [...prev, aiMessage]);
                    setSessionId(response.session_id);
                    if (response.conversation_id) {
                        setConversationId(response.conversation_id);
                    }
                    const chatKey = String(response.conversation_id || response.session_id || "");
                    if (chatKey) {
                        const title = q.slice(0, 40) + (q.length > 40 ? "..." : "");
                        saveRecentChat(chatKey, title);
                        window.dispatchEvent(new CustomEvent("conversation-updated"));
                    }
                })
                .catch(err => {
                    const errMsg: Message = { id: (Date.now() + 1).toString(), role: "assistant", content: `⚠️ Error: ${err?.message || "Unknown error"}`, timestamp: new Date() };
                    setMessages(prev => [...prev, errMsg]);
                })
                .finally(() => {
                    setIsLoading(false);
                    isLoadingRef.current = false;
                    setStreamingContent("");
                });
        }, 100);
        return () => clearTimeout(timeoutId);
    }, [router, searchParams]);

    // ── Bug 2 Fix: Extract file text instead of uploading to DB ──
    const handleFileAttach = async (e: React.ChangeEvent<HTMLInputElement>) => {
        const files = Array.from(e.target.files || []);
        if (files.length === 0) return;
        if (e.target) e.target.value = "";

        for (const file of files) {
            const placeholder: AttachedFile = {
                name: file.name,
                fileType: "unknown",
                text: "",
                charCount: 0,
                truncated: false,
                status: "extracting",
            };
            setAttachedFiles(prev => [...prev, placeholder]);

            try {
                const result = await apiClient.extractFileText(file);
                setAttachedFiles(prev => prev.map(f =>
                    f.name === file.name && f.status === "extracting"
                        ? { ...f, ...result, status: "ready" as const }
                        : f
                ));
            } catch (err) {
                const msg = err instanceof Error ? err.message : "Extraction failed";
                setAttachedFiles(prev => prev.map(f =>
                    f.name === file.name && f.status === "extracting"
                        ? { ...f, status: "error" as const, error: msg }
                        : f
                ));
            }
        }
    };

    const removeAttachedFile = (name: string) => {
        setAttachedFiles(prev => prev.filter(f => f.name !== name));
    };

    const handleSubmit = async (e: React.FormEvent) => {
        e.preventDefault();
        if (!input.trim() || isLoadingRef.current) return;

        const userMessage: Message = {
            id: Date.now().toString(),
            role: "user",
            content: input.trim(),
            timestamp: new Date(),
        };

        setMessages((prev) => [...prev, userMessage]);
        const currentInput = input.trim();
        setInput("");
        setIsLoading(true);
        isLoadingRef.current = true;
        setStreamingContent("");

        const history: ApiChatMessage[] = messages
            .filter((msg) => msg.id !== "welcome")
            .map((msg) => ({
                role: msg.role,
                content: msg.content,
            }));

        const buildFileContext = () => {
            const readyFiles = attachedFiles.filter(f => f.status === "ready");
            if (readyFiles.length === 0) return { readyFiles, fileContext: undefined as string | undefined };
            const fileContext = readyFiles.map(f => {
                const typeLabel =
                    f.fileType === "pdf" ? "📄 PDF" :
                        f.fileType === "word" ? "📝 Word Doc" :
                            f.fileType === "image" ? "🖼️ Image" : "📄 File";
                return `=== Attached ${typeLabel}: ${f.name} ===\n${f.text}\n=== End of ${f.name} ===`;
            }).join("\n\n");
            return { readyFiles, fileContext };
        };

        try {
            if (useStreaming) {
                let fullContent = "";
                let streamMeta: ChatStreamMeta | null = null;
                const activeConversationId = conversationId;
                const { readyFiles, fileContext } = buildFileContext();
                await apiClient.streamMessage(
                    {
                        message: currentInput,
                        conversation_id: conversationId || undefined,
                        session_id: sessionId || undefined,
                        history,
                        repository_id: selectedRepoId || undefined,
                        provider,
                        context: fileContext,
                    },
                    (chunk) => { fullContent += chunk; setStreamingContent(fullContent); },
                    () => {
                        if (fullContent) {
                            const aiMessage: Message = { id: (Date.now() + 1).toString(), role: "assistant", content: fullContent, timestamp: new Date() };
                            setMessages((prev) => [...prev, aiMessage]);
                        }
                        if (readyFiles.length > 0) {
                            setAttachedFiles((prev) => prev.filter((file) => file.status !== "ready"));
                        }
                        setStreamingContent("");
                        setIsLoading(false);
                        isLoadingRef.current = false;
                        const recentKey = streamMeta?.conversationId
                            ? String(streamMeta.conversationId)
                            : streamMeta?.sessionId;
                        if (!activeConversationId && recentKey) {
                            const title = currentInput.slice(0, 40) + (currentInput.length > 40 ? "..." : "");
                            saveRecentChat(recentKey, title);
                            window.dispatchEvent(new CustomEvent("conversation-updated"));
                        }
                    },
                    (error) => {
                        console.error("Streaming error:", error);
                        if (!fullContent) {
                            void handleNonStreamingResponse(currentInput, history, {
                                conversationId: streamMeta?.conversationId || activeConversationId || undefined,
                                sessionId: streamMeta?.sessionId || sessionId || undefined,
                            });
                        } else {
                            setStreamingContent("");
                            setIsLoading(false);
                            isLoadingRef.current = false;
                        }
                    },
                    (meta) => {
                        streamMeta = meta;
                        if (meta.conversationId) setConversationId(meta.conversationId);
                        if (meta.sessionId) setSessionId(meta.sessionId);
                    }
                );
            } else {
                await handleNonStreamingResponse(currentInput, history);
            }
        } catch (error) {
            const errorMessage: Message = {
                id: (Date.now() + 1).toString(),
                role: "assistant",
                content: `⚠️ Error: ${error instanceof Error ? error.message : "Unknown error"}`,
                timestamp: new Date(),
            };
            setMessages((prev) => [...prev, errorMessage]);
            setIsLoading(false);
            isLoadingRef.current = false;
        }
    };

    const handleNonStreamingResponse = async (
        message: string,
        history: ApiChatMessage[],
        metaOverride?: { conversationId?: number; sessionId?: string }
    ) => {
        try {
            // Build inline context from attached files
            const readyFiles = attachedFiles.filter(f => f.status === "ready");
            let fileContext: string | undefined;
            if (readyFiles.length > 0) {
                fileContext = readyFiles.map(f => {
                    const typeLabel =
                        f.fileType === "pdf" ? "📄 PDF" :
                            f.fileType === "word" ? "📝 Word Doc" :
                                f.fileType === "image" ? "🖼️ Image" : "📄 File";
                    return `=== Attached ${typeLabel}: ${f.name} ===\n${f.text}\n=== End of ${f.name} ===`;
                }).join("\n\n");
            }

            const effectiveConvId = metaOverride?.conversationId ?? conversationId ?? undefined;
            const effectiveSessionId = metaOverride?.sessionId ?? sessionId ?? undefined;

            const response = await apiClient.sendMessage({
                message,
                conversation_id: effectiveConvId,
                session_id: effectiveSessionId,
                history,
                repository_id: selectedRepoId || undefined,
                provider,
                context: fileContext,
            });
            setSessionId(response.session_id);
            if (response.conversation_id) {
                setConversationId(response.conversation_id);
            }
            // Clear ready files after successful send
            if (readyFiles.length > 0) {
                setAttachedFiles((prev) => prev.filter((file) => file.status !== "ready"));
            }
            // Save to recent chats on the very first exchange
            const recentKey = response.conversation_id ? String(response.conversation_id) : response.session_id;
            if (!effectiveConvId && recentKey) {
                const title = message.slice(0, 40) + (message.length > 40 ? "..." : "");
                saveRecentChat(recentKey, title);
                // Notify sidebar to refresh its list
                window.dispatchEvent(new CustomEvent("conversation-updated"));
            }
            const aiMessage: Message = { id: (Date.now() + 1).toString(), role: "assistant", content: response.message, timestamp: new Date() };
            setMessages((prev) => [...prev, aiMessage]);
        } catch (error) {
            throw error;
        } finally {
            setIsLoading(false);
            isLoadingRef.current = false;
        }
    };

    const selectedRepo = repositories.find(r => r.id === selectedRepoId);

    return (
        <div className="flex h-full flex-col bg-[#090802] text-[#F5F5F5]">
            {/* Unwrapped 48px Dark Obsidian Context Bar */}
            <div className="flex h-12 shrink-0 items-center justify-between gap-2 sm:gap-3 border-b border-white/[0.08] bg-[#0B0B0B] px-3 sm:px-4 whitespace-nowrap">
                <div className="flex min-w-0 flex-1 items-center gap-2 whitespace-nowrap">
                    {/* Repository Dropdown */}
                    <div className="relative shrink-0">
                        <button
                            type="button"
                            onClick={() => setShowRepoDropdown(!showRepoDropdown)}
                            className="flex h-8 w-[142px] sm:w-auto sm:min-w-[160px] sm:max-w-[220px] items-center gap-2 rounded-lg border border-white/[0.12] bg-[#141414] px-2.5 font-mono text-xs text-[#F5F5F5] transition-colors hover:border-[#C2EAE0]/60"
                        >
                            <span className="text-[#F5F5F5]/45">REPO:</span>
                            <span className="flex-1 truncate text-left">
                                {selectedRepo ? selectedRepo.name : "No repository"}
                            </span>
                            <svg
                                className={`h-3 w-3 shrink-0 text-[#F5F5F5]/60 transition-transform ${showRepoDropdown ? "rotate-180" : ""}`}
                                fill="none"
                                viewBox="0 0 24 24"
                                stroke="currentColor"
                            >
                                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 9l-7 7-7-7" />
                            </svg>
                        </button>

                        {showRepoDropdown && (
                            <div className="absolute top-full left-0 z-50 mt-1 w-64 overflow-hidden rounded-xl border border-white/[0.12] bg-[#141414] shadow-2xl">
                                <button
                                    type="button"
                                    onClick={() => {
                                        setSelectedRepoId(null);
                                        setShowRepoDropdown(false);
                                    }}
                                    className={`w-full border-b border-white/[0.08] px-3 py-2 text-left font-mono text-xs transition-colors hover:bg-[#1E1E1E] ${
                                        !selectedRepoId
                                            ? "border-l-2 border-l-[#C2EAE0] bg-[#1A1A1A] text-[#F5F5F5]"
                                            : "text-[#F5F5F5]/60"
                                    }`}
                                >
                                    No repository (general chat)
                                </button>
                                <div className="max-h-60 overflow-y-auto divide-y divide-white/[0.06]">
                                    {repositories.map((repo) => (
                                        <button
                                            key={repo.id}
                                            type="button"
                                            onClick={() => {
                                                setSelectedRepoId(repo.id);
                                                setShowRepoDropdown(false);
                                            }}
                                            className={`flex w-full items-center justify-between gap-2 px-3 py-2 text-left font-mono text-xs transition-colors hover:bg-[#1E1E1E] ${
                                                selectedRepoId === repo.id
                                                    ? "border-l-2 border-l-[#C2EAE0] bg-[#1A1A1A] text-[#F5F5F5]"
                                                    : "text-[#F5F5F5]/60"
                                            }`}
                                        >
                                            <span className="truncate">{repo.name}</span>
                                            <span className="shrink-0 text-[10px] text-[#2CE890]">
                                                ({repo.file_count})
                                            </span>
                                        </button>
                                    ))}
                                </div>
                            </div>
                        )}
                    </div>

                    {/* AI Provider Dropdown */}
                    <div className="relative min-w-0 flex-1 sm:flex-initial max-w-[210px] sm:max-w-[270px]">
                        <select
                            value={provider}
                            onChange={(e) => setProvider(e.target.value as ChatProvider)}
                            className="h-8 w-full truncate cursor-pointer appearance-none rounded-lg border border-white/[0.12] bg-[#141414] px-2.5 pr-7 font-mono text-xs font-medium text-[#F5F5F5] transition-colors hover:border-[#C2EAE0]/60 focus:border-[#C2EAE0] focus:outline-none"
                            aria-label="AI model"
                        >
                            <option value="gemini">✦ Gemini 3.8 Flash (Free)</option>
                            <option value="gemini-hydrogen">✦ Gemini 4 Hydrogen (Free)</option>
                            <option value="gemini-3.6-flash">✦ Gemini 3.6 Flash (Free)</option>
                            <option value="gemini-flash-lite">✦ Gemini 3.5 Flash-Lite (Free)</option>
                            <option value="gemma4">◆ Gemma 4 31B (Gemini Free)</option>
                            <option value="gemma4-26b">◆ Gemma 4 26B (Gemini Free)</option>
                            <option value="openrouter-free">☁ OpenRouter Auto (Free)</option>
                            <option value="or-nemotron-ultra">☁ Nemotron 3 Ultra (OpenRouter Free)</option>
                            <option value="or-nemotron-lightning">☁ Nemotron 3.5 Lightning (OpenRouter Free)</option>
                            <option value="or-muse-ember">☁ Muse Ember 1.1 (OpenRouter Free)</option>
                            <option value="groq-gpt-oss-120b">⚡ GPT-OSS 120B (Groq Free)</option>
                            <option value="groq-qwen3.8-27b">⚡ Qwen 3.8 27B (Groq Free)</option>
                            <option value="qwen">■ Qwen 3.5 (Local)</option>
                        </select>
                        <svg
                            className="pointer-events-none absolute top-1/2 right-2 h-3 w-3 -translate-y-1/2 text-[#F5F5F5]/60"
                            fill="none"
                            viewBox="0 0 24 24"
                            stroke="currentColor"
                        >
                            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 9l-7 7-7-7" />
                        </svg>
                    </div>
                </div>

                <div className="flex items-center gap-2 shrink-0 whitespace-nowrap">
                    {selectedRepoId ? (
                        <span className="rounded border border-[#2CE890]/40 bg-[#2CE890]/15 px-2 py-0.5 font-mono text-[10px] font-bold uppercase tracking-[0.12em] text-[#2CE890]">
                            RAG GROUNDED
                        </span>
                    ) : (
                        <span className="hidden rounded border border-white/[0.1] bg-[#090802] px-2 py-0.5 font-mono text-[10px] uppercase tracking-[0.12em] text-[#F5F5F5]/55 sm:inline-block">
                            GENERAL MODE
                        </span>
                    )}
                    <button
                        type="button"
                        onClick={() => router.push("/execute")}
                        className="hidden h-8 items-center rounded-lg border border-white/[0.12] bg-[#141414] px-2.5 font-mono text-[11px] text-[#C2EAE0] transition-colors hover:border-[#C2EAE0]/60 hover:text-[#F5F5F5] sm:inline-flex"
                    >
                        Sandbox -&gt;
                    </button>
                </div>
            </div>

            {/* Scrollable Dialogue Stream */}
            <div className="relative flex min-h-0 flex-1 flex-col overflow-hidden bg-[#090802]">
                {selectedRepoId ? (
                    <div className="hidden items-center justify-between border-b border-white/[0.08] bg-[#0B0B0B] px-4 py-2 sm:flex">
                        <div className="flex items-center gap-3">
                            <VectorCloud3D pulse={isLoading} className="h-9 w-9 rounded-lg border border-white/[0.1] bg-[#090802]" />
                            <div className="font-mono text-[11px] text-[#F5F5F5]/60">
                                Grounded Vector Index · <span className="text-[#C2EAE0]">{selectedRepo?.name}</span>
                            </div>
                        </div>
                        <span className="font-mono text-[10px] text-[#2CE890]">COSINE STREAM ACTIVE</span>
                    </div>
                ) : null}

                <div
                    ref={messagesContainerRef}
                    onScroll={handleScroll}
                    data-lenis-prevent
                    className="min-h-0 flex-1 space-y-5 overflow-y-auto p-5"
                >
                    {messages.map((message) => (
                        <motion.div
                            key={message.id}
                            initial={{ opacity: 0, y: 8 }}
                            animate={{ opacity: 1, y: 0 }}
                            transition={{ duration: 0.2 }}
                        >
                            <MessageBubble message={message} />
                        </motion.div>
                    ))}

                    {streamingContent && (
                        <MessageBubble
                            message={{
                                id: "streaming",
                                role: "assistant",
                                content: streamingContent,
                                timestamp: new Date(),
                            }}
                        />
                    )}

                    {isLoading && !streamingContent && (
                        <div className="max-w-sm rounded-xl border border-white/[0.12] bg-[#0B0B0B] p-4">
                            <div className="mb-2 flex items-center gap-2 font-mono text-[10px] uppercase tracking-[0.14em] text-[#C2EAE0]">
                                <span className="inline-block h-2 w-2 animate-pulse rounded-full bg-[#C2EAE0]" />
                                ICA // SYNTHESIZING
                            </div>
                            <div className="flex gap-1.5">
                                <span className="h-2 w-2 animate-bounce rounded-full bg-[#C2EAE0]" style={{ animationDelay: "0ms" }} />
                                <span className="h-2 w-2 animate-bounce rounded-full bg-[#F5F5F5]/75" style={{ animationDelay: "150ms" }} />
                                <span className="h-2 w-2 animate-bounce rounded-full bg-[#2CE890]" style={{ animationDelay: "300ms" }} />
                            </div>
                        </div>
                    )}

                    <div ref={messagesEndRef} />
                </div>

                <div className="pointer-events-none absolute right-6 bottom-3 z-20 flex justify-end">
                    <div className="pointer-events-auto">
                        <ScrollToBottomButton visible={showScrollAnchor} onClick={scrollToBottom} />
                    </div>
                </div>
            </div>

            {/* Bottom Floating Composer with Active BorderBeam */}
            <div className="shrink-0 border-t border-white/[0.08] bg-[#090802] px-4 py-3">
                <form
                    onSubmit={handleSubmit}
                    className="relative flex flex-col overflow-hidden rounded-xl border border-white/[0.12] bg-[#0E0E0F] shadow-[0_12px_40px_rgba(0,0,0,0.65)]"
                >
                    <BorderBeam active={isLoading} durationSec={3.5} colorFrom="#C2EAE0" colorTo="#F5F5F5" />
                    {/* Hidden file input */}
                    <input
                        ref={fileInputRef}
                        type="file"
                        multiple
                        onChange={handleFileAttach}
                        className="hidden"
                        accept=".pdf,.doc,.docx,.png,.jpg,.jpeg,.gif,.webp,.bmp,.txt,.md,.py,.js,.ts,.tsx,.jsx,.java,.cpp,.c,.go,.rs,.json,.yaml,.yml,.sql,.sh,.csv,.xml,.html,.css"
                    />

                    {/* Attached files row */}
                    {attachedFiles.length > 0 && (
                        <div className="flex flex-wrap gap-2 border-b border-white/[0.08] px-3 py-2.5">
                            {attachedFiles.map((file, idx) => (
                                <span
                                    key={idx}
                                    title={
                                        file.error ||
                                        (file.status === "ready"
                                            ? `${file.charCount.toLocaleString()} chars extracted${file.truncated ? " (truncated)" : ""}`
                                            : "")
                                    }
                                    className={`inline-flex items-center gap-1.5 rounded border px-2 py-0.5 font-mono text-[11px] ${
                                        file.status === "ready"
                                            ? "border-[#2CE890]/50 bg-[#2CE890]/10 text-[#2CE890]"
                                            : file.status === "error"
                                              ? "border-[#FF4D55]/60 bg-[#FF4D55]/15 text-[#FF8C91]"
                                              : "animate-pulse border-white/[0.12] bg-[#141414] text-[#C2EAE0]"
                                    }`}
                                >
                                    <span
                                        className={`inline-block h-1.5 w-1.5 rounded-full ${
                                            file.status === "ready"
                                                ? "bg-[#2CE890]"
                                                : file.status === "error"
                                                  ? "bg-[#FF4D55]"
                                                  : "bg-[#C2EAE0]"
                                        }`}
                                        aria-hidden="true"
                                    />
                                    <span className="max-w-[140px] truncate">{file.name}</span>
                                    {file.status !== "extracting" && (
                                        <button
                                            type="button"
                                            onClick={() => removeAttachedFile(file.name)}
                                            className="ml-1 text-[#F5F5F5]/60 hover:text-[#F5F5F5]"
                                        >
                                            ×
                                        </button>
                                    )}
                                </span>
                            ))}
                        </div>
                    )}

                    {/* Textarea */}
                    <div className="px-3.5 pt-3 pb-2">
                        <textarea
                            ref={inputRef}
                            value={input}
                            onChange={(e) => {
                                setInput(e.target.value);
                                const el = e.target;
                                el.style.height = "auto";
                                el.style.height = Math.min(el.scrollHeight, 200) + "px";
                            }}
                            onKeyDown={(e) => {
                                if (e.key === "Enter" && !e.shiftKey) {
                                    e.preventDefault();
                                    const formEvent = e as unknown as React.FormEvent;
                                    handleSubmit(formEvent);
                                    if (inputRef.current) {
                                        inputRef.current.style.height = "auto";
                                    }
                                }
                            }}
                            placeholder="Ask me anything about code..."
                            rows={2}
                            className="w-full resize-none overflow-y-auto border-none bg-transparent px-0.5 py-1 text-sm text-[#F5F5F5] placeholder:text-[#F5F5F5]/35 focus:outline-none focus:ring-0"
                            style={{ maxHeight: "200px", outline: "none", boxShadow: "none" }}
                        />
                    </div>

                    {/* Controls row */}
                    <div className="flex items-center justify-between border-t border-white/[0.08] px-3 py-2">
                        <div className="flex items-center gap-2">
                            <button
                                type="button"
                                onClick={() => fileInputRef.current?.click()}
                                className="inline-flex h-7 items-center gap-1.5 rounded border border-white/[0.12] bg-[#141414] px-2.5 font-mono text-[11px] text-[#F5F5F5]/65 transition-colors hover:border-[#C2EAE0]/60 hover:text-[#F5F5F5]"
                                aria-label="Add attachment"
                                title="Attach code or documents"
                            >
                                <span>+ Attach</span>
                            </button>
                        </div>

                        <div className="flex items-center gap-3">
                            <span className="hidden font-mono text-[10px] text-[#F5F5F5]/40 sm:inline">
                                Enter to send · Shift+Enter newline
                            </span>
                            <button
                                type="submit"
                                aria-label="Send message"
                                disabled={!input.trim() || isLoading || attachedFiles.some((f) => f.status === "extracting")}
                                className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-[#C2EAE0] px-3.5 font-mono text-xs font-medium text-[#090802] transition-colors hover:bg-[#D4F2EA] disabled:cursor-not-allowed disabled:bg-[#141414] disabled:text-[#F5F5F5]/30"
                            >
                                <span>{isLoading ? "Streaming..." : "Send Prompt ->"}</span>
                            </button>
                        </div>
                    </div>
                </form>
            </div>
        </div>
    );
}
