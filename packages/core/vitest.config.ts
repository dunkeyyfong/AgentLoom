import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    testTimeout: 30_000,
    coverage: {
      provider: "v8",
      include: ["src/**/*.ts"],
      exclude: ["src/index.ts"],
      // Runtime wiring has many optional branches (clock/env/log injection); lines stay ≥ 90.
      thresholds: { lines: 90, functions: 90, branches: 75, statements: 90 },
    },
  },
});
