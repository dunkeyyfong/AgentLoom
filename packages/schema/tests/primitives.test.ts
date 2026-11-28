import { describe, expect, it } from "vitest";
import { FileRef } from "../src/file-ref.js";
import { I18nText, LocalizedText } from "../src/i18n-text.js";
import { JsonObject, JsonValue } from "../src/json-value.js";
import { RetryPolicy } from "../src/retry-policy.js";
import { SubtitleSegment } from "../src/subtitle-segment.js";

const sha = "a".repeat(64);

describe("JsonValue", () => {
  it("accepts JSON and rejects non-JSON values", () => {
    for (const v of ["s", 1, -1.5, true, null, [], {}, { a: [1, { b: null }] }]) {
      expect(JsonValue.safeParse(v).success).toBe(true);
    }
    for (const v of [
      undefined,
      Number.NaN,
      Number.POSITIVE_INFINITY,
      () => 1,
      new Date(),
      1n,
      { a: undefined },
    ]) {
      expect(JsonValue.safeParse(v).success).toBe(false);
    }
    expect(JsonObject.safeParse([1]).success).toBe(false);
  });
});

describe("I18nText / LocalizedText", () => {
  it("I18nText: plain string or a map with >= 1 known locale", () => {
    for (const v of ["Link", { vi: "Link" }, { vi: "Link", en: "URL", ja: "リンク" }]) {
      expect(I18nText.safeParse(v).success).toBe(true);
    }
    for (const v of ["", {}, { fr: "Lien" }, { vi: "" }]) {
      expect(I18nText.safeParse(v).success).toBe(false);
    }
  });

  it("LocalizedText requires English", () => {
    expect(LocalizedText.safeParse({ en: "Save" }).success).toBe(true);
    expect(LocalizedText.safeParse({ vi: "Lưu" }).success).toBe(false);
  });
});

describe("FileRef", () => {
  const ref = {
    kind: "file",
    id: "f1",
    path: "/data/a.wav",
    mime: "audio/wav",
    bytes: 10,
    sha256: sha,
  };

  it("accepts a file reference with optional media meta", () => {
    expect(FileRef.safeParse(ref).success).toBe(true);
    expect(
      FileRef.safeParse({ ...ref, meta: { durationMs: 1500.5, sampleRate: 48000 } }).success,
    ).toBe(true);
  });

  it.each([
    ["kind", "folder"],
    ["mime", "wav"],
    ["bytes", -1],
    ["bytes", 1.5],
    ["sha256", "ABC"],
    ["meta", { width: 0 }],
  ])("rejects bad %s", (field, value) => {
    expect(FileRef.safeParse({ ...ref, [field]: value }).success).toBe(false);
  });
});

describe("SubtitleSegment", () => {
  const seg = { id: "1", startMs: 0, endMs: 1200, text: "Hello" };

  it("accepts a segment with translation and word timings", () => {
    const full = {
      ...seg,
      speaker: "A",
      translation: "Xin chào",
      words: [{ w: "Hello", s: 0, e: 900 }],
    };
    expect(SubtitleSegment.safeParse(full).success).toBe(true);
    expect(SubtitleSegment.safeParse({ ...seg, endMs: 0 }).success).toBe(true);
  });

  it("rejects end before start and fractional ms", () => {
    const r = SubtitleSegment.safeParse({ ...seg, startMs: 500, endMs: 100 });
    expect(r.error?.issues[0]?.path).toEqual(["endMs"]);
    expect(SubtitleSegment.safeParse({ ...seg, startMs: 0.5 }).success).toBe(false);
  });
});

describe("RetryPolicy", () => {
  it("fills defaults and keeps explicit values", () => {
    expect(RetryPolicy.parse({})).toEqual({
      max: 2,
      backoff: "exponential",
      on: ["rate_limit", "timeout", "5xx", "network"],
    });
    expect(RetryPolicy.parse({ max: 0, backoff: "fixed", baseMs: 250, on: [] })).toEqual({
      max: 0,
      backoff: "fixed",
      baseMs: 250,
      on: [],
    });
  });

  it("default `on` arrays are not shared between parses", () => {
    const a = RetryPolicy.parse({});
    a.on.push("quota");
    expect(RetryPolicy.parse({}).on).not.toContain("quota");
  });

  it("enforces bounds", () => {
    for (const v of [
      { max: -1 },
      { max: 11 },
      { baseMs: 0 },
      { on: ["teapot"] },
      { backoff: "linear" },
    ]) {
      expect(RetryPolicy.safeParse(v).success).toBe(false);
    }
  });
});
