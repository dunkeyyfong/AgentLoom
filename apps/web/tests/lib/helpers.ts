import type { NodeDefinitionMeta, Workflow } from "@agentloom/schema";
import { indexMetas } from "../../src/lib/meta-index.js";
import nodeTypes from "../../src/mocks/fixtures/node-types.json" with { type: "json" };

export const metas = indexMetas(nodeTypes as unknown as NodeDefinitionMeta[]);

type NodeInput = {
  id: string;
  type: string;
  x?: number;
  y?: number;
  config?: Record<string, unknown>;
};

export function doc(nodes: NodeInput[], edges: [string, string][] = []): Workflow {
  return {
    schemaVersion: "1.0",
    id: "test-flow",
    name: "Test",
    mode: "sequential",
    inputs: [],
    vars: {},
    nodes: nodes.map((n) => ({
      id: n.id,
      type: n.type as Workflow["nodes"][number]["type"],
      position: { x: n.x ?? 0, y: n.y ?? 0 },
      config: (n.config ?? {}) as Workflow["nodes"][number]["config"],
    })),
    edges: edges.map(([from, to], i) => {
      const [source = "", sourcePort = ""] = from.split(".");
      const [target = "", targetPort = ""] = to.split(".");
      return { id: `e${i}`, source, sourcePort, target, targetPort };
    }),
  };
}
