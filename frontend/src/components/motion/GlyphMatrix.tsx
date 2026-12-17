'use client';

import React, { useEffect, useState } from 'react';

interface GlyphMatrixProps {
    bars?: number[];
    accent?: 'indigo' | 'cyan' | 'emerald';
    className?: string;
}

const ACCENT_CLASSES: Record<'indigo' | 'cyan' | 'emerald', string> = {
    indigo: 'bg-[#F5F5F5]',
    cyan: 'bg-[#C2EAE0]',
    emerald: 'bg-[#C2EAE0]',
};

/**
 * Minimal monochrome telemetry sparkline using bone paper (#F5F5F5) and pale mint (#C2EAE0).
 */
export function GlyphMatrix({
    bars = [38, 62, 48, 86, 70, 94, 65, 82],
    accent = 'cyan',
    className = '',
}: GlyphMatrixProps) {
    const [phase, setPhase] = useState(0);

    useEffect(() => {
        const id = window.setInterval(() => {
            setPhase((prev) => (prev + 1) % bars.length);
        }, 900);
        return () => window.clearInterval(id);
    }, [bars.length]);

    return (
        <div
            aria-hidden="true"
            className={`flex h-9 items-end gap-1 ${className}`}
        >
            {bars.map((heightPct, index) => {
                const isHighlighted = index === phase || index === (phase + 1) % bars.length;
                return (
                    <span
                        key={index}
                        className={`w-1.5 rounded-[1px] transition-all duration-500 ${
                            isHighlighted ? ACCENT_CLASSES[accent] : 'bg-white/15'
                        }`}
                        style={{ height: `${Math.max(20, Math.min(100, heightPct))}%` }}
                    />
                );
            })}
        </div>
    );
}
