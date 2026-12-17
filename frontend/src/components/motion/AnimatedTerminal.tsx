'use client';

import React, { useEffect, useState } from 'react';
import { motion } from 'motion/react';

export interface TerminalSequenceLine {
    text: string;
    tone?: 'command' | 'info' | 'success' | 'accent';
    delayMs?: number;
}

interface AnimatedTerminalProps {
    title?: string;
    badge?: string;
    lines: TerminalSequenceLine[];
    className?: string;
}

const TONE_COLORS: Record<'command' | 'info' | 'success' | 'accent', string> = {
    command: 'text-[#F5F5F5]',
    info: 'text-[#F5F5F5]/55',
    success: 'text-[#2CE890]',
    accent: 'text-[#C2EAE0]',
};

/**
 * Monochrome CLI playback window inspired by Akai's dark product windows (#0B0B0B).
 */
export function AnimatedTerminal({
    title = 'ica-engine — zsh',
    badge = 'LIVE',
    lines,
    className = '',
}: AnimatedTerminalProps) {
    const [visibleCount, setVisibleCount] = useState(1);

    useEffect(() => {
        if (visibleCount >= lines.length) return;
        const delay = lines[visibleCount]?.delayMs ?? 550;
        const timer = window.setTimeout(() => {
            setVisibleCount((prev) => Math.min(lines.length, prev + 1));
        }, delay);
        return () => window.clearTimeout(timer);
    }, [visibleCount, lines]);

    return (
        <div
            className={`overflow-hidden rounded-[8px] border border-white/[0.08] bg-[#0B0B0B] shadow-[0_12px_28px_rgba(0,0,0,0.65)] ${className}`}
        >
            <div className="flex items-center justify-between border-b border-white/[0.06] bg-[#0E0E0F] px-3.5 py-2">
                <div className="flex items-center gap-2">
                    <span className="h-2 w-2 rounded-full bg-white/20" />
                    <span className="h-2 w-2 rounded-full bg-white/20" />
                    <span className="h-2 w-2 rounded-full bg-white/20" />
                    <span className="ml-2 font-mono text-[11px] text-[#F5F5F5]/50">{title}</span>
                </div>
                <span className="rounded-[4px] border border-white/10 bg-white/[0.05] px-2 py-0.5 font-mono text-[10px] font-medium tracking-wider text-[#C2EAE0]">
                    {badge}
                </span>
            </div>

            <div className="space-y-1.5 p-4 font-mono text-xs leading-relaxed">
                {lines.slice(0, visibleCount).map((line, i) => (
                    <motion.div
                        key={i}
                        initial={{ opacity: 0, x: -6 }}
                        animate={{ opacity: 1, x: 0 }}
                        transition={{ duration: 0.25 }}
                        className={TONE_COLORS[line.tone || 'info']}
                    >
                        {line.text}
                        {i === visibleCount - 1 && (
                            <span className="ml-1 inline-block h-3.5 w-1.5 animate-pulse bg-[#C2EAE0] align-middle" />
                        )}
                    </motion.div>
                ))}
            </div>
        </div>
    );
}
