'use client';

import React, { useEffect, useRef } from 'react';

interface CloudShaderBgProps {
    className?: string;
}

/**
 * Soft drifting dark volumetric mist canvas inspired by 21st.dev/manuarora700/cloud-shader.
 * Runs cleanly in 2D canvas without consuming an extra WebGL context.
 */
export function CloudShaderBg({ className = '' }: CloudShaderBgProps) {
    const canvasRef = useRef<HTMLCanvasElement>(null);

    useEffect(() => {
        const canvas = canvasRef.current;
        if (!canvas || typeof window === 'undefined') return;
        const reducedMotion = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
        const ctx = canvas.getContext('2d');
        if (!ctx) return;

        let raf = 0;
        let width = 0;
        let height = 0;

        const resize = () => {
            width = canvas.clientWidth || window.innerWidth;
            height = canvas.clientHeight || 600;
            canvas.width = Math.max(1, Math.floor(width * 0.5));
            canvas.height = Math.max(1, Math.floor(height * 0.5));
        };
        resize();

        const blobs = [
            { x: 0.25, y: 0.35, r: 0.45, color: 'rgba(242, 240, 234, 0.055)', speed: 0.00035, phase: 0 },
            { x: 0.72, y: 0.28, r: 0.42, color: 'rgba(194, 234, 224, 0.065)', speed: 0.00028, phase: 2.1 },
            { x: 0.52, y: 0.74, r: 0.48, color: 'rgba(245, 245, 245, 0.04)', speed: 0.00022, phase: 4.3 },
        ];

        const drawFrame = (time: number) => {
            const cw = canvas.width;
            const ch = canvas.height;
            ctx.clearRect(0, 0, cw, ch);
            for (const b of blobs) {
                const offsetX = Math.sin(time * b.speed + b.phase) * cw * 0.08;
                const offsetY = Math.cos(time * b.speed * 0.8 + b.phase) * ch * 0.06;
                const cx = b.x * cw + offsetX;
                const cy = b.y * ch + offsetY;
                const rad = Math.max(cw, ch) * b.r;
                const g = ctx.createRadialGradient(cx, cy, 0, cx, cy, rad);
                g.addColorStop(0, b.color);
                g.addColorStop(1, 'rgba(9, 8, 2, 0)');
                ctx.fillStyle = g;
                ctx.fillRect(0, 0, cw, ch);
            }
            if (!reducedMotion) {
                raf = window.requestAnimationFrame(drawFrame);
            }
        };

        drawFrame(0);
        window.addEventListener('resize', resize);

        return () => {
            window.cancelAnimationFrame(raf);
            window.removeEventListener('resize', resize);
        };
    }, []);

    return (
        <canvas
            ref={canvasRef}
            aria-hidden="true"
            className={`pointer-events-none h-full w-full ${className}`}
        />
    );
}
