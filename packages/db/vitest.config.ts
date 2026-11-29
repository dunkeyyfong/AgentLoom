import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    // PGlite (in-process Postgres) runs every migration per test file; Windows CI runners need
    // well over the 5 s default (every-table timed out there on 2026-11-29).
    testTimeout: 30_000,
    // beforeAll creates PGlite and runs migrations: 10 s default was too short on Windows CI.
    hookTimeout: 60_000,
    coverage: {
      provider: "v8",
      include: ["src/**/*.ts"],
      exclude: ["src/index.ts"],
      // ROADMAP M0 exit gate: >= 90% line coverage for schema, expr and db.
      thresholds: { lines: 90, functions: 90, branches: 85, statements: 90 },
    },
  },
});
