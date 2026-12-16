"use client";

import { useEffect, useState } from "react";
import dynamic from "next/dynamic";
import { Bot, Clock3, History, Loader2, Play, RefreshCw } from "lucide-react";
import { MonoBadge, SpectralDivider } from "@/components/ui";
import { apiClient, ExecuteResponse, getErrorMessage } from "@/lib/api";

const Editor = dynamic(() => import("@monaco-editor/react").then((module) => module.default), { ssr: false });

const LANGUAGES = [
    { id: "python", label: "Python", shortLabel: "PY" },
    { id: "javascript", label: "JavaScript", shortLabel: "JS" },
    { id: "cpp", label: "C++", shortLabel: "C++" },
    { id: "java", label: "Java", shortLabel: "JV" },
];

const LANG_MONACO_MAP: Record<string, string> = {
    python: "python",
    javascript: "javascript",
    cpp: "cpp",
    java: "java",
};

const STATUS_STYLES: Record<string, { bg: string; text: string; label: string }> = {
    success: { bg: "bg-emerald-500/15", text: "text-emerald-400", label: "Success" },
    error: { bg: "bg-red-500/15", text: "text-red-400", label: "Error" },
    timeout: { bg: "bg-amber-500/15", text: "text-amber-400", label: "Timeout" },
    running: { bg: "bg-blue-500/15", text: "text-blue-400", label: "Running" },
    pending: { bg: "bg-gray-500/15", text: "text-gray-400", label: "Pending" },
};

interface MonacoEditorInstance {
    addCommand: (keybinding: number, handler: () => void) => void;
}

interface MonacoNamespace {
    KeyMod: { CtrlCmd: number };
    KeyCode: { Enter: number };
}

