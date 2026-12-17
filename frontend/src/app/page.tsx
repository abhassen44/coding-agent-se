"use client";

import React, { useState } from "react";
import Link from "next/link";
import { AnimatePresence, motion } from "motion/react";
import { ChevronDown, Github, Terminal } from "lucide-react";
import AsteroidBeltPlanet from "@/components/ui/asteroid-belt-planet";
import {
    CardDealGrid,
    DarkGradientBg,
    DealCardItem,
    DotNavDock,
    DotSection,
    ScrollGradientReveal,
    StatusBarPill,
} from "@/components/motion";

const HOW_IT_WORKS_STEPS = [
    {
        step: "01",
        tag: "01 / INGEST",
        title: "Index Abstract Syntax Trees",
        description:
            "Connect any Git repository or upload source archives. ICA builds a function-accurate syntax graph and pgvector index without splitting logic mid-block.",
        stageLabel: "STAGE: SYMBOL_GRAPH_BUILD",
        stageMetric: "NODES: 14,820",
        codeLines: [
            "pub fn build_ast_graph(repo: &Repository) -> Result<SymbolGraph> {",
            "    let files = repo.scan_tracked_sources()?;",
            "    let mut graph = SymbolGraph::with_capacity(files.len());",
            "    for unit in files.par_iter() {",
            "        graph.insert_edges(tree_sitter::parse(unit)?);",
            "    }",
            "    Ok(graph.freeze())",
            "}",
        ],
        statusText: "✓ 1,284 files indexed in 380ms",
    },
    {
        step: "02",
        tag: "02 / PLAN",
        title: "Deterministic Multi-File Reasoning",
        description:
            "Traverse exact upstream and downstream callers before synthesizing a token. Review cited snippets and multi-provider diffs side by side.",
        stageLabel: "STAGE: CONTEXT_ASSEMBLY",
        stageMetric: "CITATIONS: 9 VERIFIED",
        codeLines: [
            "// Grounded across auth_service.py + workspace.py",
            "SELECT path, start_line, 1 - (embedding <=> $1) AS score",
            "FROM file_chunks",
            "WHERE repository_id = $2",
            "ORDER BY score DESC LIMIT 6;",
            "-- Routed to Gemini 3.8 Flash · Fallback: Groq Qwen",
            "-- Patch verified against workspace tool schema",
        ],
        statusText: "✓ Zero hallucinated imports across 9 callers",
    },
    {
        step: "03",
        tag: "03 / EXECUTE",
        title: "Sandboxed Container Verification",
        description:
            "Every code edit compiles and runs inside a seccomp-hardened Docker workspace with XTerm PTY access and a token-scoped iframe preview proxy.",
        stageLabel: "STAGE: CONTAINER_VERIFY",
        stageMetric: "EXIT: 0",
        codeLines: [
            "$ docker exec ica_ws_24 npm run lint && vitest run",
            "✓ tsc --noEmit ......................... 0 errors",
            "✓ eslint ............................... 0 warnings",
            "✓ 22/22 workspace state assertions passed",
            "✓ preview proxy active on 127.0.0.1:3000",
        ],
        statusText: "✓ All assertions passed · Ready to commit",
    },
];

const PROVIDERS = [
    {
        name: "Gemini 3.8 Flash",
        spec: "1M CONTEXT · DEFAULT",
        detail: "Primary low-latency reasoning model for AST synthesis and structured tool use.",
    },
    {
        name: "Gemma 4",
        spec: "OPEN WEIGHTS · FAST",
        detail: "Balanced open-weight endpoint for rapid repository triage and symbol search.",
    },
    {
        name: "Groq Qwen 3.8",
        spec: "800 TOK/S · FREE TIER",
        detail: "Ultra-fast streaming inference ideal for multi-step workspace debugging loops.",
    },
    {
        name: "OpenRouter Auto",
        spec: "MULTI-MODEL ROUTER",
        detail: "Unified routing across free cloud models with automatic provider failover.",
    },
    {
        name: "Ollama Local",
        spec: "127.0.0.1:11434",
        detail: "100% offline local inference for private codebases that never touch cloud APIs.",
    },
];

