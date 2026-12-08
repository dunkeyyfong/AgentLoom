import type { PortType, Workflow } from "@agentloom/schema";
import type { MetaLookup } from "../../../lib/connect-rules.js";
import { humanize, resolveText } from "../../../lib/i18n-text.js";

export const OUTPUT_DRAG_TYPE = "application/x-agentloom-output";

export interface PromptReference {
  path: string;
  label: string;
  type: PortType;
}

export interface PromptScope {
  inputs: PromptReference[];
  outputs: PromptReference[];
  variables: PromptReference[];
  inContainer: boolean;
}

export function promptScope(
  doc: Workflow,
  nodeId: string | undefined,
  metaOf: MetaLookup,
  language: string,
): PromptScope {
  const node = doc.nodes.find((item) => item.id === nodeId);
  const upstream = new Map<string, string[]>();
  for (const { source, target } of doc.edges) {
    const sources = upstream.get(target) ?? [];
    sources.push(source);
    upstream.set(target, sources);
  }
  const ancestors = new Set<string>();
  const pending =
    nodeId === undefined ? doc.nodes.map(({ id }) => id) : [...(upstream.get(nodeId) ?? [])];
  for (const id of pending) {
    if (id === nodeId || ancestors.has(id)) continue;
    ancestors.add(id);
    pending.push(...(upstream.get(id) ?? []));
  }
  return {
    inputs: doc.inputs.map(({ key, label, type }) => ({
      path: `inputs.${key}`,
      label: resolveText(label, language) ?? humanize(key),
      type,
    })),
    outputs: doc.nodes.flatMap((step) => {
      if (!ancestors.has(step.id) || step.parentId !== node?.parentId) return [];
      const meta = metaOf(step.type);
      const title = step.label ?? resolveText(meta?.title, language) ?? step.id;
      return Object.entries(meta?.outputs ?? {}).map(([port, spec]) => ({
        path: `nodes.${step.id}.output.${port}`,
        label: `${title} → ${resolveText(spec.label, language) ?? humanize(port)}`,
        type: spec.type,
      }));
    }),
    variables: Object.keys(doc.vars).map((key) => ({
      path: `vars[${JSON.stringify(key)}]`,
      label: key,
      type: "any",
    })),
    inContainer: node?.parentId !== undefined,
  };
}
