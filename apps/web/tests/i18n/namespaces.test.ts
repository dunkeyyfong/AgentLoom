import { describe, expect, it } from "vitest";
import { detectLanguage, LANGUAGES, NAMESPACES, resources } from "../../src/i18n/index.js";

const PLURAL = /_(zero|one|two|few|many|other)$/;

function flatten(value: unknown, prefix = ""): string[] {
  if (typeof value !== "object" || value === null) return [prefix];
  return Object.entries(value).flatMap(([k, v]) => flatten(v, prefix ? `${prefix}.${k}` : k));
}

describe("i18n completeness (§18)", () => {
  it.each(NAMESPACES.filter((n) => n !== "errors"))(
    "%s has the same keys in vi, en and ja",
    (ns) => {
      const keysOf = (lang: (typeof LANGUAGES)[number]) =>
        [...new Set(flatten(resources[lang][ns]).map((k) => k.replace(PLURAL, "")))].sort();
      expect(keysOf("vi")).toEqual(keysOf("en"));
      expect(keysOf("ja")).toEqual(keysOf("en"));
      for (const lang of LANGUAGES) {
        const all = flatten(resources[lang][ns]);
        // Every plural key has the `_other` form (vi and ja use only that one).
        for (const k of all.filter((x) => PLURAL.test(x)))
          expect(all, `${lang}:${ns}:${k}`).toContain(k.replace(PLURAL, "_other"));
        for (const k of all) {
          const v = k
            .split(".")
            .reduce<unknown>((o, p) => (o as Record<string, unknown>)[p], resources[lang][ns]);
          expect(typeof v === "string" && v.trim() !== "", `${lang}:${ns}:${k}`).toBe(true);
        }
      }
    },
  );

  it("detects the language from the browser", () => {
    expect(detectLanguage("vi-VN")).toBe("vi");
    expect(detectLanguage("ja")).toBe("ja");
    expect(detectLanguage("fr-FR")).toBe("en");
    expect(detectLanguage(undefined)).toBe("en");
  });
});
