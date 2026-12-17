'use client';

import React, { useState } from 'react';
import { motion } from 'motion/react';

interface Letter3DSwapProps {
    text: string;
    className?: string;
}

/**
 * 3D letter-flip micro-interaction inspired by 21st.dev/danielpetho/letter-3d-swap.
 */
export function Letter3DSwap({ text, className = '' }: Letter3DSwapProps) {
    const [hovered, setHovered] = useState(false);

    return (
        <span
            onMouseEnter={() => setHovered(true)}
            onMouseLeave={() => setHovered(false)}
            className={`inline-flex overflow-hidden leading-none ${className}`}
            aria-label={text}
        >
            {Array.from(text).map((char, idx) => (
                <span
                    key={`${char}-${idx}`}
                    className="relative inline-block"
                    style={{ perspective: '400px' }}
                >
                    <motion.span
                        className="inline-block"
                        animate={{
                            rotateX: hovered ? 90 : 0,
                            y: hovered ? '-50%' : '0%',
                            opacity: hovered ? 0 : 1,
                        }}
                        transition={{
                            duration: 0.28,
                            delay: idx * 0.015,
                            ease: [0.22, 1, 0.36, 1],
                        }}
                    >
                        {char === ' ' ? '\u00A0' : char}
                    </motion.span>
                    <motion.span
                        aria-hidden="true"
                        className="absolute inset-0 inline-block text-[#C2EAE0]"
                        initial={{ rotateX: -90, y: '50%', opacity: 0 }}
                        animate={{
                            rotateX: hovered ? 0 : -90,
                            y: hovered ? '0%' : '50%',
                            opacity: hovered ? 1 : 0,
                        }}
                        transition={{
                            duration: 0.28,
                            delay: idx * 0.015,
                            ease: [0.22, 1, 0.36, 1],
                        }}
                    >
                        {char === ' ' ? '\u00A0' : char}
                    </motion.span>
                </span>
            ))}
        </span>
    );
}
