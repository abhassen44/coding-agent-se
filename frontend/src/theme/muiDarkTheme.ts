'use client';

import { createTheme } from '@mui/material/styles';

/**
 * Obsidian 3D Motion Dark Theme for Material UI v9 (Frontend 2).
 * Keeps all surfaces deeply dark (#05060B -> #0E111A -> #151A28) with crisp luminous rims.
 */
export const muiDarkTheme = createTheme({
    palette: {
        mode: 'dark',
        primary: {
            main: '#6366F1',
            light: '#818CF8',
            dark: '#4F46E5',
            contrastText: '#EEF1FA',
        },
        secondary: {
            main: '#22D3EE',
            light: '#67E8F9',
            dark: '#06B6D4',
            contrastText: '#05060B',
        },
        success: {
            main: '#34D399',
            contrastText: '#05060B',
        },
        error: {
            main: '#FF5543',
            contrastText: '#EEF1FA',
        },
        warning: {
            main: '#F59E0B',
            contrastText: '#05060B',
        },
        background: {
            default: '#05060B',
            paper: '#0E111A',
        },
        text: {
            primary: '#EEF1FA',
            secondary: '#9BA3BC',
            disabled: '#666F8D',
        },
        divider: 'rgba(148, 163, 184, 0.16)',
    },
    shape: {
        borderRadius: 8,
    },
    typography: {
        fontFamily: 'var(--font-sans), Inter, system-ui, sans-serif',
        h1: { fontFamily: 'var(--font-display), Space Grotesk, system-ui, sans-serif', fontWeight: 500 },
        h2: { fontFamily: 'var(--font-display), Space Grotesk, system-ui, sans-serif', fontWeight: 500 },
        h3: { fontFamily: 'var(--font-display), Space Grotesk, system-ui, sans-serif', fontWeight: 500 },
        h4: { fontFamily: 'var(--font-display), Space Grotesk, system-ui, sans-serif', fontWeight: 500 },
        button: {
            textTransform: 'none',
            fontWeight: 500,
        },
    },
    components: {
        MuiPaper: {
            styleOverrides: {
                root: {
                    backgroundColor: '#0E111A',
                    backgroundImage: 'none',
                    border: '1px solid rgba(148, 163, 184, 0.16)',
                },
            },
        },
        MuiDialog: {
            styleOverrides: {
                paper: {
                    backgroundColor: '#0E111A',
                    border: '1px solid rgba(99, 102, 241, 0.35)',
                    boxShadow: '0 24px 64px rgba(0, 0, 0, 0.72)',
                    backdropFilter: 'blur(16px)',
                },
            },
        },
        MuiAccordion: {
            styleOverrides: {
                root: {
                    backgroundColor: '#0E111A',
                    backgroundImage: 'none',
                    border: '1px solid rgba(148, 163, 184, 0.14)',
                    boxShadow: 'none',
                    '&::before': { display: 'none' },
                },
            },
        },
        MuiTooltip: {
            styleOverrides: {
                tooltip: {
                    backgroundColor: '#151A28',
                    color: '#EEF1FA',
                    border: '1px solid rgba(99, 102, 241, 0.35)',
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
                    backgroundColor: 'rgba(148, 163, 184, 0.12)',
                    borderRadius: 999,
                    height: 6,
                },
                bar: {
                    background: 'linear-gradient(90deg, #6366F1 0%, #22D3EE 65%, #34D399 100%)',
                    borderRadius: 999,
                },
            },
        },
    },
});
