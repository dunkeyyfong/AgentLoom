import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    // Property tests run many SQLite-backed engines; Windows CI runners are slow (5 s was too short).
    testTimeout: 30_000,
    coverage: {
      provider: "v8",
      include: ["src/**/*.ts"],
      exclude: ["src/index.ts"],
      // Engine core: >= 90% lines (packages/engine/AGENTS.md tests).
      thresholds: { lines: 90, functions: 90, branches: 85, statements: 90 },
    },
  },
});
