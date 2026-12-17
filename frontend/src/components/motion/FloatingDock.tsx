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
 * Monochrome frosted workspace navigation dock in Akai dark style (#0E0E0FEB + 1px hairline).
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
            className={`fixed bottom-4 left-1/2 z-40 hidden -translate-x-1/2 items-center gap-1.5 rounded-[12px] border border-white/[0.12] bg-[#0E0E0F]/90 px-3 py-2 shadow-[0_18px_42px_rgba(0,0,0,0.85)] backdrop-blur-xl md:flex ${className}`}
        >
            {items.map((item, idx) => {
                const isActive =
                    item.href === '/dashboard'
                        ? pathname === '/dashboard'
                        : pathname.startsWith(item.href);
                const distance = hoveredIdx === null ? 99 : Math.abs(hoveredIdx - idx);
                const scale = distance === 0 ? 1.18 : distance === 1 ? 1.06 : 1;

                return (
                    <Tooltip key={item.href} title={item.label} placement="top" arrow>
                        <Link
                            href={item.href}
                            onMouseEnter={() => setHoveredIdx(idx)}
                            onMouseLeave={() => setHoveredIdx(null)}
                            className="relative flex h-9 w-9 items-center justify-center rounded-[7px] transition-colors"
                        >
                            {isActive && (
                                <motion.span
                                    layoutId="floating-dock-active"
                                    transition={{ type: 'spring', stiffness: 420, damping: 32 }}
                                    className="absolute inset-0 rounded-[7px] border border-[#C2EAE0]/35 bg-[#C2EAE0]/12"
                                />
                            )}
                            <motion.span
                                animate={{ scale, y: distance === 0 ? -3 : 0 }}
                                transition={{ type: 'spring', stiffness: 360, damping: 24 }}
                                className={`relative z-10 flex items-center justify-center ${
                                    isActive
                                        ? 'text-[#C2EAE0]'
                                        : 'text-[#F5F5F5]/55 hover:text-[#F5F5F5]'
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
