import { mkdir } from "node:fs/promises";
import type { AddressInfo } from "node:net";
import { serve } from "@hono/node-server";
import { createApp } from "./create-app.js";
import type { ServerConfig } from "./load-config.js";

export interface RunningServer {
  /** Address to open in a browser (`0.0.0.0` is shown as `127.0.0.1`). */
  url: string;
  port: number;
  close(): Promise<void>;
}

function displayUrl(host: string, port: number): string {
  const h = host === "0.0.0.0" || host === "::" ? "127.0.0.1" : host;
  return `http://${h.includes(":") && !h.startsWith("[") ? `[${h}]` : h}:${port}`;
}

/** Creates the data dir, then listens. Resolves once the port is bound. */
export async function startServer(config: ServerConfig): Promise<RunningServer> {
  await mkdir(config.dataDir, { recursive: true });
  const app = createApp();
  return new Promise((resolvePromise, reject) => {
    const server = serve(
      { fetch: app.fetch, port: config.port, hostname: config.host },
      (info: AddressInfo) => {
        server.off("error", reject);
        resolvePromise({
          url: displayUrl(config.host, info.port),
          port: info.port,
          close: () =>
            new Promise<void>((done, fail) => {
              server.close((err) => (err ? fail(err) : done()));
              if ("closeAllConnections" in server) server.closeAllConnections();
            }),
        });
      },
    );
    server.once("error", reject);
  });
}
