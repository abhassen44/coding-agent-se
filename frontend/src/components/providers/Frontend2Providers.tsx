'use client';

import React from 'react';
import { usePathname } from 'next/navigation';
import { AppRouterCacheProvider } from '@mui/material-nextjs/v16-appRouter';
import { ThemeProvider } from '@mui/material/styles';
import { MotionConfig } from 'motion/react';
import { ReactLenis } from 'lenis/react';
import { muiDarkTheme } from '@/theme/muiDarkTheme';

interface Frontend2ProvidersProps {
    children: React.ReactNode;
}

/**
 * Global Frontend 2 provider stack:
 * - Material UI Next.js v16 AppRouterCacheProvider with CSS layering (`@layer mui`)
 * - Obsidian 3D Motion Dark MUI ThemeProvider
 * - MotionConfig honoring user reduced-motion preference
 * - Lenis inertial smooth scrolling on scrollable document routes
 */
export function Frontend2Providers({ children }: Frontend2ProvidersProps) {
    const pathname = usePathname() || '/';
    const isFixedViewportShell =
        pathname.startsWith('/workspace/') ||
        pathname.startsWith('/chat') ||
        pathname.startsWith('/execute');

    return (
        <AppRouterCacheProvider options={{ enableCssLayer: true }}>
            <ThemeProvider theme={muiDarkTheme}>
                <MotionConfig reducedMotion="user">
                    {!isFixedViewportShell && <ReactLenis root options={{ lerp: 0.085, smoothWheel: true }} />}
                    {children}
                </MotionConfig>
            </ThemeProvider>
        </AppRouterCacheProvider>
    );
}
