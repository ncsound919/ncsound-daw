import { defineConfig } from "vitest/config";
import react from "@vitejs/plugin-react";

// Separate from vite.config.ts so the production bundle config stays untouched.
export default defineConfig({
  plugins: [react()],
  test: {
    environment: "jsdom",
    setupFiles: ["./src/test/setup.ts"],
    globals: false,
    restoreMocks: true,
    include: ["src/**/*.test.{ts,tsx}"],
    pool: "threads",
    poolOptions: { threads: { singleThread: true } },
    coverage: {
      provider: "v8",
      reporter: ["text", "json-summary", "json", "html"],
      // Coverage is a property of the shipped workspace, not of the build
      // scripts: test files, fixtures and the harness are excluded, the
      // generated route table is not (the bridge is tested against it).
      include: ["src/**/*.{ts,tsx}"],
      exclude: [
        "src/**/*.test.{ts,tsx}",
        "src/test/**",
        // Type declarations only: no executable code to measure.
        "src/types.ts",
      ],
      // The gate itself. Statements, branches, functions and lines all have to
      // hold at 90%; `npm run test:coverage` fails below any of them.
      thresholds: {
        statements: 90,
        branches: 90,
        functions: 90,
        lines: 90,
      },
    },
  },
});
