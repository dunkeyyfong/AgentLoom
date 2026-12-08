import type { Workflow } from "@agentloom/schema";
import { applyPatches, enablePatches, type Patch, produceWithPatches } from "immer";
import { create } from "zustand";
import { planOrder } from "../lib/plan-order.js";
import type { Command, CommandType } from "./commands.js";

enablePatches();

const MAX_HISTORY = 200;
const COALESCE_MS = 600;

interface HistoryEntry {
  type: CommandType;
  label: Command["label"];
  patches: Patch[];
  inverse: Patch[];
  coalesceKey?: string;
  at: number;
}

export interface Selection {
  nodes: string[];
  edges: string[];
}

export interface GraphState {
  /** The workflow document: the single source of truth of the canvas (§8.3). */
  doc: Workflow | undefined;
  selection: Selection;
  past: HistoryEntry[];
  future: HistoryEntry[];
  /** Bumped on every document change (commands, undo, redo); autosave watches it. */
  revision: number;
  load(doc: Workflow): void;
  run(command: Command, now?: number): void;
  undo(): void;
  redo(): void;
  select(selection: Partial<Selection>): void;
  clearSelection(): void;
}

const EMPTY: Selection = { nodes: [], edges: [] };

/** Keeps the selection pointing at things that still exist. */
function prune(sel: Selection, doc: Workflow): Selection {
  const nodes = new Set(doc.nodes.map((n) => n.id));
  const edges = new Set(doc.edges.map((e) => e.id));
  const next = {
    nodes: sel.nodes.filter((id) => nodes.has(id)),
    edges: sel.edges.filter((id) => edges.has(id)),
  };
  return next.nodes.length === sel.nodes.length && next.edges.length === sel.edges.length
    ? sel
    : next;
}

export const useGraphStore = create<GraphState>()((set, get) => ({
  doc: undefined,
  selection: EMPTY,
  past: [],
  future: [],
  revision: 0,

  load(doc) {
    set({ doc, selection: EMPTY, past: [], future: [], revision: 0 });
  },

  run(command, now = Date.now()) {
    const { doc, past, selection, revision } = get();
    if (!doc) return;
    const [next, patches, inverse] = produceWithPatches(doc, (d) => command.apply(d));
    if (patches.length === 0) return;
    const last = past.at(-1);
    let history: HistoryEntry[];
    if (
      command.coalesceKey !== undefined &&
      last?.coalesceKey === command.coalesceKey &&
      now - last.at <= COALESCE_MS
    ) {
      history = [
        ...past.slice(0, -1),
        {
          ...last,
          patches: [...last.patches, ...patches],
          inverse: [...inverse, ...last.inverse],
          at: now,
        },
      ];
    } else {
      const entry: HistoryEntry = {
        type: command.type,
        label: command.label,
        patches,
        inverse,
        at: now,
        ...(command.coalesceKey === undefined ? {} : { coalesceKey: command.coalesceKey }),
      };
      history = [...past, entry].slice(-MAX_HISTORY);
    }
    set({
      doc: next,
      past: history,
      future: [],
      selection: prune(selection, next),
      revision: revision + 1,
    });
  },

  undo() {
    const { doc, past, future, selection, revision } = get();
    const entry = past.at(-1);
    if (!doc || !entry) return;
    const next = applyPatches(doc, entry.inverse);
    set({
      doc: next,
      past: past.slice(0, -1),
      future: [...future, entry],
      selection: prune(selection, next),
      revision: revision + 1,
    });
  },

  redo() {
    const { doc, past, future, selection, revision } = get();
    const entry = future.at(-1);
    if (!doc || !entry) return;
    const next = applyPatches(doc, entry.patches);
    set({
      doc: next,
      past: [...past, { ...entry, at: 0 }],
      future: future.slice(0, -1),
      selection: prune(selection, next),
      revision: revision + 1,
    });
  },

  select(selection) {
    const prev = get().selection;
    const next = { ...prev, ...selection };
    const same = (a: string[], b: string[]) =>
      a.length === b.length && a.every((x, i) => x === b[i]);
    if (same(prev.nodes, next.nodes) && same(prev.edges, next.edges)) return;
    set({ selection: next });
  },

  clearSelection() {
    const { nodes, edges } = get().selection;
    if (nodes.length > 0 || edges.length > 0) set({ selection: EMPTY });
  },
}));

const orders = new WeakMap<Workflow, Map<string, number>>();
/** Step numbers of a document, computed once per document version (cards select their own). */
export function orderOf(doc: Workflow | undefined): Map<string, number> | undefined {
  if (!doc) return undefined;
  let o = orders.get(doc);
  if (!o) {
    o = planOrder(doc);
    orders.set(doc, o);
  }
  return o;
}
