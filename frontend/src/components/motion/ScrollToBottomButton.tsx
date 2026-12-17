'use client';

import React from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { ArrowDown } from 'lucide-react';

/**
 * Floating smooth scroll-to-bottom anchor inspired by 21st.dev/aadixc0de/scroll-to-bottom.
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
                    initial={{ opacity: 0, y: 10, scale: 0.92 }}
                    animate={{ opacity: 1, y: 0, scale: 1 }}
                    exit={{ opacity: 0, y: 10, scale: 0.92 }}
                    transition={{ type: 'spring', stiffness: 360, damping: 26 }}
                    className={`inline-flex items-center gap-1.5 rounded-full border border-[#22D3EE]/45 bg-[#0E111A]/95 px-3 py-1.5 font-mono text-[11px] font-medium text-[#EEF1FA] shadow-[0_8px_28px_rgba(0,0,0,0.65)] backdrop-blur-xl hover:border-[#6366F1] ${className}`}
                    aria-label="Scroll to latest message"
                >
                    <ArrowDown className="h-3.5 w-3.5 text-[#22D3EE]" />
                    <span>Jump to latest</span>
                </motion.button>
            )}
        </AnimatePresence>
    );
}
