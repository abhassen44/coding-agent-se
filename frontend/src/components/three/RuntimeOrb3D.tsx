'use client';

import React from 'react';

interface RuntimeOrb3DProps {
    status: string;
    size?: 'sm' | 'md';
}

/**
 * Minimal runtime telemetry status indicator in Akai monochrome dark palette.
 */
export function RuntimeOrb3D({ status, size = 'sm' }: RuntimeOrb3DProps) {
    const dim = size === 'sm' ? 'h-2.5 w-2.5' : 'h-3 w-3';
    const isRunning = status === 'running';
    const isPending = status === 'creating' || status === 'starting' || status === 'loading';
    const isError = status === 'error';

    const dotClass = isRunning
        ? 'bg-[#2CE890]'
        : isPending
          ? 'bg-[#E8CB2C]'
          : isError
            ? 'bg-[#FF4D55]'
            : 'bg-white/30';

    return (
        <span className={`relative inline-flex shrink-0 items-center justify-center ${dim}`}>
            {isPending && (
                <span className="absolute -inset-1 animate-spin rounded-full border border-dashed border-[#E8CB2C]/70" />
            )}
            <span
                aria-hidden="true"
                className={`inline-block h-full w-full rounded-full transition-colors duration-200 ${dotClass}`}
            />
        </span>
    );
}
