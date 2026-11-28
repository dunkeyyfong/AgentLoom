import { ERROR_CODES } from "@agentloom/schema";
import { describe, expect, it } from "vitest";
import en from "../../src/i18n/en/errors.json" with { type: "json" };
import ja from "../../src/i18n/ja/errors.json" with { type: "json" };
import vi from "../../src/i18n/vi/errors.json" with { type: "json" };

const locales: Record<string, Record<string, { title: string; fix: string }>> = { en, vi, ja };

describe("error i18n (CONVENTIONS §Errors)", () => {
  it.each(Object.keys(locales))(
    "%s has title + fix for exactly the codes in ERROR_CODES",
    (lang) => {
      const strings = locales[lang] ?? {};
      expect(Object.keys(strings).sort()).toEqual([...ERROR_CODES].sort());
      for (const code of ERROR_CODES) {
        const entry = strings[code];
        expect(Object.keys(entry ?? {}).sort(), `${lang}.${code}`).toEqual(["fix", "title"]);
        expect(entry?.title.trim(), `${lang}.${code}.title`).not.toBe("");
        expect(entry?.fix.trim(), `${lang}.${code}.fix`).not.toBe("");
      }
    },
  );

  it("does not leak codes or jargon into user-facing text", () => {
    for (const [lang, strings] of Object.entries(locales)) {
      for (const [code, { title, fix }] of Object.entries(strings)) {
        expect(`${title} ${fix}`, `${lang}.${code}`).not.toMatch(
          /[A-Z]{3,}_[A-Z]+|stack|exception|JSON/,
        );
      }
    }
  });
});
