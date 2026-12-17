"use client";

import { useState } from "react";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import { Prism as SyntaxHighlighter } from "react-syntax-highlighter";
import { oneDark } from "react-syntax-highlighter/dist/esm/styles/prism";
import { apiClient } from "@/lib/api";

interface Message {
    id: string;
    role: "user" | "assistant";
    content: string;
    timestamp: Date;
}

interface MessageBubbleProps {
    message: Message;
}

interface CodeExecResult {
    status: string;
    stdout?: string;
    stderr?: string;
    exit_code?: number;
    execution_time_ms?: number;
    id?: number;
}

const RUNNABLE_LANGUAGES = ["python", "javascript", "js", "cpp", "java", "py"];

export default function MessageBubble({ message }: MessageBubbleProps) {
    const isUser = message.role === "user";
    const [copiedCode, setCopiedCode] = useState<string | null>(null);
    const [runningCode, setRunningCode] = useState<string | null>(null);
    const [execResults, setExecResults] = useState<Record<string, CodeExecResult>>({});

    const copyToClipboard = (code: string) => {
        navigator.clipboard.writeText(code);
        setCopiedCode(code);
        window.setTimeout(() => setCopiedCode(null), 2000);
    };

    const runCode = async (code: string, language: string) => {
        let normalizedLanguage = language.toLowerCase();
        if (normalizedLanguage === "js") normalizedLanguage = "javascript";
        if (normalizedLanguage === "py") normalizedLanguage = "python";

        setRunningCode(code);
        try {
            const result = await apiClient.executeCode({ code, language: normalizedLanguage });
            setExecResults((current) => ({
                ...current,
                [code]: {
                    status: result.status,
                    stdout: result.stdout,
                    stderr: result.stderr,
                    exit_code: result.exit_code,
                    execution_time_ms: result.execution_time_ms,
                    id: result.id,
                },
            }));
        } catch (error) {
            setExecResults((current) => ({
                ...current,
                [code]: {
                    status: "error",
                    stderr: error instanceof Error ? error.message : "Execution failed",
                },
            }));
        } finally {
            setRunningCode(null);
        }
    };

    return (
        <div className={`flex ${isUser ? "justify-end" : "justify-start"} animate-fadeIn`}>
            <div
                className={`w-full rounded-xl border p-4 ${
                    isUser
                        ? "max-w-[82%] border-[#C2EAE0]/30 bg-[#141414] text-[#F5F5F5]"
                        : "max-w-[92%] border-white/[0.08] bg-[#0B0B0B] text-[#F5F5F5]"
                }`}
            >
                <div className="mb-3 flex items-center justify-between border-b border-white/[0.08] pb-2">
                    <div className="flex items-center gap-2">
                        <span
                            className={`inline-block h-2 w-2 rounded-full ${
                                isUser ? "bg-[#C2EAE0]" : "bg-[#2CE890]"
                            }`}
                            aria-hidden="true"
                        />
                        <span className="font-mono text-[10px] font-semibold uppercase tracking-[0.14em] text-[#F5F5F5]/55">
                            {isUser ? "USER // PROMPT" : "ICA // RAG SYNTHESIS"}
                        </span>
                    </div>
                    <span
                        suppressHydrationWarning
                        className="font-mono text-[10px] text-[#F5F5F5]/40"
                    >
                        {message.timestamp.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}
                    </span>
                </div>

                <div className="prose prose-sm prose-invert max-w-none">
                    <ReactMarkdown
                        remarkPlugins={[remarkGfm]}
                        components={{
                            code({ className, children, ...props }) {
                                const match = /language-(\w+)/.exec(className || "");
                                const codeString = String(children).replace(/\n$/, "");
                                const language = match ? match[1] : "";
                                const isRunnable = RUNNABLE_LANGUAGES.includes(language.toLowerCase());
                                const isThisRunning = runningCode === codeString;
                                const execResult = execResults[codeString];

                                if (match) {
                                    return (
                                        <div className="my-3">
                                            <div className="relative overflow-hidden rounded-lg border border-white/[0.08] bg-[#090802]">
                                                <div className="flex h-9 items-center justify-between border-b border-white/[0.08] bg-[#141414] px-3">
                                                    <div className="flex items-center gap-2">
                                                        <span className="h-1.5 w-1.5 rounded-full bg-[#2CE890]" aria-hidden="true" />
                                                        <span className="font-mono text-[11px] uppercase tracking-wider text-[#F5F5F5]/60">
                                                            {language}
                                                        </span>
                                                    </div>
                                                    <div className="flex items-center gap-2">
                                                        <button
                                                            type="button"
                                                            onClick={() => copyToClipboard(codeString)}
                                                            className="rounded border border-white/[0.12] bg-[#0B0B0B] px-2 py-0.5 font-mono text-[11px] text-[#F5F5F5]/70 transition-colors hover:border-[#C2EAE0]/60 hover:text-[#F5F5F5]"
                                                        >
                                                            {copiedCode === codeString ? "Copied" : "Copy"}
                                                        </button>
                                                        {isRunnable ? (
                                                            <button
                                                                type="button"
                                                                onClick={() => void runCode(codeString, language)}
                                                                disabled={isThisRunning}
                                                                className={`rounded px-2.5 py-0.5 font-mono text-[11px] font-medium transition-colors ${
                                                                    isThisRunning
                                                                        ? "cursor-wait bg-[#E8CB2C] text-[#090802]"
                                                                        : "bg-[#C2EAE0] text-[#090802] hover:bg-[#D4F2EA]"
                                                                }`}
                                                            >
                                                                {isThisRunning ? "Running..." : "Run in Sandbox ->"}
                                                            </button>
                                                        ) : null}
                                                    </div>
                                                </div>
                                                <SyntaxHighlighter
                                                    style={oneDark}
                                                    language={language}
                                                    PreTag="div"
                                                    customStyle={{
                                                        margin: 0,
                                                        padding: "14px",
                                                        background: "transparent",
                                                        fontSize: "12.5px",
                                                    }}
                                                >
                                                    {codeString}
                                                </SyntaxHighlighter>
                                            </div>

                                            {execResult ? (
                                                <div
                                                    className={`mt-1.5 rounded-lg border font-mono text-xs ${
                                                        execResult.status === "success"
                                                            ? "border-[#2CE890]/50 bg-[#090802]"
                                                            : "border-[#FF4D55]/60 bg-[#090802]"
                                                    }`}
                                                >
                                                    <div
                                                        className={`flex items-center justify-between border-b px-3 py-1.5 ${
                                                            execResult.status === "success"
                                                                ? "border-[#2CE890]/25 bg-[#2CE890]/10 text-[#2CE890]"
                                                                : "border-[#FF4D55]/25 bg-[#FF4D55]/10 text-[#FF4D55]"
                                                        }`}
                                                    >
                                                        <span className="text-[10px] font-bold uppercase tracking-wider">
                                                            {execResult.status === "success" ? "STDOUT // PASS" : "STDERR // FAIL"}
                                                        </span>
                                                        <div className="flex items-center gap-3 text-[10px]">
                                                            {execResult.execution_time_ms !== undefined ? (
                                                                <span>{execResult.execution_time_ms}ms</span>
                                                            ) : null}
                                                            {execResult.exit_code !== undefined ? (
                                                                <span>EXIT {execResult.exit_code}</span>
                                                            ) : null}
                                                        </div>
                                                    </div>
                                                    <pre className="max-h-40 overflow-auto whitespace-pre-wrap break-words p-3 text-[#F5F5F5]">
                                                        {execResult.status === "success"
                                                            ? execResult.stdout || "(no output)"
                                                            : execResult.stderr || "(no error details)"}
                                                    </pre>
                                                </div>
                                            ) : null}
                                        </div>
                                    );
                                }

                                return (
                                    <code
                                        className="rounded border border-white/[0.1] bg-[#141414] px-1.5 py-0.5 font-mono text-xs text-[#C2EAE0]"
                                        {...props}
                                    >
                                        {children}
                                    </code>
                                );
                            },
                            p({ children }) {
                                return <p className="mb-2 text-sm leading-relaxed text-[#F5F5F5] last:mb-0">{children}</p>;
                            },
                            ul({ children }) {
                                return <ul className="mb-2 list-inside list-disc space-y-1 text-sm text-[#F5F5F5]/75">{children}</ul>;
                            },
                            ol({ children }) {
                                return <ol className="mb-2 list-inside list-decimal space-y-1 text-sm text-[#F5F5F5]/75">{children}</ol>;
                            },
                            h1({ children }) {
                                return <h1 className="mb-2 font-display text-lg font-medium text-[#F5F5F5]">{children}</h1>;
                            },
                            h2({ children }) {
                                return <h2 className="mb-2 font-display text-base font-medium text-[#C2EAE0]">{children}</h2>;
                            },
                            h3({ children }) {
                                return <h3 className="mb-1 font-display text-sm font-semibold text-[#2CE890]">{children}</h3>;
                            },
                            blockquote({ children }) {
                                return (
                                    <blockquote className="my-2 border-l-2 border-[#C2EAE0] bg-[#141414] py-1.5 pl-4 text-xs text-[#F5F5F5]/70">
                                        {children}
                                    </blockquote>
                                );
                            },
                            table({ children }) {
                                return (
                                    <div className="my-3 overflow-x-auto rounded-lg border border-white/[0.08]">
                                        <table className="min-w-full">{children}</table>
                                    </div>
                                );
                            },
                            th({ children }) {
                                return (
                                    <th className="border-b border-white/[0.08] bg-[#141414] px-3 py-2 text-left font-mono text-xs font-semibold text-[#F5F5F5]">
                                        {children}
                                    </th>
                                );
                            },
                            td({ children }) {
                                return <td className="border-b border-white/[0.06] px-3 py-2 text-xs text-[#F5F5F5]/75">{children}</td>;
                            },
                        }}
                    >
                        {message.content}
                    </ReactMarkdown>
                </div>
            </div>
        </div>
    );
}
