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
        index === 0 ? [0, 0, -24] : [28, 0, index === total - 1 ? 0 : -24]
    );

    return (
        <motion.div
            style={{ opacity, y }}
            className="absolute inset-0 flex flex-col items-center justify-center px-6 text-center"
        >
            <span className="mb-4 inline-flex items-center gap-2 rounded-full border border-[#22D3EE]/30 bg-[#0E111A]/85 px-3.5 py-1 font-mono text-[11px] uppercase tracking-[0.16em] text-[#22D3EE] backdrop-blur-md">
                <span className="h-1.5 w-1.5 rounded-full bg-[#34D399]" />
                {beat.eyebrow}
            </span>
            <h2 className="max-w-4xl font-display text-3xl font-medium tracking-tight text-[#EEF1FA] sm:text-5xl lg:text-6xl">
                {beat.headline}
            </h2>
            <p className="mt-5 max-w-2xl text-sm leading-relaxed text-[#9BA3BC] sm:text-base">
                {beat.caption}
            </p>
        </motion.div>
    );
}

/**
 * Pinned scroll hill-gradient & film-grain reveal inspired by
 * 21st.dev/@cycloto/components/scroll-gradient-reveal.
 */
export function ScrollGradientReveal({ beats = DEFAULT_BEATS }: ScrollGradientRevealProps) {
    const containerRef = useRef<HTMLDivElement>(null);
    const { scrollYProgress } = useScroll({
        target: containerRef,
        offset: ['start start', 'end end'],
    });

    // Soft rising gradient hill & color bloom tied directly to scroll
    const hillY = useTransform(scrollYProgress, [0, 0.55, 1], ['72%', '24%', '-6%']);
    const hillScale = useTransform(scrollYProgress, [0, 1], [0.95, 1.25]);
    const glowOpacity = useTransform(scrollYProgress, [0, 0.4, 1], [0.35, 0.8, 0.95]);
    const afterBgOpacity = useTransform(scrollYProgress, [0.45, 0.95], [0, 1]);

    return (
        <section
            ref={containerRef}
            aria-label="Scroll architecture reveal"
            className="relative h-[220vh] w-full bg-[#05060B]"
        >
            <div className="sticky top-0 flex h-screen w-full items-center justify-center overflow-hidden border-y border-slate-400/10 bg-[#05060B]">
                {/* Rising luminous dark Indigo-Cyan gradient backdrop */}
                <motion.div
                    aria-hidden="true"
                    style={{ opacity: afterBgOpacity }}
                    className="pointer-events-none absolute inset-0 bg-[linear-gradient(180deg,#05060B_0%,#0B1024_52%,#111936_100%)]"
                />

                {/* Soft hill of blurred indigo/cyan light rising from below */}
                <motion.div
                    aria-hidden="true"
                    style={{ y: hillY, scale: hillScale, opacity: glowOpacity }}
                    className="pointer-events-none absolute inset-x-[-20%] -bottom-[35%] h-[85vh] rounded-[100%] blur-3xl"
                >
                    <div className="h-full w-full rounded-[100%] bg-[radial-gradient(ellipse_at_50%_20%,rgba(34,211,238,0.34)_0%,rgba(99,102,241,0.38)_36%,rgba(52,211,153,0.12)_65%,transparent_80%)]" />
                </motion.div>

                {/* Subtle film-grain texture */}
                <div
                    aria-hidden="true"
                    className="film-grain-overlay pointer-events-none absolute inset-0 opacity-60"
                />

                {/* Scroll-synced architectural statements */}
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

                {/* Scroll progress hairline */}
                <div className="pointer-events-none absolute right-6 bottom-6 left-6 z-20 mx-auto max-w-md">
                    <div className="h-1 w-full overflow-hidden rounded-full bg-slate-800/70">
                        <motion.div
                            style={{ scaleX: scrollYProgress, transformOrigin: '0% 50%' }}
                            className="h-full w-full bg-gradient-to-r from-[#6366F1] via-[#22D3EE] to-[#34D399]"
                        />
                    </div>
                </div>
            </div>
        </section>
    );
}
