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
                // Volumetric Obsidian-Indigo-Cyan Dark Tokens (Frontend 2)
                'canvas': '#05060B',
                'surface': '#0E111A',
                'band': '#101426',
                'elevated': '#151A28',
                'focus-card': '#1A2033',
                'inset-soft': '#1E253D',
                'code-well': '#090B12',
                'hairline': '#1D2234',
                'rail-indigo': '#2E3658',
                'ink': '#EEF1FA',
                'ink-secondary': '#9BA3BC',
                'ink-muted': '#666F8D',
                'indigo-cta': '#6366F1',
                'indigo-hover': '#7C3AED',
                'cyan-glow': '#22D3EE',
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
                ctrl: '6px',
                cta: '8px',
                glass: '12px',
            },
        },
    },
    plugins: [],
};
