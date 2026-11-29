import { randomBytes, scrypt as scryptCb, timingSafeEqual } from "node:crypto";
import { readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { promisify } from "node:util";
import { AgentLoomError } from "@agentloom/schema";

const scrypt = promisify(scryptCb) as (pw: string, salt: Buffer, len: number) => Promise<Buffer>;

export const SESSION_COOKIE = "agentloom_session";
const SESSION_MS = 7 * 24 * 60 * 60 * 1000;

/**
 * Studio password login (security.md §2, `AGENTLOOM_AUTH=on`). The scrypt hash lives in
 * `<dataDir>/auth.json` (mode 0600); `AGENTLOOM_PASSWORD` sets it on start. Sessions are random
 * tokens kept in memory (a restart signs everyone out).
 */
export interface StudioAuth {
  /** Whether routes require a session at all. */
  required: boolean;
  configured(): boolean;
  setup(password: string): Promise<string>;
  login(password: string): Promise<string>;
  logout(token: string | undefined): void;
  valid(token: string | undefined): boolean;
}

function weak(password: string): AgentLoomError | undefined {
  return password.length < 8
    ? new AgentLoomError({
        code: "INPUT_INVALID",
        message: "The password needs at least 8 characters",
        details: { issues: [{ key: "password", message: "At least 8 characters" }] },
      })
    : undefined;
}

export async function createStudioAuth(opts: {
  required: boolean;
  dataDir: string;
  /** `AGENTLOOM_PASSWORD`: (re)sets the password on start. */
  password?: string | undefined;
  now?: () => number;
}): Promise<StudioAuth> {
  const file = join(opts.dataDir, "auth.json");
  const now = opts.now ?? Date.now;
  let stored: { salt: string; hash: string } | undefined;
  try {
    stored = JSON.parse(await readFile(file, "utf8")) as { salt: string; hash: string };
  } catch {
    stored = undefined;
  }
  const sessions = new Map<string, number>();

  const save = async (password: string) => {
    const problem = weak(password);
    if (problem) throw problem;
    const salt = randomBytes(16);
    const hash = await scrypt(password, salt, 32);
    stored = { salt: salt.toString("base64"), hash: hash.toString("base64") };
    await writeFile(file, `${JSON.stringify(stored)}\n`, { mode: 0o600 });
  };
  const newSession = () => {
    const token = randomBytes(32).toString("base64url");
    sessions.set(token, now() + SESSION_MS);
    return token;
  };
  if (opts.password) await save(opts.password);

  return {
    required: opts.required,
    configured: () => stored !== undefined,
    async setup(password) {
      if (stored) {
        throw new AgentLoomError({
          code: "AUTH_REQUIRED",
          message: "A password is already set; sign in instead",
        });
      }
      await save(password);
      return newSession();
    },
    async login(password) {
      const ok =
        stored !== undefined &&
        timingSafeEqual(
          await scrypt(password, Buffer.from(stored.salt, "base64"), 32),
          Buffer.from(stored.hash, "base64"),
        );
      if (!ok) throw new AgentLoomError({ code: "AUTH_REQUIRED", message: "Wrong password" });
      return newSession();
    },
    logout: (token) => {
      if (token) sessions.delete(token);
    },
    valid(token) {
      if (!opts.required) return true;
      if (!token) return false;
      const until = sessions.get(token);
      if (until === undefined || until < now()) {
        sessions.delete(token ?? "");
        return false;
      }
      return true;
    },
  };
}
