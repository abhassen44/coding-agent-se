"use client";

import React from "react";
import Link from "next/link";
import { ArrowRight, Github, ShieldCheck } from "lucide-react";
import {
    BorderBeam,
    CardDealGrid,
    CloudShaderBg,
    DarkGradientBg,
    DealCardItem,
    DotNavDock,
    DotSection,
    OrbitCardsHero,
    PipelineOrbSteps,
    ScrollGradientReveal,
    StackingCards,
} from "@/components/motion";

const DEAL_CAPABILITIES: DealCardItem[] = [
    {
        badge: "01 // AST RAG",
        metric: "14,820 nodes",
        title: "Vector AST Indexing",
        description:
            "Parses repositories into semantic syntax trees along function and module boundaries with sub-second cosine recall.",
        footerTag: "Tree-sitter + PGVector",
        accent: "indigo",
    },
    {
        badge: "02 // ROUTER",
        metric: "13 Models",
        title: "Multi-Model Free Routing",
        description:
            "Switches dynamically across Gemini 3.8 Flash, Gemma 4, Groq Qwen 3.8, OpenRouter Auto, and local Ollama over SSE.",
        footerTag: "Adaptive SSE Router",
        accent: "cyan",
    },
    {
        badge: "03 // SANDBOX",
        metric: "Seccomp",
        title: "Docker Live Sandbox",
        description:
            "Executes code, pytest suites, and full-stack dev servers inside isolated containers with XTerm streaming.",
        footerTag: "ContainerFS + PTY",
        accent: "emerald",
    },
    {
        badge: "04 // PREVIEW",
        metric: "Zero-Leak",
        title: "Token-Scoped Live Proxy",
        description:
            "Inspects running container web ports through sandboxed proxy iframes or local HMR without exposing host secrets.",
        footerTag: "Iframe Isolated",
        accent: "indigo",
    },
];

const DOCK_SECTIONS: DotSection[] = [
    { id: "hero", label: "3D Orbital Hero" },
    { id: "reveal", label: "Scroll Reveal" },
    { id: "capabilities", label: "Card Deal Capabilities" },
    { id: "architecture", label: "Architecture Deck" },
    { id: "pipeline", label: "AST Execution Rail" },
    { id: "cta", label: "Launch Studio" },
];

