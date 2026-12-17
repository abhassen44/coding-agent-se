'use client';

import React from 'react';

interface DarkGradientBgProps {
    children?: React.ReactNode;
    className?: string;
}

/**
 * Warm obsidian canvas backdrop inspired by Akai.run (#090802 with hairline stipple texture).
 * Uses overflow-x-clip so nested sticky sections remain active.
 */
export function DarkGradientBg({ children, className = '' }: DarkGradientBgProps) {
    return (
        <div className={`relative overflow-x-clip bg-[#090802] ${className}`}>
            <div
                aria-hidden="true"
                className="pointer-events-none absolute inset-0 opacity-60"
                style={{
                    backgroundImage:
                        'radial-gradient(ellipse 65% 38% at 50% -5%, rgba(194, 234, 224, 0.045), transparent 72%), radial-gradient(rgba(245, 245, 245, 0.05) 1px, transparent 1px)',
                    backgroundSize: '100% 100%, 36px 36px',
                }}
            />
            <div className="relative z-10">{children}</div>
        </div>
    );
}
