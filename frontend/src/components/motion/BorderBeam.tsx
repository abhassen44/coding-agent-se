'use client';

import React from 'react';

interface BorderBeamProps {
    active?: boolean;
    className?: string;
    durationSec?: number;
    colorFrom?: string;
    colorTo?: string;
}

/**
 * Restrained monochrome/pale-mint traveling hairline perimeter sweep.
 */
export function BorderBeam({
    active = true,
    className = '',
    durationSec = 6,
    colorFrom = '#C2EAE0',
    colorTo = 'rgba(245, 245, 245, 0.35)',
}: BorderBeamProps) {
    if (!active) return null;

    return (
        <span
            aria-hidden="true"
            className={`pointer-events-none absolute inset-0 rounded-[inherit] p-[1px] ${className}`}
            style={{
                WebkitMask:
                    'linear-gradient(#fff 0 0) content-box, linear-gradient(#fff 0 0)',
                WebkitMaskComposite: 'xor',
                maskComposite: 'exclude',
            }}
        >
            <span
                className="absolute inset-[-120%] animate-border-beam"
                style={{
                    animationDuration: `${durationSec}s`,
                    background: `conic-gradient(from 0deg, transparent 0deg, ${colorFrom} 45deg, ${colorTo} 95deg, transparent 155deg, transparent 360deg)`,
                }}
            />
        </span>
    );
}
