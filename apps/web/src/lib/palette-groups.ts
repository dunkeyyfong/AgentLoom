import type { NodeDefinitionMeta } from "@agentloom/schema";
import type { Mode } from "../stores/ui-store.js";

/** Palette groups by job, in fixed order (§7.2). `advanced` groups are hidden in Simple mode. */
export const PALETTE_GROUPS: readonly {
  key: string;
  categories: readonly string[];
  advanced?: boolean;
}[] = [
  { key: "start", categories: ["trigger", "input"] },
  { key: "askAi", categories: ["ai"] },
  { key: "files", categories: ["file"] },
  { key: "data", categories: ["data"] },
  { key: "logic", categories: ["logic"] },
  { key: "media", categories: ["video", "audio"] },
  { key: "images", categories: ["image"] },
  { key: "notify", categories: ["notify", "output"] },
  { key: "cli", categories: ["cli"], advanced: true },
  { key: "mcp", categories: ["mcp"], advanced: true },
  { key: "code", categories: ["code"], advanced: true },
];

/** Simple mode: `level: simple` and never `localOnly` (§7.3). */
export function visibleIn(mode: Mode, meta: NodeDefinitionMeta): boolean {
  return mode === "advanced" || (meta.level === "simple" && !meta.localOnly);
}

export function groupMetas(
  metas: readonly NodeDefinitionMeta[],
  mode: Mode,
): { key: string; items: NodeDefinitionMeta[] }[] {
  return PALETTE_GROUPS.filter((g) => mode === "advanced" || !g.advanced)
    .map((g) => ({
      key: g.key,
      items: metas.filter((m) => g.categories.includes(m.category) && visibleIn(mode, m)),
    }))
    .filter((g) => g.items.length > 0);
}
