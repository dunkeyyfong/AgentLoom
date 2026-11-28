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

/**
 * - `wrap`: the engine always wraps the value in a one-item list (`T` → `list<U>`).
 * - `runtimeCheck`: the source is `any` (or `list<any>`), so the real value is checked when the node
 *   runs (`PORT_TYPE_MISMATCH` on failure). For a list target, a non-array value is wrapped first.
 */
export type PortCompatibility = { ok: true; wrap: boolean; runtimeCheck: boolean } | { ok: false };

type ItemCompatibility = { ok: true; runtimeCheck: boolean } | { ok: false };

/** Rules for single (non-list) types. */
function checkItem(source: BasePortType, target: BasePortType): ItemCompatibility {
  if (source === target || target === "any") return { ok: true, runtimeCheck: false };
  if (target === "file" && FILE_LIKE.has(source)) return { ok: true, runtimeCheck: false };
  if (
    (source === "subtitles" && target === "json") ||
    (source === "json" && target === "subtitles")
  ) {
    return { ok: true, runtimeCheck: false };
  }
  if (source === "any") return { ok: true, runtimeCheck: true };
  return { ok: false };
}

/**
 * Edge compatibility, source → target (workflow-schema §3, ADR-0009):
 * identical · anything → `any` · image|audio|video|subtitles → `file` · `subtitles` ↔ `json` ·
 * `any` → anything (checked at run time) · `list<A>` → `list<B>` when `A` → `B` ·
 * `A` → `list<B>` when `A` → `B` (auto-wrap). Everything else is incompatible.
 */
export function checkPortCompatibility(source: PortType, target: PortType): PortCompatibility {
  if (source === target || target === "any") return { ok: true, wrap: false, runtimeCheck: false };
  const sourceIsList = isListPortType(source);
  const targetIsList = isListPortType(target);
  if (source === "any") return { ok: true, wrap: false, runtimeCheck: true };
  if (sourceIsList && !targetIsList) return { ok: false };
  const item = checkItem(portItemType(source), portItemType(target));
  if (!item.ok) return { ok: false };
  return {
    ok: true,
    wrap: !sourceIsList && targetIsList,
    runtimeCheck: item.runtimeCheck,
  };
}

export function isPortCompatible(source: PortType, target: PortType): boolean {
  return checkPortCompatibility(source, target).ok;
}
