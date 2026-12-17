'use client';

import React from 'react';
import { motion } from 'motion/react';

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
 * Sticky editorial architecture card deck in Akai monochrome obsidian surfaces (#141414 + 1px hairline).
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
                    initial={{ opacity: 0, y: 20 }}
                    whileInView={{ opacity: 1, y: 0 }}
                    viewport={{ once: true, amount: 0.2 }}
                    transition={{ duration: 0.45, delay: i * 0.08 }}
                    className="sticky rounded-[8px] border border-white/[0.08] bg-[#141414] p-6 shadow-[0_20px_50px_rgba(0,0,0,0.75)] sm:p-8"
                    style={{ top: `${88 + i * 24}px` }}
                >
                    <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
                        <div className="flex items-center gap-3">
                            <span className="flex h-7 w-7 items-center justify-center rounded-[5px] border border-white/15 bg-[#0B0B0B] font-mono text-xs font-medium text-[#C2EAE0]">
                                {card.index}
                            </span>
                            <span className="font-mono text-[11px] uppercase tracking-[0.14em] text-[#F5F5F5]/45">
                                {card.label}
                            </span>
                        </div>
                        <span className="rounded-full border border-white/10 bg-white/[0.05] px-3 py-1 font-mono text-[11px] text-[#C2EAE0]">
                            {card.metric}
                        </span>
                    </div>

                    <h3 className="mt-5 font-display text-2xl font-normal tracking-[-0.01em] text-[#F5F5F5]">
                        {card.title}
                    </h3>
                    <p className="mt-2.5 max-w-2xl text-sm leading-relaxed text-[#F5F5F5]/55">
                        {card.description}
                    </p>
                </motion.div>
            ))}
        </div>
    );
}
