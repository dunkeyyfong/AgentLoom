import {
  applyNodeChanges,
  Background,
  BackgroundVariant,
  type Connection,
  Controls,
  type EdgeChange,
  type Edge as FlowEdge,
  type Node as FlowNode,
  MiniMap,
  type NodeChange,
  ReactFlow,
  useReactFlow,
} from "@xyflow/react";
import { MousePointerClick } from "lucide-react";
import { type DragEvent, useCallback, useEffect, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { useMetaIndex } from "../../../api/use-meta-index.js";
import { snap } from "../../../lib/auto-connect.js";
import { checkConnection, edgeId, portOf } from "../../../lib/connect-rules.js";
import { connect, moveNodes, removeNodes } from "../../../stores/commands.js";
import { useGraphStore } from "../../../stores/graph-store.js";
import { useUiStore } from "../../../stores/ui-store.js";
import { toast } from "../../common/toaster.js";
import { Button } from "../../ui/button.js";
import { Tooltip } from "../../ui/tooltip.js";
import { useAddNode } from "../use-add-node.js";
import { NodeCard } from "./node-card.js";
import { TypedEdge } from "./typed-edge.js";

export const NODE_DRAG_TYPE = "application/agentloom-node";

const nodeTypes = { step: NodeCard };
const toConnection = (c: Connection | FlowEdge) =>
  c.sourceHandle && c.targetHandle
    ? {
        source: c.source,
        sourcePort: c.sourceHandle,
        target: c.target,
        targetPort: c.targetHandle,
      }
    : undefined;
const edgeTypes = { typed: TypedEdge };

/**
 * The React Flow canvas (§8). The graph store's document is the source of truth: React Flow
 * nodes/edges are derived, and its changes become commands. Positions are kept locally while
 * dragging and written on drag end only (§8.3).
 */
export function Canvas() {
  const { t } = useTranslation("editor");
  const doc = useGraphStore((s) => s.doc);
  const selection = useGraphStore((s) => s.selection);
  const metas = useMetaIndex();
  const mode = useUiStore((s) => s.mode);
  const rf = useReactFlow();
  const addNode = useAddNode();

  const derivedNodes = useMemo<FlowNode[]>(
    () =>
      (doc?.nodes ?? [])
        .filter((n) => n.parentId === undefined)
        .map((n) => ({
          id: n.id,
          type: "step",
          position: n.position,
          data: {},
          selected: selection.nodes.includes(n.id),
        })),
    [doc?.nodes, selection.nodes],
  );
  const edges = useMemo<FlowEdge[]>(
    () =>
      (doc?.edges ?? []).map((e) => ({
        id: e.id,
        source: e.source,
        sourceHandle: e.sourcePort,
        target: e.target,
        targetHandle: e.targetPort,
        type: "typed",
        selected: selection.edges.includes(e.id),
        data: {
          portType: doc
            ? portOf(doc, metas.get, e.source, "outputs", e.sourcePort)?.type
            : undefined,
        },
      })),
    [doc, selection.edges, metas],
  );

  // Local copy for drag frames; re-synced (keeping measurements) whenever the document changes.
  const [nodes, setNodes] = useState<FlowNode[]>(derivedNodes);
  useEffect(() => {
    setNodes((prev) => {
      const measured = new Map(prev.map((n) => [n.id, n.measured]));
      return derivedNodes.map((n) => {
        const m = measured.get(n.id);
        return m ? { ...n, measured: m } : n;
      });
    });
  }, [derivedNodes]);

  const applySelect = useCallback(
    (kind: "nodes" | "edges", changes: (NodeChange | EdgeChange)[]) => {
      const picks = changes.filter(
        (c): c is Extract<NodeChange, { type: "select" }> => c.type === "select",
      );
      if (picks.length === 0) return;
      const current = new Set(useGraphStore.getState().selection[kind]);
      for (const c of picks) {
        if (c.selected) current.add(c.id);
        else current.delete(c.id);
      }
      useGraphStore.getState().select({ [kind]: [...current] });
    },
    [],
  );

  const onNodesChange = useCallback(
    (changes: NodeChange[]) => {
      applySelect("nodes", changes);
      const local = changes.filter((c) => c.type === "position" || c.type === "dimensions");
      if (local.length > 0) setNodes((nds) => applyNodeChanges(local, nds));
    },
    [applySelect],
  );
  const onEdgesChange = useCallback(
    (changes: EdgeChange[]) => applySelect("edges", changes),
    [applySelect],
  );

  const isValidConnection = useCallback(
    (c: Connection | FlowEdge) => {
      const conn = toConnection(c);
      const d = useGraphStore.getState().doc;
      return Boolean(conn && d && checkConnection(d, metas.get, conn).ok);
    },
    [metas],
  );

  const onConnect = useCallback(
    (c: Connection) => {
      const conn = toConnection(c);
      const { doc: d, run } = useGraphStore.getState();
      if (!conn || !d) return;
      const check = checkConnection(d, metas.get, conn);
      if (!check.ok) {
        if (check.reason === "cycle") toast("error", t("canvas.refusedCycle"));
        else if (check.reason === "incompatible") toast("error", t("canvas.refusedIncompatible"));
        return;
      }
      run(
        connect(
          {
            id: edgeId(
              conn,
              d.edges.map((e) => e.id),
            ),
            ...conn,
          },
          check.replaces,
        ),
      );
      if (check.replaces) toast("info", t("canvas.edgeReplaced"));
    },
    [metas, t],
  );

  const onNodeDragStop = useCallback((_e: unknown, _node: FlowNode, dragged: FlowNode[]) => {
    const positions: Record<string, { x: number; y: number }> = {};
    for (const n of dragged) positions[n.id] = { x: snap(n.position.x), y: snap(n.position.y) };
    useGraphStore.getState().run(moveNodes(positions));
  }, []);

  const onDelete = useCallback(
    ({ nodes: ns, edges: es }: { nodes: FlowNode[]; edges: FlowEdge[] }) => {
      if (ns.length === 0 && es.length === 0) return;
      useGraphStore.getState().run(
        removeNodes(
          ns.map((n) => n.id),
          es.map((e) => e.id),
        ),
      );
    },
    [],
  );

  const onDragOver = useCallback((e: DragEvent) => {
    if (e.dataTransfer.types.includes(NODE_DRAG_TYPE)) {
      e.preventDefault();
      e.dataTransfer.dropEffect = "copy";
    }
  }, []);
  const onDrop = useCallback(
    (e: DragEvent) => {
      const typeRef = e.dataTransfer.getData(NODE_DRAG_TYPE);
      if (!typeRef) return;
      e.preventDefault();
      addNode(typeRef, rf.screenToFlowPosition({ x: e.clientX, y: e.clientY }));
    },
    [addNode, rf],
  );

  const many = nodes.length > 12;
  return (
    <div className="relative h-full w-full bg-canvas-bg" data-testid="canvas">
      <ReactFlow
        nodes={nodes}
        edges={edges}
        nodeTypes={nodeTypes}
        edgeTypes={edgeTypes}
        onNodesChange={onNodesChange}
        onEdgesChange={onEdgesChange}
        onConnect={onConnect}
        isValidConnection={isValidConnection}
        onNodeDragStop={onNodeDragStop}
        onDelete={onDelete}
        onDragOver={onDragOver}
        onDrop={onDrop}
        onPaneClick={() => useGraphStore.getState().clearSelection()}
        snapToGrid
        snapGrid={[16, 16]}
        minZoom={0.25}
        maxZoom={2}
        fitView
        fitViewOptions={{ padding: 0.2, maxZoom: 1 }}
        deleteKeyCode={["Backspace", "Delete"]}
        selectionKeyCode="Shift"
        multiSelectionKeyCode={["Meta", "Control"]}
        panActivationKeyCode="Space"
        nodesFocusable
        edgesFocusable
        onlyRenderVisibleElements={nodes.length > 150}
        proOptions={{ hideAttribution: true }}
        aria-label={t("canvas.label")}
      >
        <Background
          variant={BackgroundVariant.Dots}
          gap={16}
          size={1.5}
          color="var(--canvas-dot)"
        />
        <Controls position="bottom-left" showInteractive />
        {(mode === "advanced" || many) && (
          <MiniMap position="bottom-right" pannable zoomable className="!bg-bg-elevated" />
        )}
      </ReactFlow>
      {nodes.length === 0 && (
        <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
          <div className="pointer-events-auto flex flex-col items-center gap-3 rounded-dialog border border-dashed border-border-strong bg-bg-elevated/80 p-8 text-center">
            <MousePointerClick className="size-8 text-fg-subtle" aria-hidden />
            <h2 className="text-panel font-semibold">{t("canvas.emptyTitle")}</h2>
            <p className="text-fg-muted">← {t("canvas.emptyDrag")}</p>
            <Tooltip content={t("canvas.templateSoon")}>
              <span>
                <Button disabled>{t("canvas.emptyTemplate")}</Button>
              </span>
            </Tooltip>
          </div>
        </div>
      )}
    </div>
  );
}
