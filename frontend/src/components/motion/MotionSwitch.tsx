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
 * Spring-animated hairline segmented switch in Akai monochrome dark styling.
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
            className={`inline-flex items-center rounded-[7px] border border-white/10 bg-[#0B0B0B] p-0.5 ${className}`}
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
                        className={`relative rounded-[5px] font-mono font-medium transition-colors ${paddingClass} ${
                            isActive ? 'text-[#090802]' : 'text-[#F5F5F5]/60 hover:text-[#F5F5F5]'
                        }`}
                    >
                        {isActive && (
                            <motion.span
                                layoutId={layoutId}
                                transition={{ type: 'spring', stiffness: 440, damping: 34 }}
                                className="absolute inset-0 rounded-[5px] bg-[#C2EAE0]"
                            />
                        )}
                        <span className="relative z-10 whitespace-nowrap">{opt.label}</span>
                    </button>
                );
            })}
        </div>
    );
}
