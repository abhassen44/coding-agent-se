'use client';

import React, { useRef } from 'react';
import { motion, useScroll, useTransform } from 'motion/react';

interface RevealBeat {
    eyebrow: string;
    headline: string;
    caption: string;
}

interface ScrollGradientRevealProps {
    beats?: RevealBeat[];
}

const DEFAULT_BEATS: RevealBeat[] = [
    {
        eyebrow: '01 // LOCAL RAG SYNTHESIS',
        headline: 'Every symbol mapped before a single token generates.',
        caption: 'Tree-sitter AST boundaries preserve whole functions and types so context never fractures mid-logic.',
    },
    {
        eyebrow: '02 // ADAPTIVE MULTI-MODEL ROUTING',
        headline: 'Switch across 13 free inference engines without vendor lock-in.',
        caption: 'Gemini Flash, Gemma 4, Groq Qwen 3.8, OpenRouter, and local Ollama weights unified behind streaming SSE.',
    },
    {
        eyebrow: '03 // CONTAINERIZED PROOF',
        headline: 'Changes compile, execute, and verify inside ephemeral Docker.',
        caption: 'Real XTerm sessions and token-scoped proxy previews turn generated diffs into tested software.',
    },
];

function RevealBeatItem({
    beat,
    index,
    total,
    progress,
}: {
    beat: RevealBeat;
    index: number;
    total: number;
    progress: ReturnType<typeof useScroll>['scrollYProgress'];
}) {
    const start = index / total;
    const peakStart = start + 0.08;
    const peakEnd = (index + 1) / total - 0.08;
    const end = (index + 1) / total;

    const opacity = useTransform(
        progress,
        [Math.max(0, start), Math.min(1, peakStart), Math.max(peakStart, peakEnd), Math.min(1, end)],
        index === 0
            ? [1, 1, 1, 0]
            : index === total - 1
              ? [0, 1, 1, 1]
              : [0, 1, 1, 0]
    );
    const y = useTransform(
        progress,
        [Math.max(0, start), Math.min(1, peakStart), Math.min(1, end)],
        index === 0 ? [0, 0, -20] : [24, 0, index === total - 1 ? 0 : -20]
    );

    return (
        <motion.div
            style={{ opacity, y }}
            className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center px-6 pt-14 text-center"
        >
            <span className="mb-4 inline-flex items-center gap-2 rounded-[6px] border border-white/10 bg-[#141414] px-3 py-1 font-mono text-[10px] uppercase tracking-[0.14em] text-[#F5F5F5]/65">
                <span className="h-1.5 w-1.5 rounded-full bg-[#C2EAE0]" />
                {beat.eyebrow}
            </span>
            <h2 className="max-w-4xl font-display text-3xl font-normal leading-[0.98] tracking-[-0.015em] text-[#F5F5F5] sm:text-5xl lg:text-[54px]">
                {beat.headline}
            </h2>
            <p className="mt-5 max-w-2xl text-sm leading-relaxed text-[#F5F5F5]/55 sm:text-base">
                {beat.caption}
            </p>
        </motion.div>
    );
}

/**
 * Monochrome Akai-aligned pinned scroll reveal with subtle pale-mint horizon glow & grain.
 */
export function ScrollGradientReveal({ beats = DEFAULT_BEATS }: ScrollGradientRevealProps) {
    const containerRef = useRef<HTMLDivElement>(null);
    const { scrollYProgress } = useScroll({
        target: containerRef,
        offset: ['start start', 'end end'],
    });

    const hillY = useTransform(scrollYProgress, [0, 0.55, 1], ['70%', '28%', '0%']);
    const glowOpacity = useTransform(scrollYProgress, [0, 0.4, 1], [0.35, 0.7, 0.9]);

    return (
        <section
            ref={containerRef}
            aria-label="Scroll architecture reveal"
            className="relative h-[195vh] w-full bg-transparent"
        >
            <div className="sticky top-0 flex h-screen w-full items-center justify-center overflow-hidden border-y border-white/[0.06] bg-[#090802]">
                <motion.div
                    aria-hidden="true"
                    style={{ y: hillY, opacity: glowOpacity }}
                    className="pointer-events-none absolute inset-x-[-20%] -bottom-[38%] h-[82vh] rounded-[100%] blur-3xl"
                >
                    <div className="h-full w-full rounded-[100%] bg-[radial-gradient(ellipse_at_50%_20%,rgba(194,234,224,0.12)_0%,rgba(245,245,245,0.05)_42%,transparent_76%)]" />
                </motion.div>

                <div
                    aria-hidden="true"
                    className="film-grain-overlay pointer-events-none absolute inset-0 opacity-60"
                />

                <div className="relative z-10 h-full w-full max-w-5xl">
                    {beats.map((beat, idx) => (
                        <RevealBeatItem
                            key={beat.eyebrow}
                            beat={beat}
                            index={idx}
                            total={beats.length}
                            progress={scrollYProgress}
                        />
                    ))}
                </div>

                <div className="pointer-events-none absolute right-6 bottom-8 left-6 z-20 mx-auto max-w-sm">
                    <div className="h-px w-full overflow-hidden bg-white/10">
                        <motion.div
                            style={{ scaleX: scrollYProgress, transformOrigin: '0% 50%' }}
                            className="h-full w-full bg-[#C2EAE0]"
                        />
                    </div>
                </div>
            </div>
        </section>
    );
}
