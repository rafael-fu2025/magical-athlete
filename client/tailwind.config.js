/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      fontFamily: {
        display: ['"Archivo Black"', '"Space Grotesk"', 'system-ui', 'sans-serif'],
        sans: ['"Plus Jakarta Sans"', 'system-ui', 'sans-serif'],
        mono: ['"JetBrains Mono"', 'ui-monospace', 'monospace'],
      },
      colors: {
        ink: '#111114',
        paper: '#F7F3EA',
        vermilion: '#F04523',
        cobalt: '#2D88DF',
        kelly: '#209E4F',
        marigold: '#F7C927',
        orchid: '#E383B8',
        plum: '#9366CC',
      },
    },
  },
  plugins: [],
};
