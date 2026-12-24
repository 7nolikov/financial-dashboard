import type { Config } from 'tailwindcss';
import defaultTheme from 'tailwindcss/defaultTheme';

const token = (name: string) => `hsl(var(--${name}) / <alpha-value>)`;

const config: Config = {
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      fontFamily: { sans: ['"Figtree Variable"', ...defaultTheme.fontFamily.sans] },
      colors: {
        background: token('background'),
        foreground: token('foreground'),
        card: token('card'),
        primary: { DEFAULT: token('primary'), foreground: token('primary-foreground') },
        muted: { DEFAULT: token('muted'), foreground: token('muted-foreground') },
        accent: { DEFAULT: token('accent'), foreground: token('accent-foreground') },
        border: token('border'),
        ring: token('ring'),
        good: { DEFAULT: token('good'), soft: token('good-soft') },
        care: { DEFAULT: token('care'), soft: token('care-soft') },
        short: { DEFAULT: token('short'), soft: token('short-soft') },
      },
      borderRadius: { lg: 'var(--radius)' },
      boxShadow: { card: '0 1px 2px rgb(16 32 28 / 0.05), 0 6px 20px -10px rgb(16 32 28 / 0.12)' },
    },
  },
  plugins: [],
};
export default config;
