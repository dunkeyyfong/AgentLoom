import { formatIssuePath, type JsonValue } from "@agentloom/schema";
import { compileError } from "../compile-error.js";
import type { CompileState } from "./compile-state.js";
import type { GraphIndex } from "./graph-index.js";

/** Value at `path` inside a config, or undefined. */
function valueAt(config: JsonValue, path: readonly (string | number)[]): JsonValue | undefined {
  let v: JsonValue | undefined = config;
  for (const seg of path) {
    if (v === null || typeof v !== "object") return undefined;
    v = Array.isArray(v) ? v[Number(seg)] : (v as Record<string, JsonValue>)[String(seg)];
  }
  return v;
}

/**
 * Step 3: each config validates against its node type (`NODE_CONFIG_INVALID`). A field holding a
 * `{{ }}` template cannot be type-checked before it is rendered, so issues on such fields are left
 * to run time. Disabled nodes are not checked: they never run.
 */
export function checkConfig(index: GraphIndex, state: CompileState): void {
  for (const node of index.workflow.nodes) {
    const type = index.types.get(node.id);
    if (!type || node.disabled) continue;
    const result = type.parseConfig(node.config);
    if (result.ok) continue;
    const issues = result.issues.filter((issue) => {
      const v = valueAt(node.config, issue.path);
      return !(typeof v === "string" && v.includes("{{"));
    });
    if (issues.length === 0) continue;
    const fields = issues.map((i) => ({ field: formatIssuePath(i.path), message: i.message }));
    state.error(
      compileError(
        "NODE_CONFIG_INVALID",
        `Node '${node.id}': ${fields.map((f) => `${f.field || "(config)"}: ${f.message}`).join("; ")}`,
        { nodeId: node.id, field: fields[0]?.field ?? "", issues: fields },
      ),
    );
  }
}
