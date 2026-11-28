import type { NodeDefinitionMeta, NodeInstance, Workflow } from "@agentloom/schema";
import { compileError } from "../compile-error.js";
import type { NodeRegistry, RegisteredNodeType } from "../node-registry.js";
import type { CompileState } from "./compile-state.js";

/**
 * Lookup tables shared by the compile steps: nodes by id, resolved node types, and the container
 * chain of every node. A node whose `parentId` is invalid is reported once and then treated as
 * top level, so later steps do not repeat the same problem.
 */
export interface GraphIndex {
  workflow: Workflow;
  nodes: Map<string, NodeInstance>;
  /** Only nodes whose `type@N` is installed. */
  types: Map<string, RegisteredNodeType>;
  /** Valid container of a node; absent = top level. */
  parentOf: Map<string, string>;
}

export function metaOf(index: GraphIndex, nodeId: string): NodeDefinitionMeta | undefined {
  return index.types.get(nodeId)?.meta;
}

/** Containers around a node, innermost first. */
export function containersOf(index: GraphIndex, nodeId: string): string[] {
  const chain: string[] = [];
  for (let p = index.parentOf.get(nodeId); p !== undefined; p = index.parentOf.get(p))
    chain.push(p);
  return chain;
}

/** Ancestor-or-self of `nodeId` that sits directly in `scope` (undefined = top level). */
export function projectToScope(
  index: GraphIndex,
  nodeId: string,
  scope: string | undefined,
): string | undefined {
  for (const id of [nodeId, ...containersOf(index, nodeId)]) {
    if (index.parentOf.get(id) === scope) return id;
  }
  return undefined;
}

export function buildGraphIndex(
  workflow: Workflow,
  registry: NodeRegistry,
  state: CompileState,
): GraphIndex {
  const nodes = new Map(workflow.nodes.map((n) => [n.id, n]));
  const types = new Map<string, RegisteredNodeType>();
  for (const node of workflow.nodes) {
    const type = registry.get(node.type);
    if (type) types.set(node.id, type);
  }

  const parentOf = new Map<string, string>();
  for (const node of workflow.nodes) {
    const parent = node.parentId;
    if (parent === undefined) continue;
    const details = { nodeId: node.id, parentId: parent };
    if (!nodes.has(parent)) {
      state.error(
        compileError("GRAPH_INVALID", `Node '${node.id}': parent '${parent}' does not exist`, {
          ...details,
          reason: "parent_missing",
        }),
      );
    } else if (parent === node.id || (types.has(parent) && !types.get(parent)?.meta.body)) {
      state.error(
        compileError(
          "GRAPH_INVALID",
          `Node '${node.id}': parent '${parent}' is not a container (For each / Loop)`,
          { ...details, reason: "parent_not_container" },
        ),
      );
    } else if (types.has(parent)) {
      parentOf.set(node.id, parent);
    }
    // A parent whose type is missing is already a NODE_TYPE_MISSING error: treat the child as top level.
  }

  // Containers nested in a ring (a inside b inside a) have no top level: report and detach them.
  for (const node of workflow.nodes) {
    const path = [node.id];
    for (let p = parentOf.get(node.id); p !== undefined; p = parentOf.get(p)) {
      const start = path.indexOf(p);
      if (start >= 0) {
        const ring = path.slice(start).sort();
        for (const id of ring) parentOf.delete(id);
        state.error(
          compileError("GRAPH_INVALID", `Containers are nested in a ring: ${ring.join(", ")}`, {
            nodeId: ring[0] ?? node.id,
            nodeIds: ring,
            reason: "parent_cycle",
          }),
        );
        break;
      }
      path.push(p);
    }
  }

  return { workflow, nodes, types, parentOf };
}
