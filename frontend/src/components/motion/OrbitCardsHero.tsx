'use client';

import React from 'react';
import { motion } from 'motion/react';
import { AnimatedTerminal, TerminalSequenceLine } from './AnimatedTerminal';
import { BorderBeam } from './BorderBeam';
import { Letter3DSwap } from './Letter3DSwap';
import { StatusBarPill } from './StatusBarPill';
import { TopologyCore3D } from '../three/TopologyCore3D';

export interface OrbitTile {
    title: string;
    metric: string;
    accent: string;
    positionClass: string;
}

const DEFAULT_ORBIT_TILES: OrbitTile[] = [
    {
        title: 'AST Graph Engine',
        metric: '99.2% Recall',
        accent: 'border-[#6366F1]/50 text-[#93C5FD]',
        positionClass: 'top-2 left-2',
    },
    {
        title: '13 Free Inference Models',
        metric: 'Gemini · Groq · Qwen',
        accent: 'border-[#22D3EE]/50 text-[#67E8F9]',
        positionClass: 'top-4 right-2',
    },
    {
        title: 'Seccomp Docker Sandboxes',
        metric: 'Isolated FS + Proxy',
        accent: 'border-[#34D399]/50 text-[#34D399]',
        positionClass: 'bottom-6 left-4',
    },
    {
        title: 'Live Copilot Patches',
        metric: '38ms Handoff',
        accent: 'border-[#818CF8]/50 text-[#C7D2FE]',
        positionClass: 'bottom-4 right-4',
    },
];

const HERO_TERMINAL_LINES: TerminalSequenceLine[] = [
    { text: '$ ica index --ast --vector-store ./repo', tone: 'command', delayMs: 400 },
    { text: '→ parsed 14,820 AST declarations via tree-sitter', tone: 'accent', delayMs: 650 },
    { text: '$ docker exec ica-sandbox-01 pytest --cov', tone: 'command', delayMs: 700 },
    { text: '✓ 42/42 tests passed · proxy live on :3000', tone: 'success', delayMs: 650 },
];

interface OrbitCardsHeroProps {
    primaryHref: string;
    primaryLabel: string;
    secondaryHref: string;
    secondaryLabel: string;
    orbitTiles?: OrbitTile[];
}

/**
 * Editorial blur-in Hero wrapped by a rotating 3D glass ring, drawing SVG connectors,
 * rotating status badge, live WebGL 3D topology core, and animated terminal.
 * Inspired by 21st.dev/@floodesign/components/orbit-cards-hero.
 */
