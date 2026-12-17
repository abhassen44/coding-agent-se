'use client';

import React, { useRef, useState } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { motion } from 'motion/react';
import Tooltip from '@mui/material/Tooltip';

export interface DockNavItem {
    href: string;
    label: string;
    icon: React.ReactNode;
    accent?: string;
}

/**
 * Floating dark glass navigation dock inspired by 21st.dev/@manuarora700/floating-dock.
 */
export function FloatingDock({
    items,
    className = '',
}: {
    items: DockNavItem[];
    className?: string;
}) {
    const pathname = usePathname() || '/';
    const [hoveredIdx, setHoveredIdx] = useState<number | null>(null);
    const dockRef = useRef<HTMLDivElement>(null);

    return (
        <nav
            aria-label="Floating workspace dock"
            ref={dockRef}
            className={`fixed bottom-4 left-1/2 z-40 hidden -translate-x-1/2 items-center gap-1.5 rounded-2xl border border-slate-400/20 bg-[#0E111A]/85 px-3 py-2 shadow-[0_20px_50px_rgba(0,0,0,0.75)] backdrop-blur-2xl md:flex ${className}`}
        >
            {items.map((item, idx) => {
                const isActive =
                    item.href === '/dashboard'
                        ? pathname === '/dashboard'
                        : pathname.startsWith(item.href);
                const distance = hoveredIdx === null ? 99 : Math.abs(hoveredIdx - idx);
                const scale = distance === 0 ? 1.24 : distance === 1 ? 1.1 : 1;

                return (
                    <Tooltip key={item.href} title={item.label} placement="top" arrow>
                        <Link
                            href={item.href}
                            onMouseEnter={() => setHoveredIdx(idx)}
                            onMouseLeave={() => setHoveredIdx(null)}
                            className="relative flex h-10 w-10 items-center justify-center rounded-xl transition-colors"
                        >
                            {isActive && (
                                <motion.span
                                    layoutId="floating-dock-active"
                                    transition={{ type: 'spring', stiffness: 420, damping: 30 }}
                                    className="absolute inset-0 rounded-xl border border-[#6366F1]/60 bg-[#6366F1]/20 shadow-[0_0_16px_rgba(99,102,241,0.35)]"
                                />
                            )}
                            <motion.span
                                animate={{ scale, y: distance === 0 ? -4 : 0 }}
                                transition={{ type: 'spring', stiffness: 360, damping: 24 }}
                                className={`relative z-10 flex items-center justify-center ${
                                    isActive
                                        ? 'text-[#EEF1FA]'
                                        : 'text-[#9BA3BC] hover:text-[#22D3EE]'
                                }`}
                            >
                                {item.icon}
                            </motion.span>
                        </Link>
                    </Tooltip>
                );
            })}
        </nav>
    );
}
