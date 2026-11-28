import { z } from "zod";

export const LOCALES = ["vi", "en", "ja"] as const;
export const Locale = z.enum(LOCALES);
export type Locale = z.infer<typeof Locale>;

const LocaleMap = z
  .strictObject({ vi: z.string().min(1), en: z.string().min(1), ja: z.string().min(1) })
  .partial();

/**
 * User-facing text: either one plain string (any language) or a per-locale map with at least one
 * locale. Used for workflow input labels, notes, node examples.
 */
export const I18nText = z.union([
  z.string().min(1),
  LocaleMap.refine((m) => Object.keys(m).length > 0, {
    message: "Provide at least one of: vi, en, ja",
  }),
]);
export type I18nText = z.infer<typeof I18nText>;

/** Per-locale map that MUST contain English; required for node and provider metadata (plugin-sdk §1). */
export const LocalizedText = LocaleMap.required({ en: true });
export type LocalizedText = z.infer<typeof LocalizedText>;
