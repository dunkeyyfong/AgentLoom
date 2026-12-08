import { defineConfig } from "@playwright/test";

const baseURL = "http://127.0.0.1:5178";

export default defineConfig({
  testDir: "./e2e",
  use: {
    baseURL,
    browserName: "chromium",
    locale: "en",
    viewport: { width: 1440, height: 900 },
  },
  webServer: {
    command: "pnpm dev:mock --host 127.0.0.1 --port 5178 --strictPort",
    url: baseURL,
  },
});
