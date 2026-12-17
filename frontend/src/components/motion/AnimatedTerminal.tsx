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
    command: 'text-[#EEF1FA]',
    info: 'text-[#9BA3BC]',
    success: 'text-[#34D399]',
    accent: 'text-[#22D3EE]',
};

/**
 * Animated CLI playback window inspired by 21st.dev/dillionverma/terminal.
 */
export function AnimatedTerminal({
    title = 'ica-runtime — zsh',
    badge = 'SANDBOX READY',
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
            className={`overflow-hidden rounded-xl border border-slate-400/15 bg-[#090B12]/95 shadow-2xl backdrop-blur-xl ${className}`}
        >
            <div className="flex items-center justify-between border-b border-slate-400/15 bg-[#0E111A] px-3.5 py-2">
                <div className="flex items-center gap-2">
                    <span className="h-2.5 w-2.5 rounded-full bg-[#FF5543]/80" />
                    <span className="h-2.5 w-2.5 rounded-full bg-[#F59E0B]/80" />
                    <span className="h-2.5 w-2.5 rounded-full bg-[#34D399]/80" />
                    <span className="ml-2 font-mono text-[11px] text-[#9BA3BC]">{title}</span>
                </div>
                <span className="rounded bg-[#34D399]/10 px-2 py-0.5 font-mono text-[10px] font-semibold tracking-wider text-[#34D399]">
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
                            <span className="ml-1 inline-block h-3.5 w-1.5 animate-pulse bg-[#22D3EE] align-middle" />
                        )}
                    </motion.div>
                ))}
            </div>
        </div>
    );
}
