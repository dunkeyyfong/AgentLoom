import i18n from "i18next";
import { initReactI18next } from "react-i18next";
import enCommon from "./en/common.json" with { type: "json" };
import enEditor from "./en/editor.json" with { type: "json" };
import enErrors from "./en/errors.json" with { type: "json" };
import jaCommon from "./ja/common.json" with { type: "json" };
import jaEditor from "./ja/editor.json" with { type: "json" };
import jaErrors from "./ja/errors.json" with { type: "json" };
import viCommon from "./vi/common.json" with { type: "json" };
import viEditor from "./vi/editor.json" with { type: "json" };
import viErrors from "./vi/errors.json" with { type: "json" };

export const NAMESPACES = ["common", "editor", "errors"] as const;
export const LANGUAGES = ["vi", "en", "ja"] as const;
export type Language = (typeof LANGUAGES)[number];

export const resources = {
  vi: { common: viCommon, editor: viEditor, errors: viErrors },
  en: { common: enCommon, editor: enEditor, errors: enErrors },
  ja: { common: jaCommon, editor: jaEditor, errors: jaErrors },
} as const;

/** `vi*` → vi, `ja*` → ja, else en (§18). The Settings language overrides it once loaded. */
export function detectLanguage(navigatorLanguage: string | undefined): Language {
  const l = (navigatorLanguage ?? "").toLowerCase();
  if (l.startsWith("vi")) return "vi";
  if (l.startsWith("ja")) return "ja";
  return "en";
}

export function initI18n(lng: Language = detectLanguage(globalThis.navigator?.language)) {
  void i18n.use(initReactI18next).init({
    resources,
    lng,
    fallbackLng: "en",
    ns: [...NAMESPACES],
    defaultNS: "common",
    interpolation: { escapeValue: false },
    returnNull: false,
  });
  if (typeof document !== "undefined") document.documentElement.lang = lng;
  return i18n;
}

export { i18n };
