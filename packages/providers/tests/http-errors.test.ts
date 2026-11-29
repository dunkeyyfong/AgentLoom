import { describe, expect, it } from "vitest";
import { maskSecrets, parseRetryAfter } from "../src/http-errors.js";

describe("http errors helpers", () => {
  it("masks known secrets and common key formats", () => {
    expect(
      maskSecrets("key=abcd1234 and sk-proj-AAAA1111BBBB Bearer xyz.123", ["abcd1234", "ab"]),
    ).toBe("key=•••• and •••• ••••");
  });

  it("parses Retry-After seconds and dates", () => {
    const now = Date.parse("2026-11-29T10:00:00Z");
    expect(parseRetryAfter("1.5", now)).toBe(1500);
    expect(parseRetryAfter("Sun, 29 Nov 2026 10:01:00 GMT", now)).toBe(60_000);
    expect(parseRetryAfter("soon", now)).toBeUndefined();
    expect(parseRetryAfter(null, now)).toBeUndefined();
  });
});
