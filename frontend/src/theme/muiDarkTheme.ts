'use client';

import { createTheme } from '@mui/material/styles';

/**
 * Akai Editorial Monochrome Dark Theme for Material UI v9.
 * Warm obsidian (#090802 -> #0E0E0F -> #141414), bone paper (#F5F5F5), single pale mint accent (#C2EAE0).
 */
export const muiDarkTheme = createTheme({
    palette: {
        mode: 'dark',
        primary: {
            main: '#C2EAE0',
            light: '#D6F3EB',
            dark: '#9ED4C6',
            contrastText: '#090802',
        },
        secondary: {
            main: '#F5F5F5',
            light: '#FFFFFF',
            dark: '#A1A1A1',
            contrastText: '#090802',
        },
        success: {
            main: '#2CE890',
            contrastText: '#090802',
        },
        error: {
            main: '#FF4D55',
            contrastText: '#F5F5F5',
        },
        warning: {
            main: '#E8CB2C',
            contrastText: '#090802',
        },
        background: {
            default: '#090802',
            paper: '#141414',
        },
        text: {
            primary: '#F5F5F5',
            secondary: 'rgba(245, 245, 245, 0.56)',
            disabled: 'rgba(245, 245, 245, 0.35)',
        },
        divider: 'rgba(255, 255, 255, 0.08)',
    },
    shape: {
        borderRadius: 6,
    },
    typography: {
        fontFamily: 'var(--font-sans), Inter, system-ui, sans-serif',
        h1: { fontFamily: 'var(--font-display), Geist, system-ui, sans-serif', fontWeight: 400 },
        h2: { fontFamily: 'var(--font-display), Geist, system-ui, sans-serif', fontWeight: 400 },
        h3: { fontFamily: 'var(--font-display), Geist, system-ui, sans-serif', fontWeight: 400 },
        h4: { fontFamily: 'var(--font-display), Geist, system-ui, sans-serif', fontWeight: 400 },
        button: {
            textTransform: 'none',
            fontWeight: 500,
        },
    },
    components: {
        MuiPaper: {
            styleOverrides: {
                root: {
                    backgroundColor: '#141414',
                    backgroundImage: 'none',
                    border: '1px solid rgba(255, 255, 255, 0.1)',
                },
            },
        },
        MuiDialog: {
            styleOverrides: {
                paper: {
                    backgroundColor: '#141414',
                    border: '1px solid rgba(255, 255, 255, 0.14)',
                    boxShadow: '0 24px 64px rgba(0, 0, 0, 0.85)',
                    borderRadius: '10px',
                },
            },
        },
        MuiAccordion: {
            styleOverrides: {
                root: {
                    backgroundColor: 'transparent',
                    backgroundImage: 'none',
                    border: 'none',
                    borderBottom: '1px solid rgba(255, 255, 255, 0.08)',
                    boxShadow: 'none',
                    '&::before': { display: 'none' },
                },
            },
        },
        MuiTooltip: {
            styleOverrides: {
                tooltip: {
                    backgroundColor: '#141414',
                    color: '#F5F5F5',
                    border: '1px solid rgba(255, 255, 255, 0.12)',
                    fontFamily: 'var(--font-mono), monospace',
                    fontSize: '11px',
                },
            },
        },
        MuiChip: {
            styleOverrides: {
                root: {
                    fontFamily: 'var(--font-mono), monospace',
                    fontSize: '11px',
                },
            },
        },
        MuiLinearProgress: {
            styleOverrides: {
                root: {
                    backgroundColor: 'rgba(255, 255, 255, 0.08)',
                    borderRadius: 999,
                    height: 4,
                },
                bar: {
                    backgroundColor: '#C2EAE0',
                    borderRadius: 999,
                },
            },
        },
    },
});
