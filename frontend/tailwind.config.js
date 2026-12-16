/** @type {import('tailwindcss').Config} */
module.exports = {
    darkMode: 'class',
    content: [
        './src/pages/**/*.{js,ts,jsx,tsx,mdx}',
        './src/components/**/*.{js,ts,jsx,tsx,mdx}',
        './src/app/**/*.{js,ts,jsx,tsx,mdx}',
    ],
    theme: {
        extend: {
            colors: {
                // Architectural Obsidian-Indigo Zero-White Dark Tokens
                'canvas': '#07080D',
                'surface': '#0E1019',
                'band': '#141538',
                'elevated': '#181C32',
                'focus-card': '#1E223D',
                'inset-soft': '#232744',
                'code-well': '#090B12',
                'hairline': '#1F2233',
                'rail-indigo': '#323663',
                'ink': '#EEF1FA',
                'ink-secondary': '#9BA3BC',
                'ink-muted': '#666F8D',
                'indigo-cta': '#6366F1',
                'indigo-hover': '#7C3AED',
                'vermilion': '#FF5543',
                'emerald-tag': '#34D399',
                'emerald-dot': '#2EFF7B',
                'periwinkle': '#93C5FD',
                // Compatibility aliases pointing cleanly to dark tokens
                'bg-primary': 'var(--bg-canvas)',
                'bg-surface': 'var(--bg-surface)',
                'bg-elevated': 'var(--bg-elevated)',
                'accent-primary': 'var(--accent-indigo)',
                'accent-secondary': 'var(--accent-emerald)',
                'text-primary': 'var(--text-primary)',
                'text-secondary': 'var(--text-secondary)',
                'text-muted': 'var(--text-muted)',
                'border-color': 'var(--border-color)',
            },
            fontFamily: {
                display: ['var(--font-display)', 'Space Grotesk', 'system-ui', 'sans-serif'],
                headline: ['var(--font-display)', 'Space Grotesk', 'system-ui', 'sans-serif'],
                sans: ['var(--font-sans)', 'Inter', 'system-ui', 'sans-serif'],
                mono: ['var(--font-mono)', 'JetBrains Mono', 'monospace'],
                label: ['var(--font-mono)', 'JetBrains Mono', 'monospace'],
            },
            borderRadius: {
                sharp: '0px',
                ctrl: '2px',
                cta: '4px',
            },
        },
    },
    plugins: [],
};
