import type { Config } from "tailwindcss";

const config: Config = {
  content: ["./src/**/*.{js,ts,jsx,tsx,mdx}"],
  theme: {
    extend: {
      colors: {
        ink: "#080c14",
        panel: "#0e1420",
        line: "#202a3a",
        electric: "#4388ff",
      },
      boxShadow: {
        glow: "0 0 42px rgba(67, 136, 255, 0.16)",
      },
    },
  },
  plugins: [],
};

export default config;
