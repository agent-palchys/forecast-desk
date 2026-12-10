import react from "@vitejs/plugin-react";
import { defineConfig } from "vitest/config";
export default defineConfig({
  plugins: [react()],
  test: {
    environment: "jsdom",
    coverage: {
      include: ["*.{ts,tsx}"],
      exclude: ["main.tsx", "**/*.test.*"],
      thresholds: { statements: 80, branches: 50, functions: 50, lines: 50 },
    },
  },
});
