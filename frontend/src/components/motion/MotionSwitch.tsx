'use client';

import React from 'react';
import { motion } from 'motion/react';

export interface MotionSwitchOption<T extends string> {
    value: T;
    label: string;
}

interface MotionSwitchProps<T extends string> {
    options: Array<MotionSwitchOption<T>>;
    value: T;
    onChange: (value: T) => void;
    layoutId?: string;
    className?: string;
    size?: 'sm' | 'md';
}

/**
 * Spring-animated segmented toggle inspired by 21st.dev/paceui/motion-switch.
 */
export function MotionSwitch<T extends string>({
    options,
    value,
    onChange,
    layoutId = 'motion-switch-pill',
    className = '',
    size = 'sm',
}: MotionSwitchProps<T>) {
    const paddingClass = size === 'sm' ? 'px-2.5 py-1 text-[11px]' : 'px-3.5 py-1.5 text-xs';

    return (
        <div
            role="tablist"
            className={`inline-flex items-center rounded-lg border border-slate-400/15 bg-[#090B12] p-0.5 ${className}`}
        >
            {options.map((opt) => {
                const isActive = opt.value === value;
                return (
                    <button
                        key={opt.value}
                        type="button"
                        role="tab"
                        aria-selected={isActive}
                        onClick={() => onChange(opt.value)}
                        className={`relative rounded-md font-mono font-medium transition-colors ${paddingClass} ${
                            isActive ? 'text-[#EEF1FA]' : 'text-[#9BA3BC] hover:text-[#EEF1FA]'
                        }`}
                    >
                        {isActive && (
                            <motion.span
                                layoutId={layoutId}
                                transition={{ type: 'spring', stiffness: 420, damping: 32 }}
                                className="absolute inset-0 rounded-md border border-[#6366F1]/50 bg-[#181E38] shadow-[0_0_16px_rgba(99,102,241,0.28)]"
                            />
                        )}
                        <span className="relative z-10 whitespace-nowrap">{opt.label}</span>
                    </button>
                );
            })}
        </div>
    );
}
