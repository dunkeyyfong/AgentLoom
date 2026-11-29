import { describe, expect, it } from "vitest";
import { maskSecrets, secretHint } from "../src/mask-secrets.js";

describe("maskSecrets / secretHint (security.md §1)", () => {
  it("masks known values and common key formats", () => {
    expect(
      maskSecrets("token abcd1234 ok, sk-live-AAAA1111 and Bearer x.y", ["abcd1234", "ab"]),
    ).toBe("token •••• ok, •••• and ••••");
  });
  it("shows only the last 4 characters of long secrets", () => {
    expect(secretHint("sk-or-v1-1234567890abcd")).toBe("••••abcd");
    expect(secretHint("short")).toBe("••••");
  });
});
