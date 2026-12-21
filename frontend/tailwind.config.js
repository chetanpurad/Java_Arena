const token = (name) => `rgb(var(--${name}) / <alpha-value>)`;

/** @type {import('tailwindcss').Config} */
export default {
  darkMode: 'class',
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: {
        // Neutral foundation + one accent. All values are CSS variables (see index.css)
        // so light and dark themes share the same class names.
        bg: token('bg'),
        surface: token('surface'),
        subtle: token('subtle'),
        muted: token('muted'),
        border: token('border'),
        strong: token('border-strong'),
        ink: token('ink'),
        fg: token('fg'),
        dim: token('fg-dim'),
        faint: token('fg-faint'),
        accent: { DEFAULT: token('accent'), fg: token('accent-fg'), soft: token('accent-soft'), text: token('accent-text') },
        success: { DEFAULT: token('success'), soft: token('success-soft') },
        warning: { DEFAULT: token('warning'), soft: token('warning-soft') },
        danger: { DEFAULT: token('danger'), soft: token('danger-soft') },
        info: { DEFAULT: token('info'), soft: token('info-soft') },
        editor: token('editor'),
      },
      fontFamily: {
        sans: ['Inter', 'ui-sans-serif', 'system-ui', '-apple-system', 'Segoe UI', 'Roboto', 'sans-serif'],
        mono: ['"JetBrains Mono"', 'ui-monospace', 'SFMono-Regular', 'Menlo', 'Consolas', 'monospace'],
      },
      // Big, soft corners everywhere.
      borderRadius: { sm: '6px', DEFAULT: '8px', md: '12px', lg: '14px', xl: '20px', '2xl': '26px' },
      fontSize: { '2xs': ['0.6875rem', '1rem'] },
      boxShadow: {
        card: 'inset 0 1px 0 rgb(255 255 255 / 0.04), 0 10px 30px -16px rgb(0 0 0 / 0.9)',
        pop: '0 0 0 1px rgb(232 184 58 / 0.18), 0 30px 70px -20px rgb(0 0 0 / 0.95)',
      },
      keyframes: {
        'fade-in': { from: { opacity: '0' }, to: { opacity: '1' } },
        'slide-up': { from: { opacity: '0', transform: 'translateY(6px)' }, to: { opacity: '1', transform: 'none' } },
        'scale-in': { from: { opacity: '0', transform: 'scale(0.97)' }, to: { opacity: '1', transform: 'none' } },
      },
      animation: {
        'fade-in': 'fade-in 150ms ease-out',
        'slide-up': 'slide-up 200ms ease-out',
        'scale-in': 'scale-in 150ms ease-out',
      },
    },
  },
  plugins: [],
};
