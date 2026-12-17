import type { Config } from "tailwindcss";

const config: Config = {
  content: ["./src/**/*.{js,ts,jsx,tsx,mdx}"],
  theme: {
    extend: {
      colors: {
        canvas: "var(--bg-canvas)",
        surface: "var(--bg-surface)",
        elevated: "var(--bg-elevated)",
        background: "var(--bg-canvas)",
        foreground: "var(--fg-primary)",
        card: "var(--bg-surface)",
        ink: "var(--fg-primary)",
        muted: "var(--fg-muted)",
        "muted-foreground": "var(--fg-muted)",
        "secondary-foreground": "var(--fg-muted)",
        border: "var(--border-subtle)",
        input: "var(--border-subtle)",
        primary: "var(--accent-primary)",
        accent: "var(--accent-primary)",
        "accent-fg": "var(--accent-fg)",
        success: "var(--status-success)",
        warning: "var(--status-warning)",
        destructive: "var(--status-danger)",
        danger: "var(--status-danger)",
      },
      fontFamily: {
        sans: ["var(--font-sans)", "system-ui", "sans-serif"],
        mono: ["var(--font-mono)", "monospace"],
      },
    },
  },
  plugins: [],
};

export default config;
