import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    coverage: {
      provider: "v8",
      include: ["src/**/*.ts"],
      exclude: ["src/index.ts"],
      // ROADMAP M0 exit gate: >= 90% line coverage for schema, expr and db.
      thresholds: { lines: 90, functions: 90, branches: 85, statements: 90 },
    },
  },
});