const WORKFLOW_ITEMS = [
    {
        title: "Cross-Repo API Migration",
        description:
            "Locate every deprecated symbol call across modules, draft typed adapter patches, and validate compilation inside an isolated container.",
        href: "/workspace",
        prompt: "Migrate legacy auth token checks to versioned refresh tokens across workspace routes.",
        steps: [
            "Indexed 184 files · Found 14 symbol call sites",
            "Applied AST-safe patches across 6 modules",
            "Executed pytest & tsc inside sandbox (exit 0)",
        ],
    },
    {
        title: "RAG Grounded Code Audit",
        description:
            "Query semantic pgvector chunks across indexed repositories with exact line citations before inspecting live source inside the IDE.",
        href: "/repository",
        prompt: "Trace where workspace container quotas and rate limits are enforced.",
        steps: [
            "Matched rate_limit.py:37 + workspace_service.py:192",
            "Verified 1-click transition from /repository to /workspace/[id]",
            "Preserved open editor tabs across navigation",
        ],
    },
    {
        title: "Automated Test Repair",
        description:
            "Stream Copilot agent runs directly inside Docker, observe shell tool cards in real time, and verify zero-regression diffs.",
        href: "/execute",
        prompt: "Run failing workspace state transitions and fix panel resize clamping.",
        steps: [
            "Detected iframe pointer capture during drag resize",
            "Injected drag shield overlay + ResizeObserver bounds",
            "22/22 unit tests verified green",
        ],
    },
];

const CAPABILITY_CARDS: DealCardItem[] = [
    {
        badge: "01 // AST RAG",
        metric: "14,820 nodes",
        title: "Vector AST Indexing",
        description:
            "Parses repositories along tree-sitter function and module boundaries with sub-second cosine recall.",
        footerTag: "Tree-sitter + PGVector",
        href: "/repository",
        accent: "indigo",
    },
    {
        badge: "02 // ROUTER",
        metric: "13 Models",
        title: "Multi-Model Free Routing",
        description:
            "Switches dynamically across Gemini 3.8 Flash, Gemma 4, Groq Qwen, OpenRouter, and Ollama over SSE.",
        footerTag: "Adaptive SSE Router",
        href: "/chat",
        accent: "cyan",
    },
    {
        badge: "03 // EXECUTE",
        metric: "Seccomp",
        title: "Sandboxed Runner",
        description:
            "Compiles Python, TypeScript, C++, and Java snippets cleanly inside ephemeral resource-capped containers.",
        footerTag: "Exit-Code Diagnostics",
        href: "/execute",
        accent: "emerald",
    },
    {
        badge: "04 // IDE",
        metric: "Zero-Leak",
        title: "Docker Live Workspace",
        description:
            "Monaco code editor, split live proxy preview, WebSocket XTerm PTY, and repo-aware Copilot agent.",
        footerTag: "ContainerFS + PTY",
        href: "/workspace",
        accent: "indigo",
    },
];

const DOCK_SECTIONS: DotSection[] = [
    { id: "hero", label: "Stippled Planet Hero" },
    { id: "reveal", label: "Architecture Reveal" },
    { id: "how-it-works", label: "How It Works" },
    { id: "models", label: "Bring Your Own Model" },
    { id: "workflows", label: "AST Workflows" },
    { id: "capabilities", label: "Capabilities" },
    { id: "cta", label: "Launch Studio" },
];

