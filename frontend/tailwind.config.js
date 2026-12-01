// Preserve the catalogue colours whenever a film has not supplied its palette.
function filmColour(token, fallback) {
  return `color-mix(in srgb, var(--film-${token}, ${fallback}) calc(<alpha-value> * 100%), transparent)`;
}

/** @type {import('tailwindcss').Config} */
export default {
  content: ["./index.html", "./src/**/*.{js,ts,jsx,tsx}"],
  theme: {
    extend: {
      fontFamily: {
        sans: ["DM Sans Variable", "system-ui", "sans-serif"],
        mono: ["ui-monospace", "monospace"],
      },
      colors: {
        slate: {
          100: filmColour("text", "#f1f5f9"),
          200: filmColour("text", "#e2e8f0"),
          300: filmColour("caption", "#cbd5e1"),
          400: filmColour("caption", "#94a3b8"),
          500: filmColour("muted", "#64748b"),
          600: filmColour("border", "#475569"),
          700: filmColour("border", "#334155"),
          800: filmColour("raised", "#1e293b"),
          900: filmColour("card", "#0f172a"),
          950: filmColour("base", "#020617"),
        },
        shelf: {
          bg: filmColour("base", "#191923"),
          card: filmColour("card", "#242432"),
          border: filmColour("border", "#434353"),
          amber: filmColour("accent", "#d2c3f1"),
          amberHover: filmColour("hover", "#e2d6f7"),
          emerald: "#10b981",
          danger: "#ef4444",
        },
      },
    },
  },
  plugins: [],
};
