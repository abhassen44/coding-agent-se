'use client';

import React from 'react';
import dynamic from 'next/dynamic';
import { WebGLSafeWrapper } from './WebGLSafeWrapper';

const DynamicVectorCloudCanvas = dynamic(() => import('./VectorCloud3DCanvas'), {
    ssr: false,
});

function VectorFallback() {
    return (
        <div
            aria-hidden="true"
            className="flex h-full w-full items-center justify-center bg-[radial-gradient(circle_at_center,rgba(34,211,238,0.16),rgba(99,102,241,0.08)_55%,transparent_75%)]"
        >
            <div className="h-14 w-14 rounded-full border border-[#22D3EE]/35 shadow-[0_0_24px_rgba(34,211,238,0.28)]" />
        </div>
    );
}

/**
 * Spatial 3D embedding point-cloud widget for Repository Explorer & RAG Cockpit.
 */
export function VectorCloud3D({
    pulse = false,
    className = '',
}: {
    pulse?: boolean;
    className?: string;
}) {
    return (
        <div className={`relative overflow-hidden ${className}`}>
            <WebGLSafeWrapper fallback={<VectorFallback />}>
                <DynamicVectorCloudCanvas pulse={pulse} />
            </WebGLSafeWrapper>
        </div>
    );
}
