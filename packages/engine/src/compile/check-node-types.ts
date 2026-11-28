import { parseNodeTypeRef } from "@agentloom/schema";
import { compileError } from "../compile-error.js";
import type { NodeRegistry } from "../node-registry.js";
import type { CompileState } from "./compile-state.js";
import type { GraphIndex } from "./graph-index.js";

/** Step 2: every `type@N` is installed (`NODE_TYPE_MISSING`). */
export function checkNodeTypes(
  index: GraphIndex,
  registry: NodeRegistry,
  state: CompileState,
): void {
  for (const node of index.workflow.nodes) {
    if (index.types.has(node.id)) continue;
    const { name, version } = parseNodeTypeRef(node.type);
    const installed = registry.versions(name).filter((v) => v !== version);
    const hint =
      installed.length > 0
        ? `Installed versions of ${name}: ${installed.map((v) => `@${v}`).join(", ")}. Switch the node to one of them, or install the plugin that provides ${node.type}.`
        : `Install the plugin that provides ${node.type}.`;
    state.error(
      compileError(
        "NODE_TYPE_MISSING",
        `Node '${node.id}': type ${node.type} is not installed`,
        { nodeId: node.id, type: node.type },
        hint,
      ),
    );
  }
}
