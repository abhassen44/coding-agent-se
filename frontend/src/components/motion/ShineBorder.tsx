'use client';

import React from 'react';

interface ShineBorderProps {
    children: React.ReactNode;
    className?: string;
    innerClassName?: string;
    borderRadius?: string;
    colors?: [string, string, string];
}

/**
 * Clean monochrome hairline container with subtle warm-bone/mint perimeter shimmer.
 */
export function ShineBorder({
    children,
    className = '',
    innerClassName = '',
    borderRadius = '8px',
    colors = ['rgba(255, 255, 255, 0.16)', '#C2EAE0', 'rgba(255, 255, 255, 0.16)'],
}: ShineBorderProps) {
    return (
        <div
            className={`relative p-[1px] ${className}`}
            style={{ borderRadius }}
        >
            <div
                aria-hidden="true"
                className="animate-shine-sweep pointer-events-none absolute inset-0 opacity-60"
                style={{
                    borderRadius,
                    backgroundImage: `radial-gradient(transparent, transparent, ${colors[0]}, ${colors[1]}, ${colors[2]}, transparent, transparent)`,
                    backgroundSize: '260% 260%',
                }}
            />
            <div
                className={`relative h-full w-full bg-[#0E0E0F] ${innerClassName}`}
                style={{ borderRadius: `calc(${borderRadius} - 1px)` }}
            >
                {children}
            </div>
        </div>
    );
}
