/** @type {import('tailwindcss').Config} */
module.exports = {
  content: [
    "./app/**/*.{js,ts,jsx,tsx}",
    "./components/**/*.{js,ts,jsx,tsx}",
  ],
  theme: {
    extend: {
      colors: {
        // Brand blue — primary actions, links, focus rings
        blue: {
          50:  '#EFF6FF',
          100: '#DBEAFE',
          200: '#BFDBFE',
          300: '#93C5FD',
          400: '#60A5FA',
          500: '#3B82F6',
          600: '#2563EB',
          700: '#1D4ED8',
          800: '#1E40AF',
          900: '#1E3A8A',
        },
        // Brand purple — accents, secondary actions
        purple: {
          50:  '#F5F3FF',
          100: '#EDE9FE',
          200: '#DDD6FE',
          400: '#A78BFA',
          500: '#8B5CF6',
          600: '#7C3AED',
          700: '#6D28D9',
        },
        // Cyan — code highlights, terminal, running states
        cyan: {
          400: '#22D3EE',
          500: '#06B6D4',
          600: '#0891B2',
        },
        // Slate — neutral text, borders, backgrounds
        // Slate has a slight blue undertone that pairs with the brand
        slate: {
          50:  '#F8FAFC',
          100: '#F1F5F9',
          200: '#E2E8F0',
          300: '#CBD5E1',
          400: '#94A3B8',
          500: '#64748B',
          600: '#475569',
          700: '#334155',
          800: '#1E293B',
          900: '#0F172A',
        },
        // Navy — dark backgrounds, code blocks
        navy: '#0F172A',
        'navy-mid': '#1E293B',
        // Page background — very faint blue tint, not plain white
        canvas: '#FAFBFF',
      },
      fontFamily: {
        sans: [
          '-apple-system', 'BlinkMacSystemFont', 'Inter',
          'Segoe UI', 'system-ui', 'sans-serif',
        ],
        mono: [
          'JetBrains Mono', 'Menlo', 'Monaco', 'Consolas',
          'Liberation Mono', 'monospace',
        ],
      },
      // Tighter letter spacing for display text
      letterSpacing: {
        tighter: '-0.03em',
        tight:   '-0.015em',
        normal:  '0',
        wide:    '0.04em',
      },
    },
  },
  plugins: [],
}