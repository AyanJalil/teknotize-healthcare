const defaultTheme = require('tailwindcss/defaultTheme');

/** @type {import('tailwindcss').Config} */
module.exports = {
  content: ['./index.html', './src/**/*.{js,ts,jsx,tsx}'],
  theme: {
    screens: {
      xsm: '425px',
      ...defaultTheme.screens,
    },
    extend: {
      fontFamily: {
        sans: ['Inter', ...defaultTheme.fontFamily.sans],
      },
      colors: {
        // Brand: clinical teal. Every page uses these as inline utility
        // classes (bg-primary, text-primary-700 ...), never custom CSS.
        primary: {
          DEFAULT: '#0F766E',
          50: '#F0FDFA',
          100: '#CCFBF1',
          200: '#99F6E4',
          300: '#5EEAD4',
          500: '#14B8A6',
          600: '#0D9488',
          700: '#0F766E',
          800: '#115E59',
          900: '#134E4A',
        },
        black: '#1C2434',
        body: '#64748B',
        stroke: '#E2E8F0',
        whiten: '#F1F5F9',
        success: '#219653',
        danger: '#D34053',
        warning: '#FFA70B',
      },
      boxShadow: {
        card: '0px 1px 3px rgba(0, 0, 0, 0.08)',
        default: '0px 8px 13px -3px rgba(0, 0, 0, 0.07)',
      },
      zIndex: {
        999: '999',
        9999: '9999',
      },
    },
  },
  plugins: [],
};
