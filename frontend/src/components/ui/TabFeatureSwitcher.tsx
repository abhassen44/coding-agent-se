"use client";

import React, { useState } from "react";
import { MonoBadge } from "./MonoBadge";

interface SpotlightTab {
    id: string;
    num: string;
    eyebrow: string;
    title: string;
    description: string;
    fileLabel: string;
    badge: string;
    footerMetric: string;
    footerStatus: string;
    codeLines: Array<{ ln: string; type: "normal" | "remove" | "add"; code: string }>;
}

const SPOTLIGHT_TABS: SpotlightTab[] = [
    {
        id: "rag",
        num: "01",
        eyebrow: "01 / SEMANTIC REPO RAG",
        title: "01 Semantic Repo RAG",
        description:
            "Cross-repository AST graph indexing with pgvector chunk ranking and zero-hallucination line citations.",
        fileLabel: "worker_pool.py · AST Diff",
        badge: "VERIFIED",
        footerMetric: "AST GRAPH: 14,820 SYMBOLS",
        footerStatus: "EXIT 0",
        codeLines: [
            { ln: "116", type: "normal", code: "async def dispatch(self, task):" },
            { ln: "117 -", type: "remove", code: "    self._active.append(task)" },
            { ln: "118 +", type: "add", code: "    async with self._lock:" },
            { ln: "119 +", type: "add", code: "        self._active.append(task)" },
            { ln: "120", type: "normal", code: "    return await self._runner(task)" },
        ],
    },
    {
        id: "sandbox",
        num: "02",
        eyebrow: "02 / ISOLATED EXECUTION",
        title: "02 Isolated Code Sandbox",
        description:
            "Ephemeral rootless Docker containers execute Python, JS, C++, and Java patches cleanly and trigger AI failure diagnosis.",
        fileLabel: "auth_service.py · Sandbox Check",
        badge: "PASSED",
        footerMetric: "ISOLATED SEC-EXEC · 42MS",
        footerStatus: "EXIT 0",
        codeLines: [
            { ln: "58", type: "normal", code: "def verify_session_token(token: str, expected_version: int):" },
            { ln: "59 -", type: "remove", code: "    payload = jwt.decode(token, SECRET)" },
            { ln: "60 +", type: "add", code: "    payload = jwt.decode(token, SECRET, leeway=5)" },
            { ln: "61 +", type: "add", code: '    if payload.get("token_version") != expected_version:' },
            { ln: "62", type: "normal", code: '        raise InvalidTokenError("Revoked")' },
        ],
    },
    {
        id: "ide",
        num: "03",
        eyebrow: "03 / AGENTIC WORKSPACE",
        title: "03 Agentic Workspace IDE",
        description:
            "Multi-file Monaco editing, streaming agent tool calls (read_file, edit_file, run_command), live preview proxy, and XTerm shell.",
        fileLabel: "workspace_agent.py · Tool Stream",
        badge: "LIVE",
        footerMetric: "TOOL TRACE: 3 CALLS APPLIED",
        footerStatus: "SYNCED",
        codeLines: [
            { ln: "24", type: "normal", code: '[TOOL: READ] "backend/app/services/auth_service.py"' },
            { ln: "25 +", type: "add", code: '[TOOL: EDIT] auth_service.py (+14 / -3 lines)' },
            { ln: "26 +", type: "add", code: '[TOOL: RUN]  pytest -q backend/tests/test_auth.py' },
            { ln: "27", type: "normal", code: "14 passed in 0.84s · proxy sandbox:3000 healthy" },
            { ln: "28", type: "normal", code: "Streaming status: complete" },
        ],
    },
];

/**
 * Numbered 01 / 02 / 03 architectural switcher paired with live dark code frame
 * and stippled 1-bit halftone benchmark panel (Sourcegraph showcase adaptation in dark slate).
 */