export default function LandingPage() {
    return (
        <DarkGradientBg className="min-h-screen text-[#EEF1FA]">
            {/* Ambient Cloud Shader Layer */}
            <div className="pointer-events-none fixed inset-0 z-0 opacity-65">
                <CloudShaderBg />
            </div>

            {/* Section Scroll Dots */}
            <DotNavDock sections={DOCK_SECTIONS} />

            {/* 1. 21st.dev Orbit Cards Hero + Interactive 3D Topology Mesh + Terminal */}
            <div id="hero" className="relative z-10">
                <OrbitCardsHero
                    primaryHref="/workspace"
                    primaryLabel="Launch Live Studio ->"
                    secondaryHref="/dashboard"
                    secondaryLabel="Explore Command Hub"
                />
            </div>

            {/* 2. 21st.dev Scroll Gradient Reveal (Pinned Hill Bloom + Film Grain) */}
            <div id="reveal" className="relative z-10">
                <ScrollGradientReveal />
            </div>

            {/* 3. 21st.dev Card Deal Grid (Scroll-Dealt 3D Perspective Capabilities) */}
            <section
                id="capabilities"
                className="relative z-10 px-6 py-24 sm:py-28"
            >
                <div className="mx-auto mb-14 max-w-6xl">
                    <div className="font-mono text-[11px] uppercase tracking-[0.16em] text-[#22D3EE]">
                        02 // CORE SUBSYSTEMS
                    </div>
                    <div className="mt-3 flex flex-col justify-between gap-4 lg:flex-row lg:items-end">
                        <h2 className="font-display text-3xl font-medium tracking-tight text-[#EEF1FA] sm:text-5xl">
                            Engineered for Deterministic Autonomy
                        </h2>
                        <p className="max-w-md text-sm text-[#9BA3BC]">
                            Each capability card deals cleanly into focus on scroll—connecting semantic retrieval directly to containerized verification.
                        </p>
                    </div>
                </div>

                <CardDealGrid items={DEAL_CAPABILITIES} />
            </section>

            {/* 4. 21st.dev Stacking Cards Architecture Deck */}
            <section
                id="architecture"
                className="relative z-10 border-y border-slate-400/10 bg-[#070A14]/70 px-6 py-24"
            >
                <div className="mx-auto mb-12 max-w-4xl text-center">
                    <div className="font-mono text-[11px] uppercase tracking-[0.16em] text-[#34D399]">
                        03 // DEEP STACK ARCHITECTURE
                    </div>
                    <h2 className="mt-2 font-display text-3xl font-medium tracking-tight text-[#EEF1FA] sm:text-4xl">
                        Scroll Through Every Layer
                    </h2>
                </div>
                <StackingCards />
            </section>

            {/* 5. Custom 21st.dev Pipeline Rail (AST Agent Core Drone, Zero Aeroplane) */}
            <section id="pipeline" className="relative z-10 px-6 py-24 sm:py-28">
                <PipelineOrbSteps />
            </section>

            {/* 6. Final Dark Glass CTA & Footer */}
            <section id="cta" className="relative z-10 px-6 pb-20">
                <div className="relative mx-auto max-w-5xl overflow-hidden rounded-2xl border border-slate-400/15 bg-[#0E111A]/90 p-8 text-center backdrop-blur-2xl sm:p-14">
                    <BorderBeam durationSec={6} colorFrom="#6366F1" colorTo="#22D3EE" />
                    <div className="mx-auto inline-flex items-center gap-2 rounded-full border border-[#34D399]/35 bg-[#34D399]/10 px-3 py-1 font-mono text-[11px] text-[#34D399]">
                        <ShieldCheck className="h-3.5 w-3.5" />
                        <span>LOCAL-FIRST · SECURE · READY FOR REPOSITORY IMPORT</span>
                    </div>

                    <h2 className="mt-5 font-display text-3xl font-medium tracking-tight text-[#EEF1FA] sm:text-5xl">
                        Ship verified patches inside a live 3D workspace.
                    </h2>
                    <p className="mx-auto mt-4 max-w-xl text-sm leading-relaxed text-[#9BA3BC] sm:text-base">
                        Clone a public repository, query semantic AST chunks across 13 free models, and test live inside isolated Docker containers.
                    </p>

                    <div className="mt-8 flex flex-wrap items-center justify-center gap-4">
                        <Link
                            href="/upload"
                            className="inline-flex h-11 items-center gap-2 rounded-lg bg-[#6366F1] px-6 font-mono text-xs font-semibold uppercase tracking-wider text-[#EEF1FA] shadow-[0_0_24px_rgba(99,102,241,0.45)] transition-colors hover:bg-[#7C3AED]"
                        >
                            <span>Ingest Repository</span>
                            <ArrowRight className="h-4 w-4" />
                        </Link>
                        <Link
                            href="/chat"
                            className="inline-flex h-11 items-center gap-2 rounded-lg border border-slate-400/20 bg-[#05060B]/85 px-6 font-mono text-xs font-medium text-[#EEF1FA] transition-colors hover:border-[#22D3EE]"
                        >
                            <span>Open RAG Chat</span>
                        </Link>
                    </div>
                </div>

                <footer className="mx-auto mt-12 flex max-w-7xl flex-col items-center justify-between gap-4 border-t border-slate-400/10 pt-8 font-mono text-xs text-[#666F8D] sm:flex-row">
                    <span>ICA // INTELLIGENT CODING AGENT · FRONTEND 2</span>
                    <div className="flex items-center gap-5">
                        <Link href="/dashboard" className="hover:text-[#9BA3BC]">
                            Command Hub
                        </Link>
                        <Link href="/repository" className="hover:text-[#9BA3BC]">
                            Repositories
                        </Link>
                        <Link href="/workspace" className="hover:text-[#9BA3BC]">
                            Workspaces
                        </Link>
                        <a
                            href="https://github.com"
                            target="_blank"
                            rel="noreferrer"
                            aria-label="GitHub"
                            className="hover:text-[#EEF1FA]"
                        >
                            <Github className="h-4 w-4" />
                        </a>
                    </div>
                </footer>
            </section>
        </DarkGradientBg>
    );
}
