/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,ts,jsx,tsx}'],
  theme: {
    extend: {
      colors: {
        teal: {
          deep: '#0B625B',
          hover: '#084D47',
          muted: '#157A71',
          tint: '#E6F1EF',
        },
        ivory: {
          warm: '#E9E2D3',
          soft: '#F5F1E8',
          paper: '#FBF9F4',
        },
        saffron: {
          DEFAULT: '#E99A36',
          soft: '#FDF3E4',
          dark: '#B87216',
        },
        sage: {
          soft: '#B9D8CF',
          deep: '#2E6F5E',
        },
        terracotta: {
          DEFAULT: '#A95F4C',
          soft: '#F8ECE9',
          dark: '#864838',
        },
        ink: {
          primary: '#162422',
          secondary: '#455754',
          muted: '#6E7E7B',
        },
      },
      fontFamily: {
        sans: [
          'Manrope',
          'Inter',
          'Noto Sans Devanagari',
          'Noto Sans Bengali',
          'Noto Sans Gujarati',
          'Noto Sans Kannada',
          'Noto Sans Malayalam',
          'Noto Sans Oriya',
          'Noto Sans Gurmukhi',
          'Noto Sans Tamil',
          'Noto Sans Telugu',
          'Noto Sans Arabic',
          'system-ui',
          'sans-serif',
        ],
        display: [
          'Manrope',
          'Inter',
          'Noto Sans Devanagari',
          'Noto Sans Bengali',
          'Noto Sans Gujarati',
          'Noto Sans Kannada',
          'Noto Sans Malayalam',
          'Noto Sans Oriya',
          'Noto Sans Gurmukhi',
          'Noto Sans Tamil',
          'Noto Sans Telugu',
          'Noto Sans Arabic',
          'sans-serif',
        ],
      },
      boxShadow: {
        card: '0 2px 12px rgba(11, 98, 91, 0.06), 0 1px 3px rgba(22, 36, 34, 0.04)',
        elevated: '0 12px 32px rgba(11, 98, 91, 0.10), 0 2px 8px rgba(22, 36, 34, 0.05)',
      },
      borderRadius: {
        card: '1rem',
        pill: '9999px',
      },
    },
  },
  plugins: [],
};
