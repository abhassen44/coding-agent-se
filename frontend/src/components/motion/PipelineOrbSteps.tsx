'use client';

import React, { useRef, useState } from 'react';
import { motion, useMotionValueEvent, useScroll } from 'motion/react';
import { Cpu, Database, FolderGit2, ShieldCheck } from 'lucide-react';

export interface PipelineStepItem {
    step: string;
    title: string;
    subtitle: string;
    command: string;
    telemetry: string;
}

const DEFAULT_STEPS: PipelineStepItem[] = [
    {
        step: '01',
        title: 'Ingest & AST Parse',
        subtitle: 'Clones repository trees and splits source files along syntax boundaries without shredding functions.',
        command: 'ica ingest --repo ./project --ast tree-sitter',
        telemetry: 'Tree-sitter + Chunk Manifest',
    },
    {
        step: '02',
        title: 'Vector RAG Retrieval',
        subtitle: 'Queries local PGVector / semantic embeddings to assemble high-signal context lines with exact citations.',
        command: 'ica rag query --top-k 6 --threshold 0.85',
        telemetry: 'Cosine >= 0.85 · Cited Lines',
    },
    {
        step: '03',
        title: 'Multi-Model Agent Synthesis',
        subtitle: 'Routes reasoning across free Gemini, Gemma, Groq, OpenRouter, or Ollama weights with live tool approval.',
        command: 'agent.stream(provider="gemini", tools=["patch_file"])',
        telemetry: '13 Free Providers · SSE',
    },
    {
        step: '04',
        title: 'Docker Sandbox Deploy',
        subtitle: 'Executes patches inside seccomp-hardened containers with XTerm streaming and token-scoped proxy preview.',
        command: 'docker exec ica-sandbox pytest && vite --port 3000',
        telemetry: 'Seccomp Isolated · Ready',
    },
];

const STEP_ICONS = [FolderGit2, Database, Cpu, ShieldCheck];

/**
 * Monochrome scroll-driven verification stepper aligned with Akai dark obsidian (#0F0F0F + #C2EAE0).
 */
export function PipelineOrbSteps({
    steps = DEFAULT_STEPS,
    className = '',
}: {
    steps?: PipelineStepItem[];
    className?: string;
}) {
    const sectionRef = useRef<HTMLDivElement>(null);
    const [activeStep, setActiveStep] = useState(0);
    const [manualOverride, setManualOverride] = useState(false);

    const { scrollYProgress } = useScroll({
        target: sectionRef,
        offset: ['start 75%', 'end 45%'],
    });

    useMotionValueEvent(scrollYProgress, 'change', (latest) => {
        if (manualOverride) return;
        const idx = Math.min(steps.length - 1, Math.max(0, Math.floor(latest * steps.length)));
        setActiveStep(idx);
    });

    const handleSelectStep = (idx: number) => {
        setManualOverride(true);
        setActiveStep(idx);
    };

    const progressPct = (activeStep / Math.max(1, steps.length - 1)) * 100;
    const isLaunchReady = activeStep === steps.length - 1;

    return (
        <div
            ref={sectionRef}
            className={`relative mx-auto max-w-6xl rounded-[8px] border border-white/[0.08] bg-[#0F0F0F] p-6 sm:p-8 ${className}`}
        >
            <div className="mb-8 flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
                <div>
                    <div className="font-mono text-[11px] uppercase tracking-[0.14em] text-[#F5F5F5]/40">
                        AUTONOMOUS EXECUTION RAIL
                    </div>
                    <h2 className="mt-2 font-display text-2xl font-normal tracking-[-0.01em] text-[#F5F5F5] sm:text-4xl">
                        Four-Stage Deterministic Verification
                    </h2>
                </div>
                <div className="flex items-center gap-2 font-mono text-xs text-[#F5F5F5]/60">
                    <span className="h-1.5 w-1.5 rounded-full bg-[#2CE890]" />
                    <span>
                        Stage {steps[activeStep]?.step} / {steps[steps.length - 1]?.step}
                    </span>
                </div>
            </div>

            <div className="relative mb-10 hidden px-8 py-5 md:block">
                <div className="relative h-px w-full bg-white/15">
                    <motion.div
                        animate={{ width: `${progressPct}%` }}
                        transition={{ type: 'spring', stiffness: 180, damping: 26 }}
                        className="h-full bg-[#C2EAE0]"
                    />

                    <motion.div
                        aria-hidden="true"
                        animate={{
                            left: `${progressPct}%`,
                            scale: isLaunchReady ? 1.15 : 1,
                        }}
                        transition={{ type: 'spring', stiffness: 160, damping: 22 }}
                        className="pointer-events-none absolute top-1/2 z-20 -translate-x-1/2 -translate-y-1/2"
                    >
                        <div className="flex h-6 w-6 items-center justify-center rounded-full border border-[#C2EAE0] bg-[#090802]">
                            <span className="h-2 w-2 rounded-full bg-[#C2EAE0]" />
                        </div>
                    </motion.div>
                </div>
            </div>

            <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-4">
                {steps.map((item, idx) => {
                    const isActive = idx === activeStep;
                    const isPassed = idx < activeStep;
                    const Icon = STEP_ICONS[idx % STEP_ICONS.length];

                    return (
                        <button
                            key={item.step}
                            type="button"
                            onClick={() => handleSelectStep(idx)}
                            className={`group relative flex flex-col justify-between rounded-[8px] border p-4 text-left transition-colors ${
                                isActive
                                    ? 'border-[#C2EAE0]/45 bg-[#141414]'
                                    : isPassed
                                      ? 'border-white/15 bg-[#0B0B0B]'
                                      : 'border-white/[0.06] bg-[#090802] hover:border-white/20'
                            }`}
                        >
                            <div>
                                <div className="flex items-center justify-between">
                                    <span
                                        className={`inline-flex h-8 w-8 items-center justify-center rounded-[6px] border font-mono text-xs ${
                                            isActive
                                                ? 'border-[#C2EAE0]/50 bg-[#C2EAE0]/12 text-[#C2EAE0]'
                                                : isPassed
                                                  ? 'border-[#2CE890]/40 bg-[#2CE890]/10 text-[#2CE890]'
                                                  : 'border-white/10 bg-[#141414] text-[#F5F5F5]/60'
                                        }`}
                                    >
                                        <Icon className="h-4 w-4" />
                                    </span>
                                    <span className="font-mono text-xs text-[#F5F5F5]/40">
                                        {item.step}
                                    </span>
                                </div>

                                <h3 className="mt-4 font-display text-base font-normal text-[#F5F5F5]">
                                    {item.title}
                                </h3>
                                <p className="mt-1.5 text-xs leading-relaxed text-[#F5F5F5]/55">
                                    {item.subtitle}
                                </p>
                            </div>

                            <div className="mt-4 space-y-2 border-t border-white/[0.06] pt-3">
                                <div className="truncate rounded-[4px] bg-[#090802] px-2 py-1 font-mono text-[10px] text-[#C2EAE0]">
                                    $ {item.command}
                                </div>
                                <div className="font-mono text-[10px] uppercase tracking-wider text-[#F5F5F5]/45">
                                    {item.telemetry}
                                </div>
                            </div>
                        </button>
                    );
                })}
            </div>
        </div>
    );
}
