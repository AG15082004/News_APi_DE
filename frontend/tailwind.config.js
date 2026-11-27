/** @type {import('tailwindcss').Config} */

// Apple-style neutral greys (Human Interface Guidelines system greys).
const grey = {
  50: '#f5f5f7',
  100: '#ececf0',
  200: '#dcdce1',
  300: '#c7c7cc',
  400: '#aeaeb2',
  500: '#8e8e93',
  600: '#6e6e73',
  700: '#48484a',
  800: '#2c2c2e',
  900: '#1d1d1f',
  950: '#0b0b0c',
};

export default {
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      fontFamily: {
        sans: ['-apple-system', 'BlinkMacSystemFont', '"SF Pro Text"', 'Inter', '"Segoe UI"', 'system-ui', 'sans-serif'],
        display: ['-apple-system', 'BlinkMacSystemFont', '"SF Pro Display"', 'Inter', '"Segoe UI"', 'system-ui', 'sans-serif'],
      },
      colors: {
        ink: grey,
        slate: grey, // existing slate-* utilities resolve to neutral Apple greys
        accent: { DEFAULT: '#007aff', soft: '#e5f1ff', strong: '#0062cc' },
        positive: { DEFAULT: '#34c759', soft: '#e8f8ec', strong: '#248a3d' },
        negative: { DEFAULT: '#ff3b30', soft: '#ffebea', strong: '#d70015' },
        neutral: { DEFAULT: '#8e8e93', soft: '#f2f2f7', strong: '#636366' },
        canvas: '#f5f5f7',
      },
      borderRadius: {
        xl: '14px',
        '2xl': '20px',
      },
      boxShadow: {
        card: '0 1px 2px rgba(0, 0, 0, 0.03), 0 6px 24px -8px rgba(0, 0, 0, 0.06)',
        lift: '0 12px 40px -12px rgba(0, 0, 0, 0.22), 0 2px 6px rgba(0, 0, 0, 0.04)',
        hover: '0 2px 4px rgba(0, 0, 0, 0.04), 0 16px 36px -12px rgba(0, 0, 0, 0.12)',
      },
      transitionTimingFunction: {
        apple: 'cubic-bezier(0.25, 0.1, 0.25, 1)',
        spring: 'cubic-bezier(0.32, 0.72, 0, 1)',
      },
      keyframes: {
        shimmer: { '100%': { transform: 'translateX(100%)' } },
        rise: { from: { opacity: '0', transform: 'translateY(10px) scale(0.995)' }, to: { opacity: '1', transform: 'none' } },
        'fade-in': { from: { opacity: '0' }, to: { opacity: '1' } },
        'sheet-in': { from: { transform: 'translateX(100%)' }, to: { transform: 'translateX(0)' } },
        'pop-in': { from: { opacity: '0', transform: 'translateY(4px) scale(0.97)' }, to: { opacity: '1', transform: 'none' } },
      },
      animation: {
        shimmer: 'shimmer 1.6s infinite',
        rise: 'rise 0.55s cubic-bezier(0.32, 0.72, 0, 1) both',
        'fade-in': 'fade-in 0.25s ease-out both',
        'sheet-in': 'sheet-in 0.45s cubic-bezier(0.32, 0.72, 0, 1) both',
        'pop-in': 'pop-in 0.18s cubic-bezier(0.32, 0.72, 0, 1) both',
      },
    },
  },
  plugins: [],
};
