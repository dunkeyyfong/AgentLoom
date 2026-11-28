import { z } from "zod";

export const BASE_PORT_TYPES = [
  "text",
  "json",
  "image",
  "audio",
  "video",
  "subtitles",
  "file",
  "any",
] as const;
export const BasePortType = z.enum(BASE_PORT_TYPES);
export type BasePortType = z.infer<typeof BasePortType>;

export const PortType = z.enum([
  ...BASE_PORT_TYPES,
  "list<text>",
  "list<json>",
  "list<image>",
  "list<audio>",
  "list<video>",
  "list<subtitles>",
  "list<file>",
  "list<any>",
]);
export type PortType = z.infer<typeof PortType>;

/** Types that are a file on disk (`FileRef`) and may therefore feed a `file` port. */
const FILE_LIKE: ReadonlySet<PortType> = new Set(["image", "audio", "video", "subtitles"]);

export function isListPortType(t: PortType): t is `list<${BasePortType}>` {
  return t.startsWith("list<");
}

/** `list<audio>` → `audio`; non-list types are returned unchanged. */
export function portItemType(t: PortType): BasePortType {
  return BasePortType.parse(isListPortType(t) ? t.slice(5, -1) : t);
}

export type PortCompatibility = { ok: true; wrap: boolean } | { ok: false };

/**
 * Edge compatibility, source → target (workflow-schema §3):
 * identical · anything → `any` · image|audio|video|subtitles → `file` · `T` → `list<T>` (auto-wrap,
 * `wrap: true`) · `subtitles` ↔ `json`. Everything else is incompatible.
 */
export function checkPortCompatibility(source: PortType, target: PortType): PortCompatibility {
  if (source === target || target === "any") return { ok: true, wrap: false };
  if (target === "file" && FILE_LIKE.has(source)) return { ok: true, wrap: false };
  if (
    (source === "subtitles" && target === "json") ||
    (source === "json" && target === "subtitles")
  ) {
    return { ok: true, wrap: false };
  }
  if (!isListPortType(source) && isListPortType(target) && portItemType(target) === source) {
    return { ok: true, wrap: true };
  }
  return { ok: false };
}

export function isPortCompatible(source: PortType, target: PortType): boolean {
  return checkPortCompatibility(source, target).ok;
}
