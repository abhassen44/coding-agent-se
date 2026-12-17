'use client';

import React from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { ArrowDown } from 'lucide-react';

/**
 * Floating smooth scroll-to-bottom pill in Akai dark monochrome styling.
 */
export function ScrollToBottomButton({
    visible,
    onClick,
    className = '',
}: {
    visible: boolean;
    onClick: () => void;
    className?: string;
}) {
    return (
        <AnimatePresence>
            {visible && (
                <motion.button
                    type="button"
                    onClick={onClick}
                    initial={{ opacity: 0, y: 10, scale: 0.94 }}
                    animate={{ opacity: 1, y: 0, scale: 1 }}
                    exit={{ opacity: 0, y: 10, scale: 0.94 }}
                    transition={{ type: 'spring', stiffness: 360, damping: 28 }}
                    className={`inline-flex items-center gap-1.5 rounded-full border border-white/15 bg-[#141414]/95 px-3 py-1.5 font-mono text-[11px] font-medium text-[#F5F5F5] shadow-2xl backdrop-blur-xl hover:border-[#C2EAE0]/50 ${className}`}
                    aria-label="Scroll to latest message"
                >
                    <ArrowDown className="h-3.5 w-3.5 text-[#C2EAE0]" />
                    <span>Jump to latest</span>
                </motion.button>
            )}
        </AnimatePresence>
    );
}
