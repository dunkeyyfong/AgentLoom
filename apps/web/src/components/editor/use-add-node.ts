import { useReactFlow } from "@xyflow/react";
import { useCallback } from "react";
import { useTranslation } from "react-i18next";
import { useMetaIndex } from "../../api/use-meta-index.js";
import { autoConnect, snap } from "../../lib/auto-connect.js";
import { newNode } from "../../lib/new-node.js";
import { addNode } from "../../stores/commands.js";
import { useGraphStore } from "../../stores/graph-store.js";
import { useUiStore } from "../../stores/ui-store.js";

/**
 * Adds a node of a type (§7.5). With `position` (drop): there, auto-connected to a card within
 * 120 px. Without (click / Enter): right of the selected node and fed by it, or the viewport centre.
 */
export function useAddNode() {
  const metas = useMetaIndex();
  const rf = useReactFlow();
  const { i18n } = useTranslation();
  return useCallback(
    (typeRef: string, at?: { x: number; y: number }) => {
      const meta = metas.get(typeRef);
      const { doc, selection, run, select } = useGraphStore.getState();
      if (!meta || !doc) return;
      const anchor =
        selection.nodes.length === 1
          ? doc.nodes.find((n) => n.id === selection.nodes[0])
          : undefined;
      let position: { x: number; y: number };
      if (at) position = at;
      else if (anchor) position = { x: anchor.position.x + 320, y: anchor.position.y };
      else {
        const el = document.querySelector(".react-flow");
        const r = el?.getBoundingClientRect();
        position = r
          ? rf.screenToFlowPosition({ x: r.left + r.width / 2, y: r.top + r.height / 2 })
          : { x: 0, y: 0 };
      }
      const node = newNode(meta, doc, { x: snap(position.x), y: snap(position.y) }, i18n.language);
      const edge = autoConnect(doc, metas.get, node, at || !anchor ? {} : { from: anchor.id });
      run(addNode(node, edge ? [edge] : []));
      select({ nodes: [node.id], edges: [] });
      useUiStore.getState().noteUsed(typeRef);
    },
    [metas, rf, i18n],
  );
}
