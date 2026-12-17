'use client';

import React from 'react';

interface DarkGradientBgProps {
    children?: React.ReactNode;
    className?: string;
}

/**
 * Obsidian layered gradient & fine grid backdrop inspired by 21st.dev/jatin-yadav05/dark-gradient-background.
 */
export function DarkGradientBg({ children, className = '' }: DarkGradientBgProps) {
    return (
        <div className={`relative overflow-hidden bg-[#05060B] ${className}`}>
            <div
                aria-hidden="true"
                className="pointer-events-none absolute inset-0"
                style={{
                    backgroundImage:
                        'radial-gradient(ellipse 65% 45% at 50% -10%, rgba(99, 102, 241, 0.24), transparent 70%), radial-gradient(ellipse 45% 35% at 85% 30%, rgba(34, 211, 238, 0.12), transparent 65%), radial-gradient(ellipse 40% 35% at 15% 75%, rgba(52, 211, 153, 0.08), transparent 65%)',
                }}
            />
            <div
                aria-hidden="true"
                className="architectural-grid pointer-events-none absolute inset-0 opacity-35"
            />
            <div className="relative z-10">{children}</div>
        </div>
    );
}
