'use client';

import React from 'react';

interface LiquidGlassCardProps {
    children: React.ReactNode;
    className?: string;
    elevated?: boolean;
}

/**
 * Flat monochrome Akai-style dark container with 1px white hairline top rim.
 */
export function LiquidGlassCard({
    children,
    className = '',
    elevated = false,
}: LiquidGlassCardProps) {
    return (
        <div
            className={`relative overflow-hidden rounded-[8px] border border-white/[0.08] transition-colors ${
                elevated ? 'bg-[#141414]' : 'bg-[#0B0B0B]'
            } ${className}`}
        >
            <span
                aria-hidden="true"
                className="pointer-events-none absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-white/20 to-transparent"
            />
            {children}
        </div>
    );
}
