import { randomBytes } from "node:crypto";
import { describe, expect, it } from "vitest";
import { openSecret, sealSecret } from "../src/secrets/secret-cipher.js";

const key = randomBytes(32);

describe("secret cipher (AES-256-GCM, security.md §1)", () => {
  it("round-trips and uses a fresh IV every time", () => {
    const a = sealSecret(key, "id1", "sk-or-v1-xin-chào");
    const b = sealSecret(key, "id1", "sk-or-v1-xin-chào");
    expect(openSecret(key, "id1", a)).toBe("sk-or-v1-xin-chào");
    expect(a.iv).toHaveLength(12);
    expect(a.tag).toHaveLength(16);
    expect(a.iv.equals(b.iv)).toBe(false);
    expect(a.ciphertext.toString("utf8")).not.toContain("sk-or");
  });

  it.each([
    ["a wrong key", () => openSecret(randomBytes(32), "id1", sealSecret(key, "id1", "v"))],
    ["another row id", () => openSecret(key, "id2", sealSecret(key, "id1", "v"))],
    [
      "a changed ciphertext",
      () => {
        const s = sealSecret(key, "id1", "value");
        s.ciphertext[0] = (s.ciphertext[0] ?? 0) ^ 1;
        return openSecret(key, "id1", s);
      },
    ],
  ])("refuses %s with CONFIG_INVALID", (_name, fn) => {
    expect(fn).toThrow(expect.objectContaining({ code: "CONFIG_INVALID" }));
  });

  it("rejects a key that is not 32 bytes", () => {
    expect(() => sealSecret(randomBytes(16), "id", "v")).toThrow(
      expect.objectContaining({ code: "CONFIG_INVALID" }),
    );
  });
});
