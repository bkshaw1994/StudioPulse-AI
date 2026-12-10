import type { Config } from "tailwindcss";

const config: Config = {
  content: [
    "./src/pages/**/*.{js,ts,jsx,tsx,mdx}",
    "./src/components/**/*.{js,ts,jsx,tsx,mdx}",
    "./src/app/**/*.{js,ts,jsx,tsx,mdx}",
  ],
  theme: {
    extend: {
      colors: {
        studio: {
          bg: "rgb(var(--studio-bg) / <alpha-value>)",
          surface: "rgb(var(--studio-surface) / <alpha-value>)",
          elevated: "rgb(var(--studio-elevated) / <alpha-value>)",
          border: "rgb(var(--studio-border) / <alpha-value>)",
          ink: "rgb(var(--studio-ink) / <alpha-value>)",
          muted: "rgb(var(--studio-muted) / <alpha-value>)",
          accent: "rgb(var(--studio-accent) / <alpha-value>)",
          "accent-ink": "rgb(var(--studio-accent-ink) / <alpha-value>)",
          pulse: "rgb(var(--studio-pulse) / <alpha-value>)",
          emerald: "rgb(var(--studio-emerald) / <alpha-value>)",
          amber: "rgb(var(--studio-amber) / <alpha-value>)",
          rose: "rgb(var(--studio-rose) / <alpha-value>)",
        },
      },
      fontFamily: {
        sans: ["var(--font-inter)", "system-ui", "sans-serif"],
        mono: ["var(--font-jetbrains)", "ui-monospace", "monospace"],
      },
    },
  },
  plugins: [],
};

export default config;
