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
        shelf: {
          bg: "#191923",
          card: "#242432",
          border: "#434353",
          amber: "#d2c3f1",
          amberHover: "#e2d6f7",
          emerald: "#10b981",
          danger: "#ef4444",
        },
      },
    },
  },
  plugins: [],
};
