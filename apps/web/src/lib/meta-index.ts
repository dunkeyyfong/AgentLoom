import type { NodeDefinitionMeta } from "@agentloom/schema";

export interface MetaIndex {
  /** By `type@version`. */
  get(typeRef: string): NodeDefinitionMeta | undefined;
  all: readonly NodeDefinitionMeta[];
  /** Highest version per type (palette, §7.3). */
  latest: readonly NodeDefinitionMeta[];
}

const cache = new WeakMap<readonly NodeDefinitionMeta[], MetaIndex>();

export const typeRefOf = (m: Pick<NodeDefinitionMeta, "type" | "version">) =>
  `${m.type}@${m.version}`;

export function indexMetas(metas: readonly NodeDefinitionMeta[]): MetaIndex {
  const hit = cache.get(metas);
  if (hit) return hit;
  const byRef = new Map(metas.map((m) => [typeRefOf(m), m]));
  const top = new Map<string, NodeDefinitionMeta>();
  for (const m of metas) {
    const prev = top.get(m.type);
    if (!prev || prev.version < m.version) top.set(m.type, m);
  }
  const index: MetaIndex = { get: (ref) => byRef.get(ref), all: metas, latest: [...top.values()] };
  cache.set(metas, index);
  return index;
}

const EMPTY = indexMetas([]);
export const emptyMetaIndex = (): MetaIndex => EMPTY;
