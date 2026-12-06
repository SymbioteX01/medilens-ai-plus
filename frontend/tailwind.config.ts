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
          tint: '#E5F5EE',
        },
        emerald: {
          brand: '#087F5B',
          hover: '#066B4C',
          soft: '#E5F5EE',
        },
        ivory: {
          warm: '#E7E2D5',
          soft: '#F2EFE6',
          paper: '#F8F7F2',
        },
        mint: {
          soft: '#E5F5EE',
          border: '#BEE3D3',
        },
        saffron: {
          DEFAULT: '#F2B84B',
          soft: '#FEF7E7',
          dark: '#A66E0E',
        },
        sage: {
          soft: '#CBEAD9',
          deep: '#087F5B',
        },
        terracotta: {
          DEFAULT: '#B94A3E',
          soft: '#FBECEB',
          dark: '#8C332A',
        },
        ink: {
          primary: '#152B2A',
          secondary: '#435B59',
          muted: '#697F7D',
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
        card: '0 2px 12px rgba(11, 98, 91, 0.05), 0 1px 3px rgba(21, 43, 42, 0.04)',
        elevated: '0 12px 32px rgba(11, 98, 91, 0.09), 0 2px 8px rgba(21, 43, 42, 0.05)',
      },
      borderRadius: {
        card: '1rem',
        pill: '9999px',
      },
    },
  },
  plugins: [],
};
