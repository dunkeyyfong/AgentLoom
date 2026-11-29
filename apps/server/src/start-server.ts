import { mkdir } from "node:fs/promises";
import type { AddressInfo } from "node:net";
import { serve } from "@hono/node-server";
import { createApp } from "./create-app.js";
import type { ServerConfig } from "./load-config.js";
import { type Keychain, type MasterKeySource, resolveMasterKey } from "./master-key.js";
import { createOsKeychain } from "./os-keychain.js";

export interface RunningServer {
  /** Address to open in a browser (`0.0.0.0` is shown as `127.0.0.1`). */
  url: string;
  port: number;
  /** Where the master key for saved secrets came from. */
  masterKeySource: MasterKeySource;
  /** Set when the master key had to fall back to a file (log it once). */
  masterKeyWarning?: string;
  close(): Promise<void>;
}

export interface StartOptions {
  env?: Readonly<Record<string, string | undefined>>;
  /** `agentloom serve --headless`: only AGENTLOOM_MASTER_KEY is accepted. */
  headless?: boolean;
  /** Default: the OS keychain; tests pass a fake. `null` = no keychain. */
  keychain?: Keychain | null;
}

function displayUrl(host: string, port: number): string {
  const h = host === "0.0.0.0" || host === "::" ? "127.0.0.1" : host;
  return `http://${h.includes(":") && !h.startsWith("[") ? `[${h}]` : h}:${port}`;
}

/**
 * Creates the data dir, resolves the master key (refusing to start without one in headless mode),
 * then listens. Resolves once the port is bound.
 */
export async function startServer(
  config: ServerConfig,
  opts: StartOptions = {},
): Promise<RunningServer> {
  await mkdir(config.dataDir, { recursive: true });
  const master = await resolveMasterKey({
    env: opts.env ?? process.env,
    dataDir: config.dataDir,
    headless: opts.headless ?? false,
    keychain: opts.keychain === null ? undefined : (opts.keychain ?? createOsKeychain()),
  });
  const app = createApp();
  return new Promise((resolvePromise, reject) => {
    const server = serve(
      { fetch: app.fetch, port: config.port, hostname: config.host },
      (info: AddressInfo) => {
        server.off("error", reject);
        resolvePromise({
          url: displayUrl(config.host, info.port),
          port: info.port,
          masterKeySource: master.source,
          ...(master.warning ? { masterKeyWarning: master.warning } : {}),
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