export default function ExecutePage() {
    const [code, setCode] = useState('print("Hello, World!")');
    const [language, setLanguage] = useState("python");
    const [stdin, setStdin] = useState("");
    const [isRunning, setIsRunning] = useState(false);
    const [result, setResult] = useState<ExecuteResponse | null>(null);
    const [history, setHistory] = useState<ExecuteResponse[]>([]);
    const [activeTab, setActiveTab] = useState<"stdout" | "stderr">("stdout");
    const [diagnostic, setDiagnostic] = useState<string | null>(null);
    const [isDiagnosing, setIsDiagnosing] = useState(false);
    const [showHistory, setShowHistory] = useState(true);

    useEffect(() => {
        void loadHistory();
    }, []);

    const loadHistory = async () => {
        try {
            const response = await apiClient.getExecutionHistory(15);
            setHistory(response.executions);
        } catch (error) {
            console.error("Failed to load history:", error);
        }
    };

    const handleRun = async () => {
        if (!code.trim() || isRunning) return;

        setIsRunning(true);
        setResult(null);
        setDiagnostic(null);
        setActiveTab("stdout");

        try {
            const response = await apiClient.executeCode({
                code: code.trim(),
                language,
                stdin: stdin.trim() || undefined,
            });
            setResult(response);
            if (response.status === "error" || response.status === "timeout") {
                setActiveTab("stderr");
            }
            void loadHistory();
        } catch (error) {
            setResult({
                id: 0,
                language,
                status: "error",
                stderr: getErrorMessage(error, "Unknown error"),
                created_at: new Date().toISOString(),
            });
        } finally {
            setIsRunning(false);
        }
    };

    const handleDiagnose = async () => {
        if (!result || result.id === 0) return;

        setIsDiagnosing(true);
        try {
            const response = await apiClient.diagnoseExecution(result.id);
            setDiagnostic(response.diagnostic);
        } catch {
            setDiagnostic("Failed to get diagnosis. Please try again.");
        } finally {
            setIsDiagnosing(false);
        }
    };

    const loadExecution = (execution: ExecuteResponse) => {
        setResult(execution);
        setActiveTab(execution.status === "success" ? "stdout" : "stderr");
        setDiagnostic(null);
    };

    const statusStyle = result ? STATUS_STYLES[result.status] || STATUS_STYLES.pending : null;

    const handleEditorMount = (editor: MonacoEditorInstance, monacoInstance: MonacoNamespace) => {
        editor.addCommand(monacoInstance.KeyMod.CtrlCmd | monacoInstance.KeyCode.Enter, () => {
            void handleRun();
        });
    };

    return (
        <div className="flex h-[calc(100vh-3.5rem)] bg-[#07080D] text-[#EEF1FA]">
            <div className="flex min-w-0 flex-1 flex-col">
                {/* Top 44px Control Bar */}
                <div className="flex h-11 shrink-0 items-center justify-between border-b border-[#323663] bg-[#0E1019] px-4">
                    <div className="flex h-full items-center gap-1">
                        {LANGUAGES.map((entry) => {
                            const active = language === entry.id;
                            return (
                                <button
                                    key={entry.id}
                                    type="button"
                                    onClick={() => setLanguage(entry.id)}
                                    className={`flex h-full items-center border-b-2 px-3 font-mono text-xs uppercase tracking-wider transition-colors ${
                                        active
                                            ? "border-[#34D399] bg-[#181C32] font-semibold text-[#EEF1FA]"
                                            : "border-transparent text-[#9BA3BC] hover:bg-[#141538]/40 hover:text-[#EEF1FA]"
                                    }`}
                                >
                                    {entry.label}
                                </button>
                            );
                        })}
                    </div>

                    <div className="flex items-center gap-2">
                        <button
                            type="button"
                            onClick={() => setShowHistory((current) => !current)}
                            className={`flex h-8 items-center gap-1.5 border px-2.5 font-mono text-xs transition-colors ${
                                showHistory
                                    ? "border-[#6366F1] bg-[#181C32] text-[#EEF1FA]"
                                    : "border-[#323663] bg-[#090B12] text-[#9BA3BC] hover:border-[#6366F1] hover:text-[#EEF1FA]"
                            }`}
                            title="Toggle history"
                        >
                            <History className="h-3.5 w-3.5 text-[#93C5FD]" />
                            <span className="hidden sm:inline">History ({history.length})</span>
                        </button>
                        <button
                            type="button"
                            onClick={() => void handleRun()}
                            disabled={isRunning || !code.trim()}
                            className={`flex h-8 items-center gap-2 px-4 font-mono text-xs font-medium uppercase tracking-wider transition-colors ${
                                isRunning
                                    ? "cursor-wait border border-[#F59E0B] bg-[#F59E0B] text-[#07080D]"
                                    : "bg-[#6366F1] text-[#FFFFFF] hover:bg-[#7C3AED]"
                            } disabled:cursor-not-allowed disabled:opacity-45`}
                            title="Run code (Ctrl+Enter)"
                        >
                            {isRunning ? (
                                <Loader2 className="h-3.5 w-3.5 animate-spin" />
                            ) : (
                                <Play className="h-3.5 w-3.5 fill-current" />
                            )}
                            <span>{isRunning ? "Running..." : "Run Code (Ctrl+Enter)"}</span>
                        </button>
                    </div>
                </div>

                <div className="flex min-h-0 flex-1 flex-col">
                    <div className="flex-1 overflow-hidden bg-[#090B12]">
                        <Editor
                            height="100%"
                            language={LANG_MONACO_MAP[language] || "plaintext"}
                            value={code}
                            theme="ica-dark"
                            beforeMount={(monaco) => {
                                monaco.editor.defineTheme("ica-dark", {
                                    base: "vs-dark",
                                    inherit: true,
                                    rules: [
                                        { token: "comment", foreground: "666F8D", fontStyle: "italic" },
                                        { token: "keyword", foreground: "93C5FD" },
                                        { token: "string", foreground: "34D399" },
                                        { token: "number", foreground: "F59E0B" },
                                    ],
                                    colors: {
                                        "editor.background": "#090B12",
                                        "editor.foreground": "#EEF1FA",
                                        "editor.lineHighlightBackground": "#141538",
                                        "editor.selectionBackground": "#6366F138",
                                        "editorCursor.foreground": "#34D399",
                                        "editorLineNumber.foreground": "#4B5270",
                                        "editorLineNumber.activeForeground": "#93C5FD",
                                    },
                                });
                            }}
                            onChange={(value) => setCode(value || "")}
                            onMount={handleEditorMount}
                            options={{
                                minimap: { enabled: false },
                                fontSize: 14,
                                fontFamily: "'JetBrains Mono', 'Fira Code', 'Consolas', monospace",
                                fontLigatures: true,
                                wordWrap: "on",
                                padding: { top: 16, bottom: 16 },
                                scrollBeyondLastLine: false,
                                smoothScrolling: true,
                                cursorBlinking: "smooth",
                                cursorSmoothCaretAnimation: "on",
                                formatOnPaste: true,
                                bracketPairColorization: { enabled: true },
                                guides: { bracketPairs: true, indentation: true },
                            }}
                            loading={
                                <div className="flex h-full w-full items-center justify-center bg-[#090B12] font-mono text-xs text-[#666F8D]">
                                    LOADING MONACO SANDBOX...
                                </div>
                            }
                        />
                    </div>

                    <div className="border-t border-[#1F2233] bg-[#0E1019] px-4 py-2">
                        <div className="flex items-center gap-2">
                            <span className="font-mono text-[11px] uppercase tracking-wider text-[#666F8D]">
                                stdin:
                            </span>
                            <input
                                type="text"
                                value={stdin}
                                onChange={(event) => setStdin(event.target.value)}
                                placeholder="Optional input..."
                                className="flex-1 bg-transparent font-mono text-xs text-[#EEF1FA] placeholder:text-[#666F8D] focus:outline-none"
                            />
                        </div>
                    </div>

                    <SpectralDivider />

                    <div className="flex max-h-[350px] min-h-[200px] flex-col bg-[#090B12]">
                        <div className="flex h-9 shrink-0 items-center justify-between border-b border-[#323663] bg-[#0E1019] px-4">
                            <div className="flex h-full items-center gap-3">
                                <button
                                    type="button"
                                    onClick={() => setActiveTab("stdout")}
                                    className={`flex h-full items-center border-b-2 px-2 font-mono text-[11px] font-medium uppercase tracking-wider transition-colors ${
                                        activeTab === "stdout"
                                            ? "border-[#34D399] text-[#EEF1FA]"
                                            : "border-transparent text-[#9BA3BC] hover:text-[#EEF1FA]"
                                    }`}
                                >
                                    stdout
                                </button>
                                <button
                                    type="button"
                                    onClick={() => setActiveTab("stderr")}
                                    className={`flex h-full items-center gap-1.5 border-b-2 px-2 font-mono text-[11px] font-medium uppercase tracking-wider transition-colors ${
                                        activeTab === "stderr"
                                            ? "border-[#FF5543] text-[#FFB4A9]"
                                            : "border-transparent text-[#9BA3BC] hover:text-[#EEF1FA]"
                                    }`}
                                >
                                    <span>stderr</span>
                                    {result?.stderr ? (
                                        <span className="inline-block h-1.5 w-1.5 bg-[#FF5543]" />
                                    ) : null}
                                </button>
                            </div>

                            {result ? (
                                <div className="flex items-center gap-3 font-mono text-[11px]">
                                    <MonoBadge
                                        variant={
                                            result.status === "success"
                                                ? "emerald"
                                                : result.status === "error"
                                                  ? "vermilion"
                                                  : result.status === "timeout"
                                                    ? "amber"
                                                    : "indigo"
                                        }
                                    >
                                        {statusStyle?.label || result.status.toUpperCase()}
                                    </MonoBadge>
                                    {result.exit_code !== undefined && result.exit_code !== null ? (
                                        <span className="text-[#9BA3BC]">
                                            EXIT <span className="text-[#EEF1FA]">{result.exit_code}</span>
                                        </span>
                                    ) : null}
                                    {result.execution_time_ms !== undefined ? (
                                        <span className="flex items-center gap-1 text-[#9BA3BC]">
                                            <Clock3 className="h-3 w-3 text-[#666F8D]" />
                                            <span className="text-[#EEF1FA]">{result.execution_time_ms}ms</span>
                                        </span>
                                    ) : null}
                                </div>
                            ) : null}
                        </div>

                        <div className="flex-1 overflow-auto p-4">
                            {isRunning ? (
                                <div className="flex items-center gap-2 font-mono text-xs text-[#93C5FD]">
                                    <Loader2 className="h-4 w-4 animate-spin text-[#6366F1]" />
                                    EXECUTING IN ROOTLESS SANDBOX...
                                </div>
                            ) : result ? (
                                <pre
                                    className={`whitespace-pre-wrap break-words font-mono text-xs leading-relaxed ${
                                        activeTab === "stderr" && result.stderr
                                            ? "text-[#FFB4A9]"
                                            : "text-[#EEF1FA]"
                                    }`}
                                >
                                    {activeTab === "stdout"
                                        ? result.stdout || "(no output)"
                                        : result.stderr || "(no errors)"}
                                </pre>
                            ) : (
                                <p className="font-mono text-xs text-[#666F8D]">
                                    Press Ctrl+Enter or click Run Code to execute your script.
                                </p>
                            )}
                        </div>

                        {result && (result.status === "error" || result.status === "timeout") ? (
                            <div className="border-t border-[#323663] bg-[#0E1019] p-3">
                                {diagnostic ? (
                                    <div className="border border-[#353C6B] bg-[#1E223D] p-3.5 text-[#EEF1FA]">
                                        <div className="mb-2 flex items-center justify-between border-b border-[#323663] pb-2">
                                            <div className="flex items-center gap-2">
                                                <Bot className="h-4 w-4 text-[#6366F1]" />
                                                <span className="font-display text-xs font-semibold tracking-tight text-[#EEF1FA]">
                                                    AI Execution Diagnosis
                                                </span>
                                            </div>
                                            <MonoBadge variant="emerald">FIX READY</MonoBadge>
                                        </div>
                                        <pre className="whitespace-pre-wrap font-mono text-xs leading-relaxed text-[#EEF1FA]">
                                            {diagnostic}
                                        </pre>
                                    </div>
                                ) : (
                                    <div className="flex items-center justify-between gap-3">
                                        <span className="font-mono text-[11px] text-[#FFB4A9]">
                                            Execution exited with {result.status}. Inspect trace with AI:
                                        </span>
                                        <button
                                            type="button"
                                            onClick={() => void handleDiagnose()}
                                            disabled={isDiagnosing}
                                            className="flex items-center gap-2 bg-[#6366F1] px-3 py-1.5 font-mono text-xs font-medium text-[#FFFFFF] transition-colors hover:bg-[#7C3AED] disabled:opacity-50"
                                        >
                                            {isDiagnosing ? (
                                                <Loader2 className="h-3.5 w-3.5 animate-spin" />
                                            ) : (
                                                <Bot className="h-3.5 w-3.5" />
                                            )}
                                            {isDiagnosing ? "Diagnosing..." : "Diagnose Error with AI"}
                                        </button>
                                    </div>
                                )}
                            </div>
                        ) : null}
                    </div>
                </div>
            </div>

            {showHistory ? (
                <div className="flex w-72 shrink-0 flex-col border-l border-[#323663] bg-[#0E1019]">
                    <div className="flex h-11 items-center justify-between border-b border-[#323663] px-4">
                        <h3 className="font-mono text-[11px] font-semibold uppercase tracking-[0.14em] text-[#EEF1FA]">
                            Execution History
                        </h3>
                        <MonoBadge variant="outline">{history.length}</MonoBadge>
                    </div>
                    <div className="flex-1 divide-y divide-[#1F2233] overflow-y-auto">
                        {history.length === 0 ? (
                            <p className="p-4 font-mono text-xs text-[#666F8D]">No executions yet</p>
                        ) : (
                            history.map((execution) => {
                                const languageEntry = LANGUAGES.find((entry) => entry.id === execution.language);
                                const time = new Date(execution.created_at).toLocaleTimeString([], {
                                    hour: "2-digit",
                                    minute: "2-digit",
                                });

                                return (
                                    <button
                                        key={execution.id}
                                        type="button"
                                        onClick={() => loadExecution(execution)}
                                        className={`w-full border-l-2 px-4 py-3 text-left transition-colors hover:bg-[#181C32] ${
                                            result?.id === execution.id
                                                ? "border-l-[#6366F1] bg-[#181C32]"
                                                : "border-l-transparent"
                                        }`}
                                    >
                                        <div className="mb-1.5 flex items-center justify-between">
                                            <div className="flex items-center gap-2">
                                                <span className="inline-flex h-6 w-7 items-center justify-center border border-[#323663] bg-[#090B12] font-mono text-[10px] font-semibold text-[#34D399]">
                                                    {languageEntry?.shortLabel || "FILE"}
                                                </span>
                                                <span className="font-mono text-xs font-medium text-[#EEF1FA]">
                                                    {languageEntry?.label || execution.language}
                                                </span>
                                            </div>
                                            <MonoBadge
                                                variant={
                                                    execution.status === "success"
                                                        ? "emerald"
                                                        : execution.status === "error"
                                                          ? "vermilion"
                                                          : execution.status === "timeout"
                                                            ? "amber"
                                                            : "indigo"
                                                }
                                            >
                                                {execution.status.toUpperCase()}
                                            </MonoBadge>
                                        </div>
                                        <p className="truncate font-mono text-[11px] text-[#9BA3BC]">
                                            {execution.stdout?.substring(0, 40) ||
                                                execution.stderr?.substring(0, 40) ||
                                                "(no output)"}
                                        </p>
                                        <div className="mt-1 flex items-center gap-2 font-mono text-[10px] text-[#666F8D]">
                                            <span>{time}</span>
                                            {execution.execution_time_ms !== undefined ? (
                                                <span>· {execution.execution_time_ms}ms</span>
                                            ) : null}
                                        </div>
                                    </button>
                                );
                            })
                        )}
                    </div>
                    <div className="border-t border-[#323663] p-3">
                        <button
                            type="button"
                            onClick={() => void loadHistory()}
                            className="inline-flex items-center gap-2 font-mono text-xs text-[#9BA3BC] transition-colors hover:text-[#34D399]"
                        >
                            <RefreshCw className="h-3.5 w-3.5" />
                            Refresh history
                        </button>
                    </div>
                </div>
            ) : null}
        </div>
    );
}
