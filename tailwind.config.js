const defaultTheme = require('tailwindcss/defaultTheme')

const token = (name) => `rgb(var(--${name}) / <alpha-value>)`

/** @type {import('tailwindcss').Config} */
module.exports = {
    darkMode: 'class',
    content: [
        './pages/**/*.{js,ts,jsx,tsx,mdx}',
        './components/**/*.{js,ts,jsx,tsx,mdx}',
        './app/**/*.{js,ts,jsx,tsx,mdx}',
    ],
    theme: {
        extend: {
            colors: {
                canvas: token('canvas'),
                surface: token('surface'),
                'surface-muted': token('surface-muted'),
                ink: token('ink'),
                'ink-muted': token('ink-muted'),
                'ink-subtle': token('ink-subtle'),
                line: token('line'),
                accent: token('accent'),
                'accent-strong': token('accent-strong'),
                'accent-solid': token('accent-solid'),
                'on-accent': token('on-accent'),
                ring: token('ring'),
            },
            fontFamily: {
                sans: ['var(--font-sans)', ...defaultTheme.fontFamily.sans],
                serif: ['var(--font-serif)', 'Georgia', 'Cambria', 'Times New Roman', 'serif'],
            },
        },
    },

    plugins: [
        require('@tailwindcss/typography'),
    ],
}
