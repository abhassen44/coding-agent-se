'use client';

import React, { useRef } from 'react';
import { motion, useScroll, useTransform } from 'motion/react';
import { CometCard } from './CometCard';

export interface DealCardItem {
    badge: string;
    metric: string;
    title: string;
    description: string;
    footerTag: string;
    accent: 'indigo' | 'cyan' | 'emerald';
}

const ACCENT_STYLES = {
    indigo: {
        badge: 'border-[#6366F1]/40 bg-[#6366F1]/10 text-[#93C5FD]',
        metric: 'text-[#818CF8]',
        spotlight: 'rgba(99, 102, 241, 0.25)',
    },
    cyan: {
        badge: 'border-[#22D3EE]/40 bg-[#22D3EE]/10 text-[#67E8F9]',
        metric: 'text-[#22D3EE]',
        spotlight: 'rgba(34, 211, 238, 0.22)',
    },
    emerald: {
        badge: 'border-[#34D399]/40 bg-[#34D399]/10 text-[#34D399]',
        metric: 'text-[#34D399]',
        spotlight: 'rgba(52, 211, 153, 0.22)',
    },
};

function DealtCard({
    item,
    index,
    total,
    progress,
}: {
    item: DealCardItem;
    index: number;
    total: number;
    progress: ReturnType<typeof useScroll>['scrollYProgress'];
}) {
    const start = (index / total) * 0.45;
    const end = Math.min(1, start + 0.5);

    const rotateX = useTransform(progress, [start, end], [28, 0]);
    const rotateY = useTransform(progress, [start, end], [index % 2 === 0 ? -18 : 16, 0]);
    const rotateZ = useTransform(progress, [start, end], [index % 2 === 0 ? -6 : 5, 0]);
    const y = useTransform(progress, [start, end], [72 + index * 12, 0]);
    const scale = useTransform(progress, [start, end], [0.88, 1]);
    const opacity = useTransform(progress, [start, Math.min(1, start + 0.2)], [0.25, 1]);

    const palette = ACCENT_STYLES[item.accent];

    return (
        <motion.div
            style={{
                rotateX,
                rotateY,
                rotateZ,
                y,
                scale,
                opacity,
                transformStyle: 'preserve-3d',
            }}
        >
            <CometCard spotlightColor={palette.spotlight} className="h-full p-6">
                <div className="flex h-full flex-col justify-between gap-6">
                    <div>
                        <div className="flex items-center justify-between gap-2">
                            <span
                                className={`inline-flex items-center rounded-md border px-2.5 py-0.5 font-mono text-[11px] font-medium ${palette.badge}`}
                            >
                                {item.badge}
                            </span>
                            <span className={`font-mono text-xs font-semibold ${palette.metric}`}>
                                {item.metric}
                            </span>
                        </div>
                        <h3 className="mt-5 font-display text-xl font-medium tracking-tight text-[#EEF1FA]">
                            {item.title}
                        </h3>
                        <p className="mt-2.5 text-sm leading-relaxed text-[#9BA3BC]">
                            {item.description}
                        </p>
                    </div>

                    <div className="flex items-center justify-between border-t border-slate-400/10 pt-3.5 font-mono text-[11px] text-[#666F8D]">
                        <span>{item.footerTag}</span>
                        <span className="text-[#93C5FD]">Ready -&gt;</span>
                    </div>
                </div>
            </CometCard>
        </motion.div>
    );
}

/**
 * Scroll-dealt 3D perspective card grid with blooming ambient gap glow,
 * inspired by 21st.dev/@reacthive/components/card-deal.
 */
export function CardDealGrid({
    items,
    className = '',
}: {
    items: DealCardItem[];
    className?: string;
}) {
    const gridRef = useRef<HTMLDivElement>(null);
    const { scrollYProgress } = useScroll({
        target: gridRef,
        offset: ['start 90%', 'center 45%'],
    });

    const gapGlowOpacity = useTransform(scrollYProgress, [0, 1], [0.12, 0.75]);
    const gapGlowScale = useTransform(scrollYProgress, [0, 1], [0.8, 1.08]);

    return (
        <div
            ref={gridRef}
            className={`relative mx-auto max-w-6xl ${className}`}
            style={{ perspective: '1200px' }}
        >
            {/* Ambient light blooming between card gaps as the grid settles */}
            <motion.div
                aria-hidden="true"
                style={{ opacity: gapGlowOpacity, scale: gapGlowScale }}
                className="pointer-events-none absolute -inset-6 rounded-3xl bg-[radial-gradient(circle_at_50%_50%,rgba(99,102,241,0.28),rgba(34,211,238,0.16)_45%,transparent_72%)] blur-2xl"
            />

            <div className="relative z-10 grid grid-cols-1 gap-5 md:grid-cols-2 lg:grid-cols-4">
                {items.map((item, index) => (
                    <DealtCard
                        key={item.title}
                        item={item}
                        index={index}
                        total={items.length}
                        progress={scrollYProgress}
                    />
                ))}
            </div>
        </div>
    );
}
