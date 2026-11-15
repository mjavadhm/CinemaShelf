/** @type {import('tailwindcss').Config} */
export default {
  content: ["./index.html", "./src/**/*.{js,ts,jsx,tsx}"],
  theme: {
    extend: {
      fontFamily: {
        sans: ["Inter", "system-ui", "sans-serif"],
        mono: ["JetBrains Mono", "monospace"],
      },
      colors: {
        shelf: {
          bg: "#0b0d11",
          card: "#12151b",
          border: "#262c37",
          amber: "#e8b96c",
          amberHover: "#f4cb89",
          emerald: "#10b981",
          danger: "#ef4444",
        },
      },
    },
  },
  plugins: [],
};
