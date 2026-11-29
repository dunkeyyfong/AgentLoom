import { randomBytes } from "node:crypto";
import { mkdtemp, readFile, rm, stat } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { type Keychain, MASTER_KEY_FILE, resolveMasterKey } from "../src/master-key.js";

let dir = "";
afterEach(async () => {
  if (dir) await rm(dir, { recursive: true, force: true });
});
const fresh = async () => (dir = await mkdtemp(join(tmpdir(), "agentloom-key-")));
const b64 = () => randomBytes(32).toString("base64");

function fakeKeychain(initial?: string): Keychain & { value: string | undefined } {
  const kc = {
    value: initial,
    get: () => kc.value,
    set: (v: string) => {
      kc.value = v;
    },
  };
  return kc;
}
const brokenKeychain: Keychain = {
  get: () => {
    throw new Error("Platform secure storage failure: no Secret Service");
  },
  set: () => {
    throw new Error("no Secret Service");
  },
};

describe("resolveMasterKey (security.md §1)", () => {
  it("prefers AGENTLOOM_MASTER_KEY", async () => {
    const value = b64();
    const r = await resolveMasterKey({
      env: { AGENTLOOM_MASTER_KEY: value },
      dataDir: await fresh(),
      keychain: fakeKeychain(b64()),
    });
    expect(r).toEqual({ key: Buffer.from(value, "base64"), source: "env" });
  });

  it.each(["short", Buffer.alloc(16).toString("base64"), `${b64()}x`])(
    "rejects a bad env key %j",
    async (value) => {
      await expect(
        resolveMasterKey({ env: { AGENTLOOM_MASTER_KEY: value }, dataDir: await fresh() }),
      ).rejects.toMatchObject({
        code: "CONFIG_INVALID",
        details: { setting: "AGENTLOOM_MASTER_KEY" },
      });
    },
  );

  it("refuses headless mode without the env var", async () => {
    await expect(
      resolveMasterKey({
        env: {},
        dataDir: await fresh(),
        headless: true,
        keychain: fakeKeychain(b64()),
      }),
    ).rejects.toMatchObject({
      code: "CONFIG_INVALID",
    });
  });

  it("uses the keychain, creating the key there on first start", async () => {
    const kc = fakeKeychain();
    const first = await resolveMasterKey({ env: {}, dataDir: await fresh(), keychain: kc });
    expect(first.source).toBe("keychain");
    expect(kc.value).toBe(first.key.toString("base64"));
    const second = await resolveMasterKey({ env: {}, dataDir: dir, keychain: kc });
    expect(second.key.equals(first.key)).toBe(true);
  });

  it("never replaces an invalid key found in the keychain", async () => {
    const kc = fakeKeychain("not-a-key");
    await expect(
      resolveMasterKey({ env: {}, dataDir: await fresh(), keychain: kc }),
    ).rejects.toMatchObject({ code: "CONFIG_INVALID" });
    expect(kc.value).toBe("not-a-key");
  });

  it.each([
    ["no keychain", undefined],
    ["a keychain that fails", brokenKeychain],
  ])("falls back to a 0600 file with %s, and reuses it", async (_name, keychain) => {
    const first = await resolveMasterKey({ env: {}, dataDir: await fresh(), keychain });
    expect(first.source).toBe("file");
    expect(first.warning).toContain(MASTER_KEY_FILE);
    const file = join(dir, MASTER_KEY_FILE);
    expect((await readFile(file, "utf8")).trim()).toBe(first.key.toString("base64"));
    if (process.platform !== "win32") expect((await stat(file)).mode & 0o777).toBe(0o600);
    const second = await resolveMasterKey({ env: {}, dataDir: dir, keychain });
    expect(second.key.equals(first.key)).toBe(true);
  });
});
