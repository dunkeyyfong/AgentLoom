import { createRequire } from "node:module";
import type { Keychain } from "./master-key.js";

const SERVICE = "agentloom";
const ACCOUNT = "master-key";

interface EntryLike {
  getPassword(): string | null;
  setPassword(value: string): void;
}

/**
 * The OS keychain via `@napi-rs/keyring` (macOS Keychain, Windows Credential Manager, Linux
 * Secret Service). Returns undefined when the native module cannot load on this platform.
 */
export function createOsKeychain(): Keychain | undefined {
  let entry: EntryLike;
  try {
    const { Entry } = createRequire(import.meta.url)("@napi-rs/keyring") as {
      Entry: new (service: string, account: string) => EntryLike;
    };
    entry = new Entry(SERVICE, ACCOUNT);
  } catch {
    return undefined;
  }
  return {
    get: () => entry.getPassword() ?? undefined,
    set: (value) => entry.setPassword(value),
  };
}
