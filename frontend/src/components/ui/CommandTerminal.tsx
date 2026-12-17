"use client";

import React, { useState } from "react";
import { Check, Copy } from "lucide-react";

type TerminalTab = "coding" | "python" | "shell";

const TAB_DATA: Record<
    TerminalTab,
    {
        label: string;
        copyText: string;
        lines: Array<{ kind: "prompt" | "info" | "success" | "ready"; text: string }>;
    }
> = {
    coding: {
        label: "CODING AGENT",
        copyText:
            'ica index --repo github.com/acme/core-engine --ast\nica ask "Fix race condition in worker_pool.py & verify"\ndocker run --rm ica-sandbox:2.4 pytest tests/test_pool.py',
        lines: [
            { kind: "prompt", text: "> ica index --repo github.com/acme/core-engine --ast" },
            { kind: "info", text: "[RAG] Parsed 14,820 symbols across 412 files in 1.4s" },
            { kind: "prompt", text: '> ica ask "Fix race condition in worker_pool.py & verify"' },
            { kind: "info", text: "[PLAN] Located lock contention at worker_pool.py:118" },
            { kind: "success", text: "[DIFF] Applied asyncio.Lock() guard (+6 / -2 lines)" },
            { kind: "prompt", text: "> docker run --rm ica-sandbox:2.4 pytest tests/test_pool.py" },
            { kind: "success", text: "42 passed in 0.84s · exit code 0" },
            { kind: "ready", text: "Ready for PR synthesis" },
        ],
    },
    python: {
        label: "PYTHON",
        copyText:
            "from ica_sdk import SandboxClient\nres = SandboxClient().run(code, timeout=30)\nassert res.exit_code == 0",
        lines: [
            { kind: "prompt", text: "from ica_sdk import WorkspaceSession, SandboxRunner" },
            { kind: "info", text: "repo = WorkspaceSession.connect('coding-agent-core')" },
            { kind: "info", text: "chunks = repo.semantic_search('verify_session_token', top_k=5)" },
            { kind: "prompt", text: "result = SandboxRunner('python:3.12').execute(patch, timeout=30)" },
            { kind: "success", text: "assert result.exit_code == 0  # verified in 42ms · 14.2 MB" },
            { kind: "ready", text: "Session claims verified" },
        ],
    },
    shell: {
        label: "SHELL",
        copyText:
            "curl -sS -X POST http://localhost:8000/api/v1/execute \\\n  -H 'Content-Type: application/json' -d '{\"language\":\"python\"}'",
        lines: [
            { kind: "prompt", text: "$ POST /api/v1/repo/1/search -> top_k=5 chunks (0.94 relevance)" },
            { kind: "info", text: "$ POST /api/v1/workspace/7/agent/stream [SSE token stream active]" },
            { kind: "success", text: "READ backend/app/services/auth_service.py (lines 54-72)" },
            { kind: "success", text: "EDIT backend/app/services/auth_service.py (+4 / -1 lines)" },
            { kind: "prompt", text: "$ POST /api/v1/execute -> docker-seccomp-isolated" },
            { kind: "ready", text: "EXIT 0 · 0.84s · Zero leakage" },
        ],
    },
};

/**
 * Coding-agent-first interactive terminal window inspired by Temporal AI hero staging.
 */
export function CommandTerminal() {
    const [activeTab, setActiveTab] = useState<TerminalTab>("coding");
    const [copied, setCopied] = useState(false);

    const current = TAB_DATA[activeTab];

    const handleCopy = () => {
        if (typeof navigator !== "undefined" && navigator.clipboard) {
            navigator.clipboard.writeText(current.copyText);
            setCopied(true);
            window.setTimeout(() => setCopied(false), 1800);
        }
    };

    return (
        <div className="w-full rounded-lg border border-white/[0.12] bg-[#0B0B0B]">
            {/* Window Header */}
            <div className="flex items-center justify-between border-b border-white/[0.08] bg-[#141414] px-4 py-2.5">
                <div className="flex items-center gap-2">
                    <span className="inline-block h-2 w-2 rounded-full bg-[#FF4D55]" aria-hidden="true" />
                    <span className="inline-block h-2 w-2 rounded-full bg-[#E8CB2C]" aria-hidden="true" />
                    <span className="inline-block h-2 w-2 rounded-full bg-[#2CE890]" aria-hidden="true" />
                    <span className="ml-2 font-mono text-[11px] text-[#F5F5F5]/60">
                        ica-sandbox — /workspace/core-engine
                    </span>
                </div>
                <button
                    type="button"
                    onClick={handleCopy}
                    className="inline-flex items-center gap-1.5 rounded border border-white/[0.1] bg-[#090802] px-2.5 py-1 font-mono text-[10px] uppercase tracking-[0.12em] text-[#F5F5F5]/65 transition-colors hover:border-[#C2EAE0]/60 hover:text-[#F5F5F5]"
                >
                    {copied ? <Check className="h-3 w-3 text-[#2CE890]" /> : <Copy className="h-3 w-3" />}
                    {copied ? "COPIED" : "COPY"}
                </button>
            </div>

            {/* Terminal Stream Body */}
            <div className="min-h-[268px] space-y-2.5 bg-[#090802] px-5 py-5 font-mono text-[12px] leading-relaxed sm:text-[13px]">
                {current.lines.map((line, index) => {
                    if (line.kind === "prompt") {
                        return (
                            <div key={index} className="text-[#C2EAE0] break-words">
                                {line.text}
                            </div>
                        );
                    }
                    if (line.kind === "success") {
                        return (
                            <div key={index} className="text-[#2CE890] break-words">
                                {line.text}
                            </div>
                        );
                    }
                    if (line.kind === "ready") {
                        return (
                            <div key={index} className="flex items-center gap-2 pt-2 text-[#F5F5F5]">
                                <span className="inline-block h-2 w-2 rounded-full bg-[#2CE890]" aria-hidden="true" />
                                <span>{line.text}</span>
                                <span className="inline-block h-4 w-2 bg-[#C2EAE0] animate-pulse" aria-hidden="true" />
                            </div>
                        );
                    }
                    return (
                        <div key={index} className="text-[#F5F5F5]/60 break-words">
                            {line.text}
                        </div>
                    );
                })}
            </div>

            {/* Bottom Mode Switcher */}
            <div className="flex items-center gap-6 border-t border-white/[0.08] bg-[#0B0B0B] px-5">
                {(Object.keys(TAB_DATA) as TerminalTab[]).map((tabKey) => {
                    const isActive = activeTab === tabKey;
                    return (
                        <button
                            key={tabKey}
                            type="button"
                            onClick={() => setActiveTab(tabKey)}
                            className={`border-b-2 py-3 font-mono text-[11px] uppercase tracking-[0.14em] transition-colors ${
                                isActive
                                    ? "border-[#C2EAE0] text-[#F5F5F5] font-semibold"
                                    : "border-transparent text-[#F5F5F5]/45 hover:text-[#F5F5F5]"
                            }`}
                        >
                            {TAB_DATA[tabKey].label}
                        </button>
                    );
                })}
            </div>
        </div>
    );
}
