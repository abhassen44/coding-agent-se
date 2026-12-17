'use client';

import React, { useRef } from 'react';
import Link from 'next/link';
import { motion, useScroll, useTransform } from 'motion/react';
import { CometCard } from './CometCard';

export interface DealCardItem {
    badge: string;
    metric: string;
    title: string;
    description: string;
    footerTag: string;
    href?: string;
    accent: 'indigo' | 'cyan' | 'emerald';
}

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
    const start = (index / total) * 0.4;
    const end = Math.min(1, start + 0.5);

    const y = useTransform(progress, [start, end], [40 + index * 10, 0]);
    const opacity = useTransform(progress, [start, Math.min(1, start + 0.25)], [0.35, 1]);

    return (
        <motion.div style={{ y, opacity }}>
            <CometCard
                tiltIntensity={2.5}
                spotlightColor="rgba(194, 234, 224, 0.08)"
                className="h-full border-white/[0.08] bg-[#141414]"
            >
                <div className="flex h-full flex-col justify-between gap-6 p-6">
                    <div>
                        <div className="mb-4 h-24 w-full overflow-hidden rounded-[6px] border border-white/[0.06] bg-[#0B0B0B] dither-halftone-rich flex items-end p-3">
                            <span className="font-mono text-[10px] uppercase tracking-[0.14em] text-[#F5F5F5]/45">
                                {item.badge} · {item.metric}
                            </span>
                        </div>
                        <h3 className="font-display text-xl font-normal tracking-[-0.01em] text-[#F5F5F5]">
                            {item.title}
                        </h3>
                        <p className="mt-2.5 text-sm leading-relaxed text-[#F5F5F5]/55">
                            {item.description}
                        </p>
                    </div>

                    <div className="flex items-center justify-between border-t border-white/[0.06] pt-3.5 font-mono text-[11px]">
                        <span className="text-[#F5F5F5]/40">{item.footerTag}</span>
                        <Link
                            href={item.href || '/workspace'}
                            className="text-[#C2EAE0] transition-opacity hover:opacity-80"
                        >
                            Explore →
                        </Link>
                    </div>
                </div>
            </CometCard>
        </motion.div>
    );
}

/**
 * Scroll-dealt monochrome halftone capability grid styled after Akai.run case cards.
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
        offset: ['start 90%', 'center 50%'],
    });

    return (
        <div
            ref={gridRef}
            className={`relative mx-auto max-w-6xl ${className}`}
        >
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
