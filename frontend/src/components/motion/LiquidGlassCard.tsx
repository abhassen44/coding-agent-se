'use client';

import React from 'react';

interface LiquidGlassCardProps {
    children: React.ReactNode;
    className?: string;
    elevated?: boolean;
}

/**
 * Dark refractive liquid-glass surface inspired by 21st.dev/@manuarora700/liquid-glass.
 */
export function LiquidGlassCard({
    children,
    className = '',
    elevated = false,
}: LiquidGlassCardProps) {
    return (
        <div
            className={`relative overflow-hidden rounded-xl border border-slate-400/15 backdrop-blur-xl transition-colors ${
                elevated ? 'bg-[#151A28]/85' : 'bg-[#0E111A]/80'
            } ${className}`}
            style={{
                boxShadow:
                    'inset 0 1px 0 0 rgba(255, 255, 255, 0.08), 0 16px 42px -12px rgba(0, 0, 0, 0.65)',
            }}
        >
            <span
                aria-hidden="true"
                className="pointer-events-none absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-[#6366F1]/60 to-transparent"
            />
            {children}
        </div>
    );
}
