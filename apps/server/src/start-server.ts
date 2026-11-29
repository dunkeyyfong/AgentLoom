import { mkdir } from "node:fs/promises";
import type { AddressInfo } from "node:net";
import { createRuntime, type Runtime } from "@agentloom/core";
import { serve } from "@hono/node-server";
import { createNodeWebSocket } from "@hono/node-ws";
import { Hono } from "hono";
import { createApp } from "./create-app.js";
import type { ServerConfig } from "./load-config.js";
import { type Keychain, type MasterKeySource, resolveMasterKey } from "./master-key.js";
import { createOsKeychain } from "./os-keychain.js";
import { createStudioAuth } from "./studio/studio-auth.js";

export interface RunningServer {
  /** Address to open in a browser (`0.0.0.0` is shown as `127.0.0.1`). */
  url: string;
  port: number;
  runtime: Runtime;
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
  /** Adds the `fake` provider (tests / E2E; env `AGENTLOOM_FAKE_PROVIDER=1`). */
  fakeProvider?: boolean;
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
  const env = opts.env ?? process.env;
  const master = await resolveMasterKey({
    env,
    dataDir: config.dataDir,
    headless: opts.headless ?? false,
    keychain: opts.keychain === null ? undefined : (opts.keychain ?? createOsKeychain()),
  });
  const runtime = await createRuntime({
    dataDir: config.dataDir,
    dbUrl: env.AGENTLOOM_DB_URL,
    masterKey: master.key,
    fakeProvider: opts.fakeProvider ?? env.AGENTLOOM_FAKE_PROVIDER === "1",
  });
  const auth = await createStudioAuth({
    required: config.auth,
    dataDir: config.dataDir,
    password: env.AGENTLOOM_PASSWORD,
  });
  // node-ws needs the app that receives upgrades; the real app is mounted into it.
  const outer = new Hono();
  const { injectWebSocket, upgradeWebSocket, wss } = createNodeWebSocket({ app: outer });
  const allowedOrigins = (env.AGENTLOOM_ALLOWED_ORIGINS ?? "")
    .split(",")
    .map((o) => o.trim())
    .filter(Boolean);
  outer.route("/", createApp({ studio: { runtime, auth, upgradeWebSocket, allowedOrigins } }));
  runtime.startWorker();
  const app = outer;
  return new Promise((resolvePromise, reject) => {
    const onError = (err: Error) => {
      void runtime.close();
      reject(err);
    };
    const server = serve(
      { fetch: app.fetch, port: config.port, hostname: config.host },
      (info: AddressInfo) => {
        server.off("error", onError);
        resolvePromise({
          url: displayUrl(config.host, info.port),
          port: info.port,
          runtime,
          masterKeySource: master.source,
          ...(master.warning ? { masterKeyWarning: master.warning } : {}),
          close: () =>
            new Promise<void>((done, fail) => {
              server.close((err) => (err ? fail(err) : done()));
              if ("closeAllConnections" in server) server.closeAllConnections();
              // Upgraded sockets are not HTTP connections: an open Studio tab would block close.
              for (const client of wss.clients) client.terminate();
            }).finally(() => runtime.close()),
        });
      },
    );
    injectWebSocket(server);
    server.once("error", onError);
  });
}
