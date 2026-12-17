'use client';

import React from 'react';
import { motion } from 'motion/react';
import { BorderBeam } from './BorderBeam';

export interface StackCardData {
    index: string;
    label: string;
    title: string;
    description: string;
    metric: string;
}

const DEFAULT_STACK_CARDS: StackCardData[] = [
    {
        index: '01',
        label: 'SEMANTIC GRAPH',
        title: 'Tree-Sitter AST Chunker + Vector Store',
        description: 'Splits Python, TypeScript, Go, Rust, and Java modules along function and class definitions, linking definitions to cosine similarity results.',
        metric: '14,820 AST Nodes Indexed',
    },
    {
        index: '02',
        label: 'INFERENCE ROUTER',
        title: '13 Free Multi-Provider Models via SSE',
        description: 'Switch mid-session across Gemini 3.8 Flash, Gemma 4, Groq Qwen 3.8, OpenRouter auto-free, and local Ollama models with graceful fallbacks.',
        metric: '< 40ms First Chunk',
    },
    {
        index: '03',
        label: 'SPATIAL SANDBOX',
        title: 'Seccomp Docker IDE & Live Preview Proxy',
        description: 'Each repository boots inside a containerized sandbox featuring Monaco editing, live XTerm WebSocket PTY, and token-isolated preview iframes.',
        metric: 'Exit 0 Proof Gate',
    },
];

/**
 * Sticky vertical stacking card deck inspired by 21st.dev/danielpetho/stacking-cards.
 */
export function StackingCards({
    cards = DEFAULT_STACK_CARDS,
    className = '',
}: {
    cards?: StackCardData[];
    className?: string;
}) {
    return (
        <div className={`mx-auto max-w-4xl space-y-6 ${className}`}>
            {cards.map((card, i) => (
                <motion.div
                    key={card.index}
                    initial={{ opacity: 0, y: 24 }}
                    whileInView={{ opacity: 1, y: 0 }}
                    viewport={{ once: true, amount: 0.2 }}
                    transition={{ duration: 0.45, delay: i * 0.08 }}
                    className="sticky rounded-2xl border border-slate-400/15 bg-[#0E111A]/95 p-6 shadow-[0_20px_50px_rgba(0,0,0,0.65)] backdrop-blur-xl sm:p-8"
                    style={{ top: `${88 + i * 24}px` }}
                >
                    <BorderBeam active={i === 0} durationSec={7} />
                    <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
                        <div className="flex items-center gap-3">
                            <span className="flex h-8 w-8 items-center justify-center rounded-lg border border-[#6366F1]/40 bg-[#6366F1]/15 font-mono text-xs font-semibold text-[#93C5FD]">
                                {card.index}
                            </span>
                            <span className="font-mono text-[11px] uppercase tracking-[0.16em] text-[#22D3EE]">
                                {card.label}
                            </span>
                        </div>
                        <span className="rounded-full border border-[#34D399]/35 bg-[#34D399]/10 px-3 py-1 font-mono text-[11px] text-[#34D399]">
                            {card.metric}
                        </span>
                    </div>

                    <h3 className="mt-5 font-display text-2xl font-medium tracking-tight text-[#EEF1FA]">
                        {card.title}
                    </h3>
                    <p className="mt-2.5 max-w-2xl text-sm leading-relaxed text-[#9BA3BC]">
                        {card.description}
                    </p>
                </motion.div>
            ))}
        </div>
    );
}
