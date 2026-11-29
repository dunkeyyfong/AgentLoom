import { randomBytes } from "node:crypto";
import { chmod, mkdir, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { AgentLoomError } from "@agentloom/schema";

/** 32 random bytes, base64 (packaging.md §3 `AGENTLOOM_MASTER_KEY`). */
export const MASTER_KEY_BYTES = 32;
/** Fallback file in the data dir when the OS has no usable keychain. */
export const MASTER_KEY_FILE = "master.key";

/** Minimal keychain access; the real one wraps `@napi-rs/keyring`, tests pass a fake. */
export interface Keychain {
  /** Stored value, or undefined. Throws when the OS has no usable keychain. */
  get(): string | undefined;
  set(value: string): void;
}

export type MasterKeySource = "env" | "keychain" | "file";

export interface MasterKeyResult {
  key: Buffer;
  source: MasterKeySource;
  /** Set when the file fallback was used: the caller logs it once. */
  warning?: string;
}

function decode(value: string, setting: string): Buffer {
  const key = Buffer.from(value.trim(), "base64");
  if (key.length !== MASTER_KEY_BYTES || key.toString("base64") !== value.trim()) {
    throw new AgentLoomError({
      code: "CONFIG_INVALID",
      message: `${setting} must be ${MASTER_KEY_BYTES} random bytes in base64`,
      hint: "Create one with: openssl rand -base64 32",
      details: { setting },
    });
  }
  return key;
}

/**
 * The master key that encrypts saved secrets (security.md §1, owner's decision 2026-11-29):
 * `AGENTLOOM_MASTER_KEY` → OS keychain (created there on first start) → a `0600` file in the data
 * dir when the machine has no keychain (Docker, WSL, Linux without Secret Service), with a
 * warning. Headless mode accepts only the env var and refuses to start without it.
 */
export async function resolveMasterKey(opts: {
  env: Readonly<Record<string, string | undefined>>;
  dataDir: string;
  headless?: boolean;
  keychain?: Keychain | undefined;
}): Promise<MasterKeyResult> {
  const fromEnv = opts.env.AGENTLOOM_MASTER_KEY?.trim();
  if (fromEnv) return { key: decode(fromEnv, "AGENTLOOM_MASTER_KEY"), source: "env" };
  if (opts.headless) {
    throw new AgentLoomError({
      code: "CONFIG_INVALID",
      message: "Headless mode needs AGENTLOOM_MASTER_KEY",
      hint: "Set AGENTLOOM_MASTER_KEY to the output of: openssl rand -base64 32",
      details: { setting: "AGENTLOOM_MASTER_KEY" },
    });
  }

  if (opts.keychain) {
    try {
      const stored = opts.keychain.get();
      if (stored) return { key: decode(stored, "keychain master key"), source: "keychain" };
      const fresh = randomBytes(MASTER_KEY_BYTES).toString("base64");
      opts.keychain.set(fresh);
      return { key: Buffer.from(fresh, "base64"), source: "keychain" };
    } catch (err) {
      if (err instanceof AgentLoomError) throw err; // a stored key that is not valid: never replace it
      // No usable keychain on this machine: fall through to the file.
    }
  }

  const file = join(opts.dataDir, MASTER_KEY_FILE);
  const warning = `No OS keychain available: the master key is kept in ${file} (readable only by you). Set AGENTLOOM_MASTER_KEY to manage it yourself.`;
  try {
    const stored = (await readFile(file, "utf8")).trim();
    return { key: decode(stored, MASTER_KEY_FILE), source: "file", warning };
  } catch (err) {
    if (err instanceof AgentLoomError) throw err;
    if ((err as NodeJS.ErrnoException).code !== "ENOENT") throw err;
  }
  const fresh = randomBytes(MASTER_KEY_BYTES).toString("base64");
  await mkdir(opts.dataDir, { recursive: true });
  await writeFile(file, `${fresh}\n`, { mode: 0o600, flag: "wx" });
  await chmod(file, 0o600);
  return { key: Buffer.from(fresh, "base64"), source: "file", warning };
}
