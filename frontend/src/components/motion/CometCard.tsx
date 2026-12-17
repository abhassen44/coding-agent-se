'use client';

import React, { useRef, useState } from 'react';
import { motion, useMotionTemplate, useMotionValue, useSpring } from 'motion/react';

interface CometCardProps {
    children: React.ReactNode;
    className?: string;
    spotlightColor?: string;
    onClick?: () => void;
    tiltIntensity?: number;
}

/**
 * Interactive 3D tilt + spotlight card inspired by 21st.dev/manuarora700/comet-card.
 */
export function CometCard({
    children,
    className = '',
    spotlightColor = 'rgba(99, 102, 241, 0.22)',
    onClick,
    tiltIntensity = 7,
}: CometCardProps) {
    const cardRef = useRef<HTMLDivElement>(null);
    const [hovered, setHovered] = useState(false);

    const mouseX = useMotionValue(0);
    const mouseY = useMotionValue(0);
    const rotateX = useSpring(0, { stiffness: 260, damping: 24 });
    const rotateY = useSpring(0, { stiffness: 260, damping: 24 });

    const background = useMotionTemplate`radial-gradient(360px circle at ${mouseX}px ${mouseY}px, ${spotlightColor}, transparent 75%)`;

    const handleMouseMove = (e: React.MouseEvent<HTMLDivElement>) => {
        const el = cardRef.current;
        if (!el) return;
        const rect = el.getBoundingClientRect();
        const x = e.clientX - rect.left;
        const y = e.clientY - rect.top;
        mouseX.set(x);
        mouseY.set(y);
        const rx = ((y - rect.height / 2) / (rect.height / 2)) * -tiltIntensity;
        const ry = ((x - rect.width / 2) / (rect.width / 2)) * tiltIntensity;
        rotateX.set(rx);
        rotateY.set(ry);
    };

    const handleMouseLeave = () => {
        setHovered(false);
        rotateX.set(0);
        rotateY.set(0);
    };

    return (
        <div style={{ perspective: '1000px' }}>
            <motion.div
                ref={cardRef}
                onMouseMove={handleMouseMove}
                onMouseEnter={() => setHovered(true)}
                onMouseLeave={handleMouseLeave}
                onClick={onClick}
                style={{
                    rotateX,
                    rotateY,
                    transformStyle: 'preserve-3d',
                }}
                className={`relative overflow-hidden rounded-xl border border-slate-400/15 bg-[#0E111A]/90 backdrop-blur-md transition-colors hover:border-[#6366F1]/50 ${
                    onClick ? 'cursor-pointer' : ''
                } ${className}`}
            >
                <motion.div
                    aria-hidden="true"
                    className="pointer-events-none absolute inset-0 transition-opacity duration-300"
                    style={{
                        opacity: hovered ? 1 : 0,
                        background,
                    }}
                />
                <div className="relative z-10 h-full">{children}</div>
            </motion.div>
        </div>
    );
}
