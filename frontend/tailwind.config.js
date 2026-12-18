/** @type {import('tailwindcss').Config} */
const v = (name) => `rgb(var(--${name}) / <alpha-value>)`;
export default {
  content: ['./app/**/*.{ts,tsx}', './src/**/*.{ts,tsx}'],
  // Claro por defecto; el oscuro solo con el interruptor manual (clase rk-dark en <html>).
  darkMode: ['selector', '.rk-dark'],
  theme: {
    extend: {
      colors: {
        // Tokens semánticos: cambian con el tema claro/oscuro (ver index.css).
        page: v('page'),
        card: v('card'),
        sunk: v('sunk'),
        ink: v('ink'),
        muted: v('muted'),
        line: v('line'),
        // Identidad sur de Chile: verde bosque, cobre tostado y neutros cálidos.
        forest: { DEFAULT: '#16302B', 800: '#1d3c36', 700: '#24493f', 300: '#9db5ad', 100: '#e3ece8' },
        copper: { DEFAULT: '#C86D51', 600: '#b05a40', soft: v('copper-soft') },
        // Estados semánticos.
        tomato: { DEFAULT: '#d1432f', 600: '#b3361f', soft: v('tomato-soft') },
        moss: { DEFAULT: '#2f855a', soft: v('moss-soft') },
        honey: { DEFAULT: '#c27c0e', soft: v('honey-soft') },
        // Compatibilidad con clases existentes: el "negro de marca" pasa a verde bosque.
        espresso: { DEFAULT: '#16302B', 700: '#24493f', 300: '#9db5ad', 100: '#e3ece8' },
        lila: { DEFAULT: '#C86D51', soft: v('copper-soft') },
      },
      fontFamily: {
        display: ['"Plus Jakarta Sans"', 'Inter', 'system-ui', 'sans-serif'],
        sans: ['"Plus Jakarta Sans"', 'Inter', 'system-ui', 'sans-serif'],
      },
    },
  },
  plugins: [],
};
