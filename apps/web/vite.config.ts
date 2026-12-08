import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { defaultClientConditions, defineConfig } from "vite";

/** The AgentLoom server the dev proxy talks to (`pnpm dev` starts it on 4777). */
const SERVER = process.env.AGENTLOOM_SERVER_URL ?? "http://127.0.0.1:4777";

export default defineConfig(({ mode }) => ({
  plugins: [react(), tailwindcss()],
  // Mock mode serves the MSW worker script; production builds never ship it.
  publicDir: mode === "mock" ? "mock-public" : "public",
  // Workspace packages resolve to their TypeScript sources (no build step needed in dev).
  resolve: { conditions: ["@agentloom/source", ...defaultClientConditions] },
  // The shell bundle (React, router, Query, zod schemas) is ~650 kB before gzip; the editor is split.
  build: { outDir: "dist/studio", emptyOutDir: true, sourcemap: true, chunkSizeWarningLimit: 800 },
  server: {
    port: 5173,
    proxy: {
      // The server refuses foreign `Origin`s (security.md §2): present the server's own origin.
      "/api": { target: SERVER, changeOrigin: true, ws: true, headers: { origin: SERVER } },
    },
  },
}));
