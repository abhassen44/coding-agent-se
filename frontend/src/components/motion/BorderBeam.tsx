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
 * Traveling luminous perimeter beam inspired by 21st.dev/appica-dev/border-beam.
 * Renders a crisp masked conic beam around any `relative overflow-hidden` dark container.
 */
export function BorderBeam({
    active = true,
    className = '',
    durationSec = 5,
    colorFrom = '#6366F1',
    colorTo = '#22D3EE',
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
                    background: `conic-gradient(from 0deg, transparent 0deg, ${colorFrom} 55deg, ${colorTo} 110deg, transparent 175deg, transparent 360deg)`,
                }}
            />
        </span>
    );
}
