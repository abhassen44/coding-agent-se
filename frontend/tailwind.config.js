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
                canvas: '#090802',
                hero: '#000000',
                surface: '#0B0B0B',
                sidebar: '#0E0E0F',
                band: '#0F0F0F',
                elevated: '#141414',
                deck: '#1A1A1A',
                banner: '#1C1B16',
                bone: '#F5F5F5',
                ink: '#F2F0EA',
                mint: '#C2EAE0',
                go: '#2CE890',
                vermilion: '#FF4D55',
                amber: '#E8CB2C',
                // Compatibility aliases pointing cleanly to dark tokens
                'bg-primary': 'var(--bg-canvas)',
                'bg-surface': 'var(--bg-surface)',
                'bg-elevated': 'var(--bg-elevated)',
                'accent-primary': 'var(--accent-mint)',
                'accent-secondary': 'var(--accent-go)',
                'text-primary': 'var(--text-primary)',
                'text-secondary': 'var(--text-secondary)',
                'text-muted': 'var(--text-muted)',
                'border-color': 'var(--border-color)',
            },
            fontFamily: {
                display: ['var(--font-display)', 'Geist', 'system-ui', 'sans-serif'],
                headline: ['var(--font-display)', 'Geist', 'system-ui', 'sans-serif'],
                sans: ['var(--font-sans)', 'Inter', 'system-ui', 'sans-serif'],
                mono: ['var(--font-mono)', 'Geist Mono', 'JetBrains Mono', 'monospace'],
                label: ['var(--font-mono)', 'Geist Mono', 'JetBrains Mono', 'monospace'],
            },
            borderRadius: {
                sharp: '2px',
                ctrl: '6px',
                cta: '6px',
                card: '8px',
                glass: '12px',
            },
        },
    },
    plugins: [],
};
