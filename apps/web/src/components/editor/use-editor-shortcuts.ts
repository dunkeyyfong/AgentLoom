import { useReactFlow } from "@xyflow/react";
import { useEffect } from "react";
import { moveNodes } from "../../stores/commands.js";
import { useGraphStore } from "../../stores/graph-store.js";
import { useUiStore } from "../../stores/ui-store.js";

const typing = (el: EventTarget | null) =>
  el instanceof HTMLElement &&
  (el.isContentEditable || ["INPUT", "TEXTAREA", "SELECT"].includes(el.tagName));

/**
 * Editor keyboard basics (§8.7): undo/redo, select all, fit view, mode toggle, move selection with
 * arrows. Delete is React Flow's `deleteKeyCode`. Ignored while typing in a field.
 */
export function useEditorShortcuts(): void {
  const rf = useReactFlow();
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (typing(e.target)) return;
      const mod = e.ctrlKey || e.metaKey;
      const g = useGraphStore.getState();
      const key = e.key.toLowerCase();
      if (mod && key === "z" && !e.shiftKey) {
        e.preventDefault();
        g.undo();
      } else if (mod && ((key === "z" && e.shiftKey) || key === "y")) {
        e.preventDefault();
        g.redo();
      } else if (mod && key === "a") {
        e.preventDefault();
        g.select({ nodes: (g.doc?.nodes ?? []).map((n) => n.id), edges: [] });
      } else if (mod && e.shiftKey && key === "m") {
        e.preventDefault();
        useUiStore.getState().toggleMode();
      } else if (e.shiftKey && (e.code === "Digit1" || e.key === "!")) {
        e.preventDefault();
        void rf.fitView({ padding: 0.2, duration: 200 });
      } else if (e.key.startsWith("Arrow") && g.selection.nodes.length > 0 && !mod) {
        e.preventDefault();
        const step = e.shiftKey ? 64 : 16;
        const dx = e.key === "ArrowLeft" ? -step : e.key === "ArrowRight" ? step : 0;
        const dy = e.key === "ArrowUp" ? -step : e.key === "ArrowDown" ? step : 0;
        const ids = new Set(g.selection.nodes);
        const positions: Record<string, { x: number; y: number }> = {};
        for (const n of g.doc?.nodes ?? [])
          if (ids.has(n.id)) positions[n.id] = { x: n.position.x + dx, y: n.position.y + dy };
        g.run(moveNodes(positions));
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [rf]);
}
