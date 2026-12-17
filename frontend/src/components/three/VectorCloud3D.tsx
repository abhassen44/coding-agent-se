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
            className="flex h-full w-full items-center justify-center bg-[radial-gradient(circle_at_center,rgba(194,234,224,0.14),rgba(242,240,234,0.06)_55%,transparent_75%)]"
        >
            <div className="h-14 w-14 rounded-full border border-[#C2EAE0]/35" />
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