export function TabFeatureSwitcher() {
    const [selectedId, setSelectedId] = useState<string>("rag");
    const active = SPOTLIGHT_TABS.find((t) => t.id === selectedId) || SPOTLIGHT_TABS[0];

    return (
        <div className="grid grid-cols-1 gap-8 lg:grid-cols-12 lg:items-stretch">
            {/* Left 01/02/03 Switcher Column */}
            <div className="flex flex-col rounded-xl border border-white/[0.08] bg-[#0B0B0B] divide-y divide-white/[0.08] lg:col-span-5">
                {SPOTLIGHT_TABS.map((tab) => {
                    const isSelected = tab.id === active.id;
                    return (
                        <button
                            key={tab.id}
                            type="button"
                            onClick={() => setSelectedId(tab.id)}
                            className={`relative flex-1 p-6 text-left transition-colors ${
                                isSelected
                                    ? "bg-[#141414] border-l-2 border-l-[#C2EAE0]"
                                    : "bg-[#0B0B0B] hover:bg-[#111111]"
                            }`}
                        >
                            <div className="font-mono text-[10px] font-semibold uppercase tracking-[0.14em] text-[#C2EAE0]">
                                {tab.eyebrow}
                            </div>
                            <h3 className="mt-2 font-display text-lg font-normal text-[#F5F5F5]">
                                {tab.title}
                            </h3>
                            <p className="mt-2 text-sm leading-relaxed text-[#F5F5F5]/60">
                                {tab.description}
                            </p>
                        </button>
                    );
                })}
            </div>

            {/* Right AST Code Preview + 1-Bit Halftone Benchmark Panel */}
            <div className="flex flex-col overflow-hidden rounded-xl border border-white/[0.08] bg-[#090802] lg:col-span-7 sm:flex-row">
                <div className="flex min-w-0 flex-1 flex-col justify-between border-b border-white/[0.08] sm:border-b-0 sm:border-r">
                    <div className="flex items-center justify-between border-b border-white/[0.08] px-5 py-4">
                        <span className="font-mono text-xs text-[#F5F5F5]/60">{active.fileLabel}</span>
                        <MonoBadge variant="emerald">{active.badge}</MonoBadge>
                    </div>

                    <div className="flex-1 space-y-2 overflow-x-auto px-5 py-6 font-mono text-xs leading-relaxed">
                        {active.codeLines.map((line, i) => (
                            <div
                                key={i}
                                className={`flex gap-3 px-2 py-0.5 ${
                                    line.type === "remove"
                                        ? "bg-[#FF4D55]/15 text-[#FF8C91]"
                                        : line.type === "add"
                                          ? "bg-[#2CE890]/15 text-[#2CE890]"
                                          : "text-[#F5F5F5]"
                                }`}
                            >
                                <span className="w-10 shrink-0 select-none text-right text-[#F5F5F5]/40">
                                    {line.ln}
                                </span>
                                <span className="whitespace-pre">{line.code}</span>
                            </div>
                        ))}
                    </div>

                    <div className="flex items-center justify-between border-t border-white/[0.08] px-5 py-3.5 font-mono text-[10px] uppercase tracking-[0.12em]">
                        <span className="text-[#F5F5F5]/55">{active.footerMetric}</span>
                        <span className="text-[#2CE890] font-semibold">{active.footerStatus}</span>
                    </div>
                </div>

                {/* Right Halftone Benchmark Column */}
                <div className="relative flex w-full flex-col justify-between overflow-hidden bg-[#141414] p-5 sm:w-[210px]">
                    <div className="pointer-events-none absolute inset-0 dither-halftone-rich" aria-hidden="true" />
                    <div className="relative z-10 inline-block self-start rounded border border-white/[0.12] bg-[#141414] px-2 py-1 font-mono text-[10px] uppercase tracking-[0.14em] text-[#F5F5F5]/60">
                        BENCHMARK
                    </div>

                    <div className="relative z-10 my-5">
                        <div className="inline-block bg-[#141414] pr-2 font-display text-4xl font-normal tracking-tight text-[#F5F5F5]">
                            -42%
                        </div>
                        <div className="mt-1 inline-block bg-[#141414] px-1.5 py-0.5 font-mono text-[10px] uppercase tracking-[0.12em] text-[#F5F5F5]/60">
                            DIAGNOSIS TIME
                        </div>
                        <div className="mt-5 flex h-16 items-end gap-2 rounded border border-white/[0.1] bg-[#0B0B0B] p-2.5">
                            <div className="h-3 flex-1 bg-white/[0.12]" />
                            <div className="h-6 flex-1 bg-white/[0.22]" />
                            <div className="h-9 flex-1 bg-[#F2F0EA]/65" />
                            <div className="h-11 flex-1 bg-[#C2EAE0]" />
                        </div>
                    </div>

                    <div className="relative z-10 inline-block self-start rounded border border-white/[0.12] bg-[#141414] px-2 py-1 font-mono text-[9px] uppercase tracking-[0.12em] text-[#F5F5F5]/60">
                        SANDBOX VERIFIED
                    </div>
                </div>
            </div>
        </div>
    );
}
