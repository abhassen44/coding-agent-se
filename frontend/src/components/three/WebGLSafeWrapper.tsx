'use client';

import React, { Component, useSyncExternalStore } from 'react';

const subscribe = () => () => undefined;

function getWebGLSnapshot(): boolean {
    if (typeof window === 'undefined' || typeof document === 'undefined') return false;
    if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return false;
    try {
        const canvas = document.createElement('canvas');
        return Boolean(
            window.WebGLRenderingContext &&
                (canvas.getContext('webgl2') || canvas.getContext('webgl') || canvas.getContext('experimental-webgl'))
        );
    } catch {
        return false;
    }
}

const getServerSnapshot = () => false;

class CanvasErrorBoundary extends Component<
    { fallback: React.ReactNode; children: React.ReactNode },
    { hasError: boolean }
> {
    constructor(props: { fallback: React.ReactNode; children: React.ReactNode }) {
        super(props);
        this.state = { hasError: false };
    }

    static getDerivedStateFromError() {
        return { hasError: true };
    }

    render() {
        if (this.state.hasError) return this.props.fallback;
        return this.props.children;
    }
}

/**
 * Guards R3F WebGL scenes against SSR, JSDOM, reduced-motion, or GPU context loss.
 */
export function WebGLSafeWrapper({
    fallback,
    children,
}: {
    fallback: React.ReactNode;
    children: React.ReactNode;
}) {
    const canRenderWebGL = useSyncExternalStore(subscribe, getWebGLSnapshot, getServerSnapshot);

    if (!canRenderWebGL) {
        return <>{fallback}</>;
    }

    return <CanvasErrorBoundary fallback={fallback}>{children}</CanvasErrorBoundary>;
}
