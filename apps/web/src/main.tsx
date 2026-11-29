import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { createBrowserRouter } from "react-router";
import { App, createQueryClient, routes } from "./app.js";
import { initI18n } from "./i18n/index.js";
import "./styles/globals.css";

async function start() {
  // Mock mode (`pnpm --filter @agentloom/web dev:mock`): MSW answers the Studio API (§21.4).
  if (import.meta.env.MODE === "mock") {
    const { startMockWorker } = await import("./mocks/browser.js");
    await startMockWorker();
  }
  initI18n();
  const root = document.getElementById("root");
  if (!root) return;
  createRoot(root).render(
    <StrictMode>
      <App router={createBrowserRouter(routes)} queryClient={createQueryClient()} />
    </StrictMode>,
  );
}

void start();
