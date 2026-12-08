import type { Edge, JsonValue, NodeInstance, Workflow } from "@agentloom/schema";
import type { Draft } from "immer";

export type CommandType =
  | "addNode"
  | "removeNodes"
  | "moveNodes"
  | "updateNodeConfig"
  | "renameNode"
  | "connect"
  | "disconnect"
  | "replaceEdge"
  | "toggleDisabled"
  | "updateWorkflowMeta"
  | "updateNodeSettings";

/**
 * One undoable document change (§8.10). `apply` edits an immer draft; the store records the
 * patches so `undo` is generic. `label` is an i18n key under `editor:command.*` (+ count).
 * Commands with the same `coalesceKey` within 600 ms merge into one history entry (typing).
 */
export interface Command {
  type: CommandType;
  label: { key: string; count?: number };
  apply(doc: Draft<Workflow>): void;
  coalesceKey?: string;
}

export function addNode(node: NodeInstance, edges: Edge[] = []): Command {
  return {
    type: "addNode",
    label: { key: "command.addNode" },
    apply(doc) {
      doc.nodes.push(node);
      doc.edges.push(...edges);
    },
  };
}

export function removeNodes(nodeIds: readonly string[], edgeIds: readonly string[] = []): Command {
  const nodes = new Set(nodeIds);
  const edges = new Set(edgeIds);
  return {
    type: "removeNodes",
    label: { key: "command.removeNodes", count: nodeIds.length + edgeIds.length },
    apply(doc) {
      doc.nodes = doc.nodes.filter((n) => !nodes.has(n.id));
      doc.edges = doc.edges.filter(
        (e) => !edges.has(e.id) && !nodes.has(e.source) && !nodes.has(e.target),
      );
    },
  };
}

export function moveNodes(positions: Readonly<Record<string, { x: number; y: number }>>): Command {
  return {
    type: "moveNodes",
    label: { key: "command.moveNodes", count: Object.keys(positions).length },
    apply(doc) {
      for (const n of doc.nodes) {
        const p = positions[n.id];
        if (p) n.position = { x: p.x, y: p.y };
      }
    },
  };
}

export function connect(edge: Edge, replaces?: string): Command {
  return {
    type: replaces ? "replaceEdge" : "connect",
    label: { key: replaces ? "command.replaceEdge" : "command.connect" },
    apply(doc) {
      if (replaces) doc.edges = doc.edges.filter((e) => e.id !== replaces);
      doc.edges.push(edge);
    },
  };
}

export function disconnect(edgeIds: readonly string[]): Command {
  const ids = new Set(edgeIds);
  return {
    type: "disconnect",
    label: { key: "command.disconnect", count: edgeIds.length },
    apply(doc) {
      doc.edges = doc.edges.filter((e) => !ids.has(e.id));
    },
  };
}

export function renameNode(nodeId: string, label: string): Command {
  return {
    type: "renameNode",
    label: { key: "command.renameNode" },
    apply(doc) {
      const n = doc.nodes.find((x) => x.id === nodeId);
      if (!n) return;
      if (label.trim()) n.label = label.trim();
      else delete n.label;
    },
  };
}

export function toggleDisabled(nodeIds: readonly string[]): Command {
  const ids = new Set(nodeIds);
  return {
    type: "toggleDisabled",
    label: { key: "command.toggleDisabled", count: nodeIds.length },
    apply(doc) {
      for (const n of doc.nodes) {
        if (!ids.has(n.id)) continue;
        if (n.disabled) delete n.disabled;
        else n.disabled = true;
      }
    },
  };
}

/** Sets (or, with `undefined`, removes) one config field. Typing in the field coalesces. */
export function updateNodeConfig(
  nodeId: string,
  key: string,
  value: JsonValue | undefined,
): Command {
  return {
    type: "updateNodeConfig",
    label: { key: "command.updateNodeConfig" },
    coalesceKey: `config:${nodeId}:${key}`,
    apply(doc) {
      const n = doc.nodes.find((x) => x.id === nodeId);
      if (!n) return;
      if (value === undefined) delete n.config[key];
      else n.config[key] = value;
    },
  };
}

export function updateWorkflowMeta(patch: { name?: string; description?: string }): Command {
  return {
    type: "updateWorkflowMeta",
    label: { key: "command.updateWorkflowMeta" },
    coalesceKey: `meta:${Object.keys(patch).sort().join(",")}`,
    apply(doc) {
      if (patch.name?.trim()) doc.name = patch.name.trim().slice(0, 80);
      if (patch.description !== undefined) {
        if (patch.description) doc.description = patch.description;
        else delete doc.description;
      }
    },
  };
}

export function updateNodeSettings(
  nodeId: string,
  patch: Pick<
    Partial<NodeInstance>,
    "provider" | "retry" | "timeoutMs" | "cache" | "disabled" | "pinnedOutput"
  >,
): Command {
  return {
    type: "updateNodeSettings",
    label: { key: "command.updateNodeSettings" },
    apply(doc) {
      const node = doc.nodes.find((candidate) => candidate.id === nodeId);
      if (node) Object.assign(node, patch);
    },
  };
}

export function updateWorkflowSettings(
  patch: Pick<Partial<Workflow>, "inputs" | "outputs" | "vars" | "defaults" | "meta">,
): Command {
  return {
    type: "updateWorkflowMeta",
    label: { key: "command.updateWorkflowMeta" },
    apply(doc) {
      Object.assign(doc, patch);
    },
  };
}
