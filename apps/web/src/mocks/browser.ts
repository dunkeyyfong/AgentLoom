import { setupWorker } from "msw/browser";
import { createMockHandlers } from "./handlers.js";

/** Starts MSW in the browser (mock mode only; the worker script lives in `mock-public/`). */
export async function startMockWorker(): Promise<void> {
  const worker = setupWorker(...createMockHandlers().handlers);
  await worker.start({ onUnhandledFrame: "bypass", quiet: true });
}