export default function LandingPage() {
    const [activeHowStep, setActiveHowStep] = useState(0);
    const [activeProviderIdx, setActiveProviderIdx] = useState(0);
    const [activeWorkflowIdx, setActiveWorkflowIdx] = useState(0);

    const currentHow = HOW_IT_WORKS_STEPS[activeHowStep];
    const currentWorkflow = WORKFLOW_ITEMS[activeWorkflowIdx];

    return (
        <DarkGradientBg className="min-h-screen bg-[#090802] text-[#F5F5F5]">
            <DotNavDock sections={DOCK_SECTIONS} />

            {/* 1. Monochrome Stippled Asteroid Belt Hero (#000000 stage) */}
            <div id="hero" className="relative bg-[#000000]">
                <AsteroidBeltPlanet
                    height="min(calc(100svh - 69px), 840px)"
                    params={{
                        ink: "#f2f0ea",
                        background: "#000000",
                        center: [0.66, 0.47],
                        size: 0.94,
                        stipple: "dither",
                        levels: 4,
                        stars: 1,
                        grain: 1,
                    }}
                    interactive
                    shatter
                    reform={9000}
                    aria-label="Interactive monochrome stippled asteroid belt planet around a cratered world"
                >
                    {/* Corner 8px Mono HUD Coordinates (Akai signature) */}
                    <div className="pointer-events-none hidden sm:block">
                        <span className="absolute top-6 left-10 font-mono text-[8px] uppercase tracking-[0.16em] text-white/45">
                            AST GRAPH ENGINE // ICA OS
                        </span>
                        <span className="absolute top-6 right-10 font-mono text-[8px] uppercase tracking-[0.16em] text-white/45">
                            NODE 01 / 04 · DRAG ROCKS · FLING BELT
                        </span>
                        <span className="absolute right-10 bottom-6 font-mono text-[8px] uppercase tracking-[0.16em] text-white/45">
                            SEC-ISOLATED · MONOCHROME STIPPLE
                        </span>
                    </div>

                    {/* Foreground Editorial Overlay (vertically level with planet center) */}
                    <div className="pointer-events-none flex h-full w-full items-center">
                        <div className="mx-auto w-full max-w-[1440px] px-6 pt-6 pb-10 sm:px-10 sm:pt-4 sm:pb-14">
                            <p
                                data-shatter
                                className="w-fit font-mono text-[11px] uppercase tracking-[0.2em] text-[#F5F5F5]/45"
                            >
                                INTELLIGENT CODING AGENT
                            </p>
                            <h1
                                data-shatter
                                className="mt-4 w-fit max-w-[17ch] font-display text-4xl font-normal leading-[0.95] tracking-[-0.015em] text-[#F5F5F5] sm:text-5xl lg:text-[54px]"
                            >
                                Deterministic code intelligence at repository scale.
                            </h1>
                            <p className="mt-5 max-w-[460px] text-sm leading-relaxed text-[#F5F5F5]/55 sm:text-base">
                                Parse codebases into live syntax graphs, route across 13 free models, and verify every patch inside isolated Docker containers.
                            </p>

                            <div className="pointer-events-auto mt-7 flex flex-wrap items-center gap-5">
                                <Link
                                    href="/workspace"
                                    className="inline-flex h-10 items-center justify-center rounded-[6px] bg-[#C2EAE0] px-5 text-sm font-medium tracking-[-0.01em] text-[#090802] transition-colors hover:bg-[#D6F3EB]"
                                >
                                    Launch Studio
                                </Link>
                                <Link
                                    href="/dashboard"
                                    className="inline-flex items-center gap-1.5 text-sm font-medium text-[#F5F5F5] transition-colors hover:text-[#C2EAE0]"
                                >
                                    <span>Explore command hub →</span>
                                </Link>
                            </div>

                            <div className="pointer-events-auto mt-6">
                                <StatusBarPill
                                    label="14,820 AST NODES INDEXED · DOCKER READY"
                                    detail="Grab & throw a rock at headline text"
                                    status="online"
                                />
                            </div>
                        </div>
                    </div>
                </AsteroidBeltPlanet>
            </div>

            {/* 2. Pinned Editorial Scroll Reveal */}
            <div id="reveal">
                <ScrollGradientReveal />
            </div>

            {/* 3. How It Works (Akai 3-step split timeline + dark product stage) */}
            <section id="how-it-works" className="border-t border-white/[0.06] px-6 py-24 sm:px-10 sm:py-32">
                <div className="mx-auto max-w-[1280px]">
                    <div className="mx-auto max-w-2xl text-center">
                        <div className="font-mono text-[11px] uppercase tracking-[0.14em] text-[#F5F5F5]/40">
                            HOW IT WORKS
                        </div>
                        <h2 className="mt-3 font-display text-3xl font-normal leading-[0.98] tracking-[-0.01em] text-[#F5F5F5] sm:text-5xl">
                            From raw repository to verified execution.
                        </h2>
                    </div>

                    <div className="mt-16 grid grid-cols-1 items-start gap-10 lg:grid-cols-12">
                        <div className="space-y-3 lg:col-span-5">
                            {HOW_IT_WORKS_STEPS.map((item, idx) => {
                                const isActive = idx === activeHowStep;
                                return (
                                    <button
                                        key={item.step}
                                        type="button"
                                        onClick={() => setActiveHowStep(idx)}
                                        className={`w-full rounded-[8px] border p-5 text-left transition-colors ${
                                            isActive
                                                ? "border-white/15 bg-[#f5f5f5]/[0.04]"
                                                : "border-white/[0.06] bg-transparent hover:border-white/15"
                                        }`}
                                    >
                                        <div className="flex items-center justify-between">
                                            <span
                                                className={`font-mono text-[11px] uppercase tracking-[0.12em] ${
                                                    isActive ? "text-[#C2EAE0]" : "text-[#F5F5F5]/35"
                                                }`}
                                            >
                                                {item.tag}
                                            </span>
                                            {isActive ? (
                                                <span className="h-1.5 w-1.5 rounded-full bg-[#C2EAE0]" />
                                            ) : null}
                                        </div>
                                        <h3 className="mt-2 font-display text-xl font-normal tracking-[-0.01em] text-[#F5F5F5]">
                                            {item.title}
                                        </h3>
                                        <p className="mt-2 text-sm leading-relaxed text-[#F5F5F5]/55">
                                            {item.description}
                                        </p>
                                    </button>
                                );
                            })}
                        </div>

                        <div className="rounded-[8px] border border-white/[0.08] bg-[#0F0F0F] p-5 sm:p-8 lg:col-span-7">
                            <AnimatePresence mode="wait">
                                <motion.div
                                    key={currentHow.step}
                                    initial={{ opacity: 0, y: 8 }}
                                    animate={{ opacity: 1, y: 0 }}
                                    exit={{ opacity: 0, y: -8 }}
                                    transition={{ duration: 0.22 }}
                                    className="overflow-hidden rounded-[8px] border border-white/[0.08] bg-[#0B0B0B]"
                                >
                                    <div className="flex items-center justify-between border-b border-white/[0.06] bg-[#0E0E0F] px-4 py-2.5">
                                        <div className="flex items-center gap-2">
                                            <span className="h-2 w-2 rounded-full bg-white/20" />
                                            <span className="h-2 w-2 rounded-full bg-white/20" />
                                            <span className="h-2 w-2 rounded-full bg-white/20" />
                                            <span className="ml-2 font-mono text-[11px] text-[#F5F5F5]/60">
                                                {currentHow.stageLabel}
                                            </span>
                                        </div>
                                        <span className="font-mono text-[10px] uppercase tracking-wider text-[#C2EAE0]">
                                            {currentHow.stageMetric}
                                        </span>
                                    </div>

                                    <div className="p-5 font-mono text-xs leading-relaxed text-[#F5F5F5]/85 sm:p-6">
                                        {currentHow.codeLines.map((line, i) => (
                                            <div key={i} className="flex gap-4">
                                                <span className="w-5 shrink-0 select-none text-right text-[#F5F5F5]/25">
                                                    {String(i + 1).padStart(2, "0")}
                                                </span>
                                                <span
                                                    className={
                                                        line.startsWith("✓")
                                                            ? "text-[#2CE890]"
                                                            : line.startsWith("//") || line.startsWith("--")
                                                              ? "text-[#F5F5F5]/45"
                                                              : "text-[#F5F5F5]/90"
                                                    }
                                                >
                                                    {line}
                                                </span>
                                            </div>
                                        ))}
                                    </div>

                                    <div className="flex items-center justify-between border-t border-white/[0.06] bg-[#090802] px-4 py-2.5 font-mono text-[11px]">
                                        <span className="text-[#2CE890]">{currentHow.statusText}</span>
                                        <span className="text-[#F5F5F5]/35">ZERO_COPY_AST</span>
                                    </div>
                                </motion.div>
                            </AnimatePresence>
                        </div>
                    </div>
                </div>
            </section>

            {/* 4. Bring Your Own Model (BYOM Matrix + Editorial Pillars) */}
            <section id="models" className="border-t border-white/[0.06] px-6 py-24 sm:px-10 sm:py-32">
                <div className="mx-auto grid max-w-[1280px] grid-cols-1 items-start gap-12 lg:grid-cols-12">
                    <div className="rounded-[8px] border border-white/[0.08] bg-[#0F0F0F] p-6 lg:col-span-6">
                        <div className="mb-4 flex items-center justify-between font-mono text-[10px] uppercase tracking-[0.14em] text-[#F5F5F5]/40">
                            <span>MODEL ROUTER // BYOM</span>
                            <span>{PROVIDERS.length} PROVIDERS</span>
                        </div>

                        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                            {PROVIDERS.map((provider, idx) => {
                                const active = idx === activeProviderIdx;
                                return (
                                    <button
                                        key={provider.name}
                                        type="button"
                                        onMouseEnter={() => setActiveProviderIdx(idx)}
                                        onClick={() => setActiveProviderIdx(idx)}
                                        className={`rounded-[6px] border p-4 text-left transition-colors ${
                                            idx === PROVIDERS.length - 1 ? "sm:col-span-2" : ""
                                        } ${
                                            active
                                                ? "border-[#C2EAE0]/50 bg-[#141414]"
                                                : "border-white/[0.08] bg-[#0B0B0B] hover:border-white/20"
                                        }`}
                                    >
                                        <div className="flex items-center justify-between">
                                            <span className="font-display text-sm font-medium text-[#F5F5F5]">
                                                {provider.name}
                                            </span>
                                            <span
                                                className={`h-1.5 w-1.5 rounded-full ${
                                                    active ? "bg-[#C2EAE0]" : "bg-white/20"
                                                }`}
                                            />
                                        </div>
                                        <div className="mt-1 font-mono text-[10px] uppercase tracking-wider text-[#F5F5F5]/40">
                                            {provider.spec}
                                        </div>
                                    </button>
                                );
                            })}
                        </div>

                        <div className="mt-4 rounded-[6px] border border-white/[0.06] bg-[#090802] px-4 py-3 text-xs leading-relaxed text-[#F5F5F5]/65">
                            <span className="font-mono text-[10px] uppercase tracking-wider text-[#C2EAE0]">
                                ACTIVE NODE · {PROVIDERS[activeProviderIdx].name}:{" "}
                            </span>
                            {PROVIDERS[activeProviderIdx].detail}
                        </div>
                    </div>

                    <div className="lg:col-span-6 lg:pl-4">
                        <div className="font-mono text-[11px] uppercase tracking-[0.14em] text-[#F5F5F5]/40">
                            BRING YOUR OWN MODEL
                        </div>
                        <h2 className="mt-3 font-display text-3xl font-normal leading-[0.98] tracking-[-0.01em] text-[#F5F5F5] sm:text-5xl">
                            Model-agnostic routing with zero lock-in.
                        </h2>

                        <div className="mt-10 space-y-8">
                            <div>
                                <h3 className="font-display text-xl font-normal text-[#F5F5F5]">
                                    Task-Aware Dispatch
                                </h3>
                                <p className="mt-2 text-sm leading-relaxed text-[#F5F5F5]/55">
                                    Switch seamlessly mid-session between Gemini 3.8 Flash, Gemma 4, Groq Qwen, and OpenRouter free inference without changing prompts or tools.
                                </p>
                            </div>
                            <div>
                                <h3 className="font-display text-xl font-normal text-[#F5F5F5]">
                                    Local Weights First
                                </h3>
                                <p className="mt-2 text-sm leading-relaxed text-[#F5F5F5]/55">
                                    Connect local Ollama endpoints on 127.0.0.1:11434 so proprietary source repositories remain completely inside your machine perimeter.
                                </p>
                            </div>
                            <div>
                                <h3 className="font-display text-xl font-normal text-[#F5F5F5]">
                                    Deterministic Fallbacks
                                </h3>
                                <p className="mt-2 text-sm leading-relaxed text-[#F5F5F5]/55">
                                    SSE streams fall back cleanly if a connection drops prior to first chunk, preserving conversation continuity and context attachments.
                                </p>
                            </div>
                        </div>
                    </div>
                </div>
            </section>

            {/* 5. Workflows Accordion + Live Agent Stage */}
            <section id="workflows" className="border-t border-white/[0.06] px-6 py-24 sm:px-10 sm:py-32">
                <div className="mx-auto max-w-[1280px]">
                    <div className="max-w-2xl">
                        <div className="font-mono text-[11px] uppercase tracking-[0.14em] text-[#F5F5F5]/40">
                            AUTONOMOUS WORKFLOWS
                        </div>
                        <h2 className="mt-3 font-display text-3xl font-normal leading-[0.98] tracking-[-0.01em] text-[#F5F5F5] sm:text-5xl">
                            Agent workflows grounded in syntax.
                        </h2>
                    </div>

                    <div className="mt-12 grid grid-cols-1 items-start gap-10 lg:grid-cols-12">
                        <div className="divide-y divide-white/[0.08] border-y border-white/[0.08] lg:col-span-5">
                            {WORKFLOW_ITEMS.map((wf, idx) => {
                                const open = idx === activeWorkflowIdx;
                                return (
                                    <div
                                        key={wf.title}
                                        className={`transition-colors ${open ? "bg-[#f5f5f5]/[0.03]" : ""}`}
                                    >
                                        <button
                                            type="button"
                                            onClick={() => setActiveWorkflowIdx(idx)}
                                            className="flex w-full items-center justify-between px-4 py-5 text-left"
                                        >
                                            <span
                                                className={`font-display text-xl font-normal tracking-[-0.01em] ${
                                                    open ? "text-[#F5F5F5]" : "text-[#F5F5F5]/50 hover:text-[#F5F5F5]"
                                                }`}
                                            >
                                                {wf.title}
                                            </span>
                                            <ChevronDown
                                                className={`h-4 w-4 text-[#F5F5F5]/50 transition-transform ${
                                                    open ? "rotate-180 text-[#C2EAE0]" : ""
                                                }`}
                                            />
                                        </button>

                                        {open ? (
                                            <div className="px-4 pb-5">
                                                <p className="text-sm leading-relaxed text-[#F5F5F5]/55">
                                                    {wf.description}
                                                </p>
                                                <Link
                                                    href={wf.href}
                                                    className="mt-3 inline-flex items-center text-sm font-medium text-[#C2EAE0] hover:opacity-80"
                                                >
                                                    Open workflow →
                                                </Link>
                                            </div>
                                        ) : null}
                                    </div>
                                );
                            })}
                        </div>

                        <div className="rounded-[8px] border border-white/[0.08] bg-[#0F0F0F] p-5 sm:p-7 lg:col-span-7">
                            <div className="rounded-[10px] border border-white/[0.08] bg-[#0E0E0F] p-5 shadow-[0_12px_28px_rgba(0,0,0,0.6)]">
                                <div className="flex items-center justify-between border-b border-white/[0.06] pb-3 font-mono text-[11px]">
                                    <span className="uppercase tracking-[0.12em] text-[#F5F5F5]/45">
                                        AGENT STAGE // COPILOT
                                    </span>
                                    <span className="inline-flex items-center gap-1.5 text-[#2CE890]">
                                        <span className="h-1.5 w-1.5 rounded-full bg-[#2CE890]" />
                                        SANDBOX READY
                                    </span>
                                </div>

                                <div className="mt-4 rounded-[6px] border border-white/[0.06] bg-[#141414] p-4">
                                    <div className="font-mono text-[10px] uppercase tracking-wider text-[#F5F5F5]/40">
                                        PROMPT
                                    </div>
                                    <p className="mt-1 font-mono text-xs text-[#F5F5F5]">
                                        {currentWorkflow.prompt}
                                    </p>
                                </div>

                                <div className="mt-4 space-y-2">
                                    {currentWorkflow.steps.map((s) => (
                                        <div
                                            key={s}
                                            className="flex items-center gap-3 rounded-[6px] border border-white/[0.06] bg-[#0B0B0B] px-3.5 py-2.5 font-mono text-xs text-[#F5F5F5]/80"
                                        >
                                            <span className="text-[#2CE890]">✓</span>
                                            <span>{s}</span>
                                        </div>
                                    ))}
                                </div>
                            </div>
                        </div>
                    </div>
                </div>
            </section>

            {/* 6. Capabilities Grid (Halftone Monochrome Cards) */}
            <section id="capabilities" className="border-t border-white/[0.06] px-6 py-24 sm:px-10 sm:py-32">
                <div className="mx-auto mb-14 max-w-6xl">
                    <div className="font-mono text-[11px] uppercase tracking-[0.14em] text-[#F5F5F5]/40">
                        CAPABILITIES
                    </div>
                    <h2 className="mt-3 font-display text-3xl font-normal leading-[0.98] tracking-[-0.01em] text-[#F5F5F5] sm:text-5xl">
                        Built for high-trust engineering teams.
                    </h2>
                </div>

                <CardDealGrid items={CAPABILITY_CARDS} />
            </section>

            {/* 7. Closing CTA & Minimal Monochrome Footer */}
            <section id="cta" className="border-t border-white/[0.06] px-6 pt-24 pb-16 sm:px-10">
                <div className="mx-auto max-w-[1120px] rounded-[12px] border border-white/[0.08] bg-[#0B0B0B] px-6 py-16 text-center sm:px-14 sm:py-20">
                    <div className="font-mono text-[11px] uppercase tracking-[0.16em] text-[#F5F5F5]/40">
                        READY TO DEPLOY
                    </div>
                    <h2 className="mx-auto mt-4 max-w-2xl font-display text-3xl font-normal leading-[0.96] tracking-[-0.015em] text-[#F5F5F5] sm:text-5xl lg:text-[56px]">
                        Start building with deterministic code intelligence.
                    </h2>
                    <p className="mx-auto mt-5 max-w-md text-sm leading-relaxed text-[#F5F5F5]/55">
                        Import any repository, query AST chunks locally, and ship verified diffs inside isolated Docker containers.
                    </p>

                    <div className="mt-8 flex flex-wrap items-center justify-center gap-4">
                        <Link
                            href="/workspace"
                            className="inline-flex h-10 items-center justify-center rounded-[6px] bg-[#C2EAE0] px-6 text-sm font-medium text-[#090802] transition-colors hover:bg-[#D6F3EB]"
                        >
                            Launch Studio
                        </Link>
                        <Link
                            href="/upload"
                            className="inline-flex h-10 items-center justify-center rounded-[6px] border border-white/15 bg-transparent px-5 text-sm font-medium text-[#F5F5F5] transition-colors hover:border-white/30"
                        >
                            Import Repository →
                        </Link>
                    </div>

                    <div className="mt-14 flex flex-wrap items-center justify-between gap-4 border-t border-white/[0.06] pt-5 font-mono text-[9px] uppercase tracking-[0.14em] text-[#F5F5F5]/35">
                        <span>RUNTIME: DOCKER SECCOMP · QUEUE: OPEN</span>
                        <span>MAPPED BY: ICA OS</span>
                    </div>
                </div>

                <footer className="mx-auto mt-16 max-w-[1280px] border-t border-white/[0.06] pt-10">
                    <div className="flex flex-col justify-between gap-8 sm:flex-row sm:items-end">
                        <div>
                            <div className="flex items-center gap-2 font-display text-lg font-medium tracking-tight text-[#F5F5F5]">
                                <Terminal className="h-4 w-4 text-[#C2EAE0]" />
                                <span>ICA</span>
                            </div>
                            <p className="mt-2 font-mono text-xs text-[#F5F5F5]/40">
                                Local-first AST Retrieval, Multi-Model Inference &amp; Docker Workspace IDE.
                            </p>
                        </div>

                        <div className="flex flex-wrap items-center gap-6 font-sans text-sm text-[#F5F5F5]/55">
                            <Link href="/dashboard" className="hover:text-[#C2EAE0]">
                                Command Hub
                            </Link>
                            <Link href="/repository" className="hover:text-[#C2EAE0]">
                                Repositories
                            </Link>
                            <Link href="/chat" className="hover:text-[#C2EAE0]">
                                AI Chat
                            </Link>
                            <Link href="/execute" className="hover:text-[#C2EAE0]">
                                Execute
                            </Link>
                            <Link href="/workspace" className="hover:text-[#C2EAE0]">
                                Workspace IDE
                            </Link>
                            <a
                                href="https://github.com"
                                target="_blank"
                                rel="noreferrer"
                                aria-label="GitHub"
                                className="flex h-8 w-8 items-center justify-center rounded-[6px] border border-white/10 bg-[#141414] text-[#F5F5F5]/65 transition-colors hover:border-white/25 hover:text-[#F5F5F5]"
                            >
                                <Github className="h-4 w-4" />
                            </a>
                        </div>
                    </div>

                    {/* Akai-inspired oversized monochrome stippled wordmark footer */}
                    <div
                        aria-hidden="true"
                        className="mt-12 overflow-hidden rounded-[8px] border border-white/[0.04] bg-[#090802] py-6 text-center dither-halftone-rich select-none"
                    >
                        <span className="font-display text-6xl font-medium tracking-[0.22em] text-[#F5F5F5]/15 sm:text-8xl">
                            ICA // OS
                        </span>
                    </div>
                </footer>
            </section>
        </DarkGradientBg>
    );
}
