'use client';

import React from 'react';
import dynamic from 'next/dynamic';
import { WebGLSafeWrapper } from './WebGLSafeWrapper';

const DynamicTopologyCanvas = dynamic(() => import('./TopologyCore3DCanvas'), {
    ssr: false,
});

interface TopologyCore3DProps {
    scrollProgress?: number;
    className?: string;
}

function TopologyFallback() {
    return (
        <div
            aria-hidden="true"
            className="relative flex h-full w-full items-center justify-center"
        >
            <div className="h-44 w-44 rounded-full border border-[#6366F1]/40 bg-[radial-gradient(circle_at_35%_30%,rgba(34,211,238,0.28),rgba(99,102,241,0.18)_48%,transparent_72%)] shadow-[0_0_64px_rgba(99,102,241,0.3)]" />
            <div className="absolute h-56 w-56 animate-spin rounded-full border border-dashed border-[#22D3EE]/30" style={{ animationDuration: '24s' }} />
        </div>
    );
}

/**
 * Interactive WebGL 3D topology torus/lattice inspired by 21st.dev 3d-topology-mesh.
 */
export function TopologyCore3D({ scrollProgress = 0, className = '' }: TopologyCore3DProps) {
    return (
        <div className={`relative h-full w-full ${className}`}>
            <WebGLSafeWrapper fallback={<TopologyFallback />}>
                <DynamicTopologyCanvas scrollProgress={scrollProgress} />
            </WebGLSafeWrapper>
        </div>
    );
}
