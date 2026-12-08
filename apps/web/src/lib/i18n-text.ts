import type { I18nText, Locale, LocalizedText } from "@agentloom/schema";

/** Resolves schema text (`string | { vi?, en?, ja? }`) → current language, then English, then any (§18). */
export function resolveText(
  text: I18nText | LocalizedText | undefined,
  lang: string,
): string | undefined {
  if (text === undefined) return undefined;
  if (typeof text === "string") return text;
  const map = text as Partial<Record<Locale, string>>;
  return map[lang as Locale] ?? map.en ?? Object.values(map).find((v) => v !== undefined);
}

/** `source_text` → "Source text": the fallback label for a port without one (§9.3). */
export function humanize(name: string): string {
  const words = name.replace(/_/g, " ").trim();
  return words.charAt(0).toUpperCase() + words.slice(1);
}
