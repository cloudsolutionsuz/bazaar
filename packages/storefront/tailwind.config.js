/** @type {import('tailwindcss').Config} */
export default {
  content: ["./index.html", "./src/**/*.{js,ts,jsx,tsx}"],
  theme: {
    extend: {
      colors: {
        // Each shade resolves to a CSS variable set per-tenant in Layout.tsx (see
        // utils/colorPalette.ts), falling back to the original palette when a
        // tenant has no custom theme color.
        clay: {
          50: "var(--brand-50, #eef6f4)",
          100: "var(--brand-100, #d3e8e2)",
          200: "var(--brand-200, #aed7c8)",
          300: "var(--brand-300, #7fc0aa)",
          400: "var(--brand-400, #4da388)",
          500: "var(--brand-500, #1f7a64)",
          600: "var(--brand-600, #19654f)",
          700: "var(--brand-700, #144f3e)",
          800: "var(--brand-800, #0f3c30)",
          900: "var(--brand-900, #0a2820)",
        },
        sand: {
          50: "var(--surface-50, #f5faf8)",
          100: "var(--surface-100, #e8f3ef)",
          200: "var(--surface-200, #d6e9e2)",
        },
      },
      fontFamily: {
        display: ["Georgia", "Cambria", "'Times New Roman'", "serif"],
      },
    },
  },
  plugins: [],
};
