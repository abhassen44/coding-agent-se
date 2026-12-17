'use client';

import React from 'react';

interface RuntimeOrb3DProps {
    status: string;
    size?: 'sm' | 'md';
}

/**
 * Compact specular 3D status orb with Fresnel rim glow for workspace runtime telemetry.
 */
export function RuntimeOrb3D({ status, size = 'sm' }: RuntimeOrb3DProps) {
    const dim = size === 'sm' ? 'h-3.5 w-3.5' : 'h-4 w-4';
    const isRunning = status === 'running';
    const isPending = status === 'creating' || status === 'starting' || status === 'loading';
    const isError = status === 'error';

    const gradient = isRunning
        ? 'radial-gradient(circle at 32% 30%, #A7F3D0 0%, #34D399 45%, #065F46 100%)'
        : isPending
          ? 'radial-gradient(circle at 32% 30%, #FDE68A 0%, #F59E0B 50%, #92400E 100%)'
          : isError
            ? 'radial-gradient(circle at 32% 30%, #FECACA 0%, #FF5543 50%, #7F1D1D 100%)'
            : 'radial-gradient(circle at 32% 30%, #CBD5E1 0%, #64748B 55%, #1E293B 100%)';

    const glow = isRunning
        ? '0 0 12px rgba(52, 211, 153, 0.7)'
        : isPending
          ? '0 0 12px rgba(245, 158, 11, 0.65)'
          : isError
            ? '0 0 12px rgba(255, 85, 67, 0.7)'
            : 'none';

    return (
        <span className={`relative inline-flex shrink-0 items-center justify-center ${dim}`}>
            {isPending && (
                <span className="absolute -inset-0.5 animate-spin rounded-full border border-dashed border-[#F59E0B]/70" />
            )}
            <span
                aria-hidden="true"
                className="inline-block h-full w-full rounded-full transition-all duration-300"
                style={{
                    background: gradient,
                    boxShadow: glow,
                }}
            />
        </span>
    );
}