export function OrbitCardsHero({
    primaryHref,
    primaryLabel,
    secondaryHref,
    secondaryLabel,
    orbitTiles = DEFAULT_ORBIT_TILES,
}: OrbitCardsHeroProps) {
    return (
        <section className="relative mx-auto grid max-w-7xl grid-cols-1 items-center gap-12 px-6 pt-16 pb-20 lg:grid-cols-12 lg:pt-24 lg:pb-24">
            {/* Left Copy Column with staggered blur-in entrance */}
            <div className="lg:col-span-6">
                <motion.div
                    initial={{ opacity: 0, filter: 'blur(8px)', y: 12 }}
                    animate={{ opacity: 1, filter: 'blur(0px)', y: 0 }}
                    transition={{ duration: 0.45, ease: [0.22, 1, 0.36, 1] }}
                >
                    <StatusBarPill
                        label="LOCAL-FIRST INTELLIGENT CODING AGENT"
                        detail="RAG + DOCKER"
                        status="online"
                    />
                </motion.div>

                <motion.h1
                    initial={{ opacity: 0, filter: 'blur(10px)', y: 18 }}
                    animate={{ opacity: 1, filter: 'blur(0px)', y: 0 }}
                    transition={{ duration: 0.55, delay: 0.08, ease: [0.22, 1, 0.36, 1] }}
                    className="mt-6 font-display text-5xl font-medium leading-[1.03] tracking-tight text-[#EEF1FA] sm:text-6xl lg:text-7xl"
                >
                    Code in Motion.
                    <br />
                    <span className="bg-gradient-to-r from-[#818CF8] via-[#22D3EE] to-[#34D399] bg-clip-text text-transparent">
                        Think in 3D.
                    </span>
                </motion.h1>

                <motion.div
                    initial={{ opacity: 0, filter: 'blur(6px)', y: 12 }}
                    animate={{ opacity: 1, filter: 'blur(0px)', y: 0 }}
                    transition={{ duration: 0.5, delay: 0.16 }}
                    className="mt-4 font-mono text-xs uppercase tracking-[0.16em] text-[#93C5FD]"
                >
                    <Letter3DSwap text="HOVER TO INSPECT // AUTONOMOUS RAG ENGINE" />
                </motion.div>

                <motion.p
                    initial={{ opacity: 0, filter: 'blur(8px)', y: 14 }}
                    animate={{ opacity: 1, filter: 'blur(0px)', y: 0 }}
                    transition={{ duration: 0.55, delay: 0.22 }}
                    className="mt-5 max-w-xl text-base leading-relaxed text-[#9BA3BC]"
                >
                    An autonomous engineering runtime combining local AST vector retrieval,
                    multi-model free inference routing, and ephemeral Docker workspaces with
                    live preview—zero cloud lock-in.
                </motion.p>

                <motion.div
                    initial={{ opacity: 0, y: 14 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{ duration: 0.5, delay: 0.3 }}
                    className="mt-8 flex flex-wrap items-center gap-4"
                >
                    <a
                        href={primaryHref}
                        className="relative inline-flex h-11 items-center gap-2 overflow-hidden rounded-lg bg-[#6366F1] px-6 font-mono text-xs font-semibold uppercase tracking-wider text-[#EEF1FA] shadow-[0_0_28px_rgba(99,102,241,0.45)] transition-transform hover:scale-[1.02] hover:bg-[#7C3AED]"
                    >
                        <BorderBeam durationSec={4} colorFrom="#22D3EE" colorTo="#EEF1FA" />
                        <span>{primaryLabel}</span>
                    </a>

                    <a
                        href={secondaryHref}
                        className="inline-flex h-11 items-center rounded-lg border border-slate-400/20 bg-[#0E111A]/85 px-6 font-mono text-xs font-medium text-[#EEF1FA] backdrop-blur-md transition-colors hover:border-[#22D3EE]/60 hover:text-[#67E8F9]"
                    >
                        {secondaryLabel}
                    </a>
                </motion.div>

                <motion.div
                    initial={{ opacity: 0, y: 12 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{ duration: 0.5, delay: 0.38 }}
                    className="mt-8 grid max-w-lg grid-cols-3 gap-3"
                >
                    <div className="rounded-lg border border-slate-400/15 bg-[#0E111A]/85 px-3.5 py-2.5">
                        <div className="font-mono text-[10px] uppercase tracking-wider text-[#666F8D]">
                            AST LATENCY
                        </div>
                        <div className="mt-1 font-mono text-base font-semibold text-[#22D3EE]">
                            14ms
                        </div>
                    </div>
                    <div className="rounded-lg border border-slate-400/15 bg-[#0E111A]/85 px-3.5 py-2.5">
                        <div className="font-mono text-[10px] uppercase tracking-wider text-[#666F8D]">
                            SANDBOX
                        </div>
                        <div className="mt-1 font-mono text-base font-semibold text-[#34D399]">
                            Docker
                        </div>
                    </div>
                    <div className="rounded-lg border border-slate-400/15 bg-[#0E111A]/85 px-3.5 py-2.5">
                        <div className="font-mono text-[10px] uppercase tracking-wider text-[#666F8D]">
                            PRIVACY
                        </div>
                        <div className="mt-1 font-mono text-base font-semibold text-[#93C5FD]">
                            100% Local
                        </div>
                    </div>
                </motion.div>
            </div>

            {/* Right 3D Orbital Ring + Interactive Topology Core + Terminal */}
            <div className="relative lg:col-span-6">
                <div className="relative mx-auto flex h-[380px] w-full max-w-[540px] items-center justify-center sm:h-[420px]">
                    {/* Animated SVG connector lines drawing in */}
                    <svg
                        aria-hidden="true"
                        viewBox="0 0 500 380"
                        className="pointer-events-none absolute inset-0 h-full w-full"
                    >
                        <motion.circle
                            cx="250"
                            cy="190"
                            r="152"
                            fill="none"
                            stroke="rgba(99, 102, 241, 0.25)"
                            strokeDasharray="4 6"
                            initial={{ pathLength: 0 }}
                            animate={{ pathLength: 1 }}
                            transition={{ duration: 1.4, ease: 'easeOut' }}
                        />
                        <motion.path
                            d="M 85 75 Q 170 130 250 190 M 415 80 Q 330 130 250 190 M 95 305 Q 170 250 250 190 M 405 300 Q 330 250 250 190"
                            fill="none"
                            stroke="rgba(34, 211, 238, 0.28)"
                            strokeWidth="1.2"
                            initial={{ pathLength: 0 }}
                            animate={{ pathLength: 1 }}
                            transition={{ duration: 1.2, delay: 0.35 }}
                        />
                    </svg>

                    {/* Rotating subtle orbital badge */}
                    <motion.div
                        aria-hidden="true"
                        animate={{ rotate: 360 }}
                        transition={{ duration: 28, repeat: Infinity, ease: 'linear' }}
                        className="pointer-events-none absolute h-[310px] w-[310px] rounded-full border border-slate-400/10"
                    >
                        <span className="absolute -top-1.5 left-1/2 h-3 w-3 -translate-x-1/2 rounded-full bg-[#22D3EE] shadow-[0_0_12px_#22D3EE]" />
                        <span className="absolute -bottom-1.5 left-1/2 h-2.5 w-2.5 -translate-x-1/2 rounded-full bg-[#34D399] shadow-[0_0_10px_#34D399]" />
                    </motion.div>

                    {/* Live 3D Physical Iridescent Topology Mesh */}
                    <div className="relative z-10 h-[270px] w-[270px] sm:h-[310px] sm:w-[310px]">
                        <TopologyCore3D />
                    </div>

                    {/* Floating curved glass orbital cards */}
                    {orbitTiles.map((tile, i) => (
                        <motion.div
                            key={tile.title}
                            initial={{ opacity: 0, scale: 0.85, filter: 'blur(6px)' }}
                            animate={{
                                opacity: 1,
                                scale: 1,
                                filter: 'blur(0px)',
                                y: [0, i % 2 === 0 ? -6 : 6, 0],
                            }}
                            transition={{
                                opacity: { duration: 0.45, delay: 0.25 + i * 0.1 },
                                scale: { duration: 0.45, delay: 0.25 + i * 0.1 },
                                y: { duration: 4.5 + i * 0.6, repeat: Infinity, ease: 'easeInOut' },
                            }}
                            className={`absolute z-20 hidden rounded-xl border bg-[#0E111A]/85 px-3.5 py-2.5 backdrop-blur-xl sm:block ${tile.accent} ${tile.positionClass}`}
                            style={{
                                boxShadow: '0 14px 36px rgba(0,0,0,0.6)',
                            }}
                        >
                            <div className="font-mono text-[10px] font-semibold uppercase tracking-wider">
                                {tile.title}
                            </div>
                            <div className="mt-0.5 font-mono text-xs text-[#EEF1FA]">
                                {tile.metric}
                            </div>
                        </motion.div>
                    ))}
                </div>

                {/* Anchored Animated CLI Terminal */}
                <AnimatedTerminal
                    lines={HERO_TERMINAL_LINES}
                    className="relative z-20 mx-auto -mt-4 max-w-[540px]"
                />
            </div>
        </section>
    );
}
