import type { NodeDefinitionMeta, NodeInstance, Workflow } from "@agentloom/schema";
import { defaultConfig } from "./default-config.js";
import { resolveText } from "./i18n-text.js";
import { typeRefOf } from "./meta-index.js";
import { uniqueNodeId } from "./node-id.js";

/** A node instance for a palette item (§7.5): unique id, default config, localized label. */
export function newNode(
  meta: NodeDefinitionMeta,
  doc: Pick<Workflow, "nodes">,
  position: { x: number; y: number },
  lang: string,
): NodeInstance {
  const typeRef = typeRefOf(meta);
  const label = resolveText(meta.title, lang);
  return {
    id: uniqueNodeId(
      typeRef,
      doc.nodes.map((n) => n.id),
    ),
    type: typeRef as NodeInstance["type"],
    position,
    config: defaultConfig(meta),
    ...(label ? { label } : {}),
  };
}
