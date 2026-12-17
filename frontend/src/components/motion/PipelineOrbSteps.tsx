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
 * Scroll-driven pipeline stepper inspired by 21st.dev/@systra-tools/components/taxiing-jet-steps,
 * adapted to ICA's domain using an autonomous glowing AST Agent Core gliding along an execution rail.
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
            className={`mx-auto max-w-6xl rounded-2xl border border-slate-400/15 bg-[#0E111A]/85 p-6 backdrop-blur-xl sm:p-8 ${className}`}
        >
            {/* Header */}
            <div className="mb-8 flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
                <div>
                    <div className="font-mono text-[11px] uppercase tracking-[0.16em] text-[#22D3EE]">
                        AUTONOMOUS EXECUTION RAIL
                    </div>
                    <h2 className="mt-2 font-display text-2xl font-medium tracking-tight text-[#EEF1FA] sm:text-4xl">
                        Four-Stage Kinetic Verification
                    </h2>
                </div>
                <div className="flex items-center gap-2 font-mono text-xs text-[#9BA3BC]">
                    <span className="h-2 w-2 rounded-full bg-[#34D399] shadow-[0_0_8px_#34D399]" />
                    <span>
                        Active Packet: Stage {steps[activeStep]?.step} / {steps[steps.length - 1]?.step}
                    </span>
                </div>
            </div>

            {/* Execution Rail + Autonomous Glowing AST Agent Packet (replaces aeroplane) */}
            <div className="relative mb-10 hidden px-8 py-6 md:block">
                {/* Base Execution Track */}
                <div className="relative h-1 w-full rounded-full bg-slate-800">
                    <motion.div
                        animate={{ width: `${progressPct}%` }}
                        transition={{ type: 'spring', stiffness: 180, damping: 26 }}
                        className="h-full rounded-full bg-gradient-to-r from-[#6366F1] via-[#22D3EE] to-[#34D399]"
                    />

                    {/* Gliding AST Code Packet Drone */}
                    <motion.div
                        aria-hidden="true"
                        animate={{
                            left: `${progressPct}%`,
                            y: isLaunchReady ? -10 : 0,
                            scale: isLaunchReady ? 1.15 : 1,
                        }}
                        transition={{ type: 'spring', stiffness: 160, damping: 20 }}
                        className="pointer-events-none absolute top-1/2 z-20 -translate-x-1/2 -translate-y-1/2"
                    >
                        <div className="relative flex h-11 w-11 items-center justify-center">
                            {/* Outer spinning energy halo */}
                            <motion.span
                                animate={{ rotate: 360 }}
                                transition={{ duration: 5, repeat: Infinity, ease: 'linear' }}
                                className="absolute inset-0 rounded-full border border-dashed border-[#22D3EE]/70"
                            />
                            {/* Trailing spectral plasma beam */}
                            <span className="absolute right-full mr-1 h-0.5 w-10 bg-gradient-to-r from-transparent to-[#22D3EE]" />
                            {/* Faceted Diamond Agent Core */}
                            <svg
                                viewBox="0 0 36 36"
                                className="h-8 w-8 drop-shadow-[0_0_14px_rgba(34,211,238,0.85)]"
                            >
                                <defs>
                                    <linearGradient id="ica-packet-grad" x1="0" y1="0" x2="1" y2="1">
                                        <stop offset="0%" stopColor="#6366F1" />
                                        <stop offset="55%" stopColor="#22D3EE" />
                                        <stop offset="100%" stopColor="#34D399" />
                                    </linearGradient>
                                </defs>
                                <polygon
                                    points="18,3 31,18 18,33 5,18"
                                    fill="#090B12"
                                    stroke="url(#ica-packet-grad)"
                                    strokeWidth="2.2"
                                />
                                <polygon
                                    points="18,9 25,18 18,27 11,18"
                                    fill="url(#ica-packet-grad)"
                                    opacity="0.9"
                                />
                                <circle cx="18" cy="18" r="2.5" fill="#EEF1FA" />
                            </svg>
                        </div>
                    </motion.div>
                </div>
            </div>

            {/* Interactive Step Waypoint Cards */}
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
                            className={`group relative flex flex-col justify-between rounded-xl border p-4 text-left transition-all ${
                                isActive
                                    ? 'border-[#22D3EE]/70 bg-[#151A28] shadow-[0_0_30px_rgba(34,211,238,0.14)]'
                                    : isPassed
                                      ? 'border-[#34D399]/35 bg-[#0B0F1A]'
                                      : 'border-slate-400/15 bg-[#090B12] hover:border-[#6366F1]/50'
                            }`}
                        >
                            <div>
                                <div className="flex items-center justify-between">
                                    <span
                                        className={`inline-flex h-8 w-8 items-center justify-center rounded-lg border font-mono text-xs font-semibold ${
                                            isActive
                                                ? 'border-[#22D3EE] bg-[#22D3EE]/15 text-[#22D3EE]'
                                                : isPassed
                                                  ? 'border-[#34D399]/50 bg-[#34D399]/10 text-[#34D399]'
                                                  : 'border-slate-400/15 bg-[#0E111A] text-[#9BA3BC]'
                                        }`}
                                    >
                                        <Icon className="h-4 w-4" />
                                    </span>
                                    <span className="font-mono text-xs font-bold text-[#666F8D]">
                                        {item.step}
                                    </span>
                                </div>

                                <h3 className="mt-4 font-display text-base font-medium text-[#EEF1FA]">
                                    {item.title}
                                </h3>
                                <p className="mt-1.5 text-xs leading-relaxed text-[#9BA3BC]">
                                    {item.subtitle}
                                </p>
                            </div>

                            <div className="mt-4 space-y-2 border-t border-slate-400/10 pt-3">
                                <div className="truncate rounded bg-[#05060B] px-2 py-1 font-mono text-[10px] text-[#22D3EE]">
                                    $ {item.command}
                                </div>
                                <div className="font-mono text-[10px] uppercase tracking-wider text-[#34D399]">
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
