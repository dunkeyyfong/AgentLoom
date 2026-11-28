import { defineConfig } from "drizzle-kit";

export default defineConfig({
  dialect: "postgresql",
  schema: "./src/dialect/pg/schema.ts",
  out: "./migrations/pg",
});
