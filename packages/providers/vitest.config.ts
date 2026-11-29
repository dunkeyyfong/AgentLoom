import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    coverage: {
      provider: "v8",
      include: ["src/**/*.ts"],
      exclude: ["src/index.ts"],
      // Providers: >= 90% lines (adapters are contract-tested with recorded fixtures).
      thresholds: { lines: 90, functions: 90, branches: 85, statements: 90 },
    },
  },
});
