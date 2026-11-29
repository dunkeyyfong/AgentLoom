import type { JsonObject } from "@agentloom/schema";

/** Terse workflow builders for compiler tests. */
export interface NodeOpts {
  config?: JsonObject;
  x?: number;
  y?: number;
  parentId?: string;
  disabled?: boolean;
  provider?: string;
}

export function node(id: string, type: string, opts: NodeOpts = {}) {
  return {
    id,
    type,
    position: { x: opts.x ?? 0, y: opts.y ?? 0 },
    config: opts.config ?? {},
    ...(opts.parentId ? { parentId: opts.parentId } : {}),
    ...(opts.disabled ? { disabled: true } : {}),
    ...(opts.provider
      ? { provider: { ref: opts.provider } as { ref: string; fallback?: string[] } }
      : {}),
  };
}

/** `edge("e1", "a.text", "b.text")` */
export function edge(id: string, from: string, to: string) {
  const [source, sourcePort] = from.split(".");
  const [target, targetPort] = to.split(".");
  return { id, source, sourcePort, target, targetPort };
}

export function workflow(parts: {
  nodes: (ReturnType<typeof node> & Record<string, unknown>)[];
  edges?: ReturnType<typeof edge>[];
  inputs?: { key: string; type: string }[];
  vars?: JsonObject;
  outputs?: { key: string; type: string; from: string }[];
  defaults?: JsonObject;
}) {
  return {
    schemaVersion: "1.0",
    id: "test-wf",
    name: "Test",
    inputs: parts.inputs ?? [],
    vars: parts.vars ?? {},
    nodes: parts.nodes,
    edges: parts.edges ?? [],
    ...(parts.outputs ? { outputs: parts.outputs } : {}),
    ...(parts.defaults ? { defaults: parts.defaults } : {}),
  };
}
