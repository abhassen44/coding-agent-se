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
 * Metallic animated shine perimeter inspired by 21st.dev/@dillionverma/shine-border.
 */
export function ShineBorder({
    children,
    className = '',
    innerClassName = '',
    borderRadius = '12px',
    colors = ['#6366F1', '#22D3EE', '#34D399'],
}: ShineBorderProps) {
    return (
        <div
            className={`relative p-[1px] ${className}`}
            style={{ borderRadius }}
        >
            <div
                aria-hidden="true"
                className="animate-shine-sweep pointer-events-none absolute inset-0 opacity-70"
                style={{
                    borderRadius,
                    backgroundImage: `radial-gradient(transparent, transparent, ${colors[0]}, ${colors[1]}, ${colors[2]}, transparent, transparent)`,
                    backgroundSize: '260% 260%',
                }}
            />
            <div
                className={`relative h-full w-full bg-[#0E111A]/95 backdrop-blur-xl ${innerClassName}`}
                style={{ borderRadius: `calc(${borderRadius} - 1px)` }}
            >
                {children}
            </div>
        </div>
    );
}
