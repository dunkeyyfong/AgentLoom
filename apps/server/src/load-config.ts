import { homedir } from "node:os";
import { isAbsolute, join, resolve } from "node:path";
import { AgentLoomError } from "@agentloom/schema";
import { z } from "zod";

export const LOG_LEVELS = ["fatal", "error", "warn", "info", "debug", "trace", "silent"] as const;

export const ServerConfig = z.strictObject({
  port: z.number().int().min(0).max(65535),
  host: z.string().min(1),
  auth: z.boolean(),
  dataDir: z.string().min(1),
  logLevel: z.enum(LOG_LEVELS),
});
export type ServerConfig = z.infer<typeof ServerConfig>;

/** CLI flags (`agentloom start --port … --host … --data-dir …`); they win over env vars. */
export interface ConfigOverrides {
  port?: string | undefined;
  host?: string | undefined;
  dataDir?: string | undefined;
}

export type Env = Readonly<Record<string, string | undefined>>;

function invalid(setting: string, message: string, hint?: string): AgentLoomError {
  return new AgentLoomError({ code: "CONFIG_INVALID", message, hint, details: { setting } });
}

function pick(value: string | undefined): string | undefined {
  const v = value?.trim();
  return v === undefined || v === "" ? undefined : v;
}

/** `127.0.0.1`, any `127.x.x.x`, `::1` and `localhost` only accept connections from this machine. */
export function isLoopbackHost(host: string): boolean {
  const h = host.toLowerCase();
  return h === "localhost" || h === "::1" || h === "[::1]" || /^127(\.\d{1,3}){3}$/.test(h);
}

function parsePort(raw: string, setting: string): number {
  const port = /^\d{1,5}$/.test(raw) ? Number(raw) : Number.NaN;
  if (!(port >= 0 && port <= 65535)) {
    throw invalid(
      setting,
      `${setting} must be a port number 0-65535, got "${raw}"`,
      "Use 4777 (default).",
    );
  }
  return port;
}

function expandHome(path: string, home: string): string {
  if (path === "~") return home;
  if (path.startsWith("~/")) return join(home, path.slice(2));
  return isAbsolute(path) ? path : resolve(path);
}

/**
 * Server settings from env vars (packaging.md §3) and CLI flags. Throws `CONFIG_INVALID`, and refuses
 * a non-loopback host unless `AGENTLOOM_AUTH=on` (security.md, AGENTS.md §4).
 */
export function loadConfig(
  env: Env,
  overrides: ConfigOverrides = {},
  home: string = homedir(),
): ServerConfig {
  const portRaw = pick(overrides.port) ?? pick(env.AGENTLOOM_PORT);
  const port =
    portRaw === undefined ? 4777 : parsePort(portRaw, overrides.port ? "--port" : "AGENTLOOM_PORT");
  const host = pick(overrides.host) ?? pick(env.AGENTLOOM_HOST) ?? "127.0.0.1";

  const authRaw = (pick(env.AGENTLOOM_AUTH) ?? "off").toLowerCase();
  if (authRaw !== "on" && authRaw !== "off") {
    throw invalid("AGENTLOOM_AUTH", `AGENTLOOM_AUTH must be "on" or "off", got "${authRaw}"`);
  }
  const auth = authRaw === "on";

  const logLevel = (pick(env.AGENTLOOM_LOG_LEVEL) ?? "info").toLowerCase();
  if (!(LOG_LEVELS as readonly string[]).includes(logLevel)) {
    throw invalid(
      "AGENTLOOM_LOG_LEVEL",
      `AGENTLOOM_LOG_LEVEL must be one of ${LOG_LEVELS.join(", ")}`,
    );
  }

  if (!isLoopbackHost(host) && !auth) {
    throw invalid(
      "AGENTLOOM_HOST",
      `Refusing to listen on ${host} without authentication`,
      "Set AGENTLOOM_AUTH=on to allow other machines, or use 127.0.0.1 to stay on this computer.",
    );
  }

  const dataDir = expandHome(
    pick(overrides.dataDir) ?? pick(env.AGENTLOOM_DATA_DIR) ?? "~/.agentloom",
    home,
  );
  return ServerConfig.parse({ port, host, auth, dataDir, logLevel });
}
