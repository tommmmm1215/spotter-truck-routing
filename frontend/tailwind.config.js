/** @type {import('tailwindcss').Config} */
export default {
  darkMode: ['selector', '[data-theme="dark"]'],
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      fontFamily: {
        sans: ['"Plus Jakarta Sans"', 'ui-sans-serif', 'system-ui', 'sans-serif'],
      },
      colors: {
        canvas: 'var(--canvas)',
        panel: 'var(--panel)',
        line: 'var(--panel-border)',
        input: 'var(--input)',
        hover: 'var(--hover)',
        ink: { DEFAULT: 'var(--text)', 2: 'var(--text-2)', 3: 'var(--text-3)' },
        coral: { DEFAULT: '#E85535', hover: '#D44627', soft: 'var(--coral-soft)', text: 'var(--coral-text)' },
        route: { 1: 'var(--route-1)', 2: 'var(--route-2)', 3: 'var(--route-3)' },
        tier: {
          0: 'var(--tier-0)',
          1: 'var(--tier-1)',
          2: 'var(--tier-2)',
          3: 'var(--tier-3)',
          4: 'var(--tier-4)',
          na: 'var(--tier-na)',
        },
      },
    },
  },
  plugins: [],
};
