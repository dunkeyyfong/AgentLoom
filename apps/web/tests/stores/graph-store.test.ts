import { beforeEach, describe, expect, it } from "vitest";
import {
  addNode,
  connect,
  disconnect,
  moveNodes,
  removeNodes,
  renameNode,
  toggleDisabled,
  updateNodeConfig,
  updateWorkflowMeta,
} from "../../src/stores/commands.js";
import { orderOf, useGraphStore } from "../../src/stores/graph-store.js";
import { doc } from "../lib/helpers.js";

const g = () => useGraphStore.getState();
const start = () =>
  doc(
    [
      { id: "input", type: "input.text@1" },
      { id: "ask", type: "ai.prompt@1", x: 300 },
    ],
    [["input.text", "ask.text"]],
  );

beforeEach(() => g().load(start()));

/** Runs a command, checks undo restores the exact document and redo re-applies it. */
function roundTrip(command: Parameters<ReturnType<typeof g>["run"]>[0]) {
  const before = g().doc;
  g().run(command);
  const after = g().doc;
  expect(after).not.toEqual(before);
  g().undo();
  expect(g().doc).toEqual(before);
  g().redo();
  expect(g().doc).toEqual(after);
  return after;
}

describe("graph store commands (§8.10)", () => {
  it("each command does, undoes and redoes", () => {
    const save = {
      id: "save",
      type: "file.save@1" as const,
      position: { x: 600, y: 0 },
      config: {},
    };
    const edge = {
      id: "e9",
      source: "ask",
      sourcePort: "text",
      target: "save",
      targetPort: "content",
    };
    expect(roundTrip(addNode(save, [edge]))?.edges).toHaveLength(2);
    expect(roundTrip(moveNodes({ save: { x: 640, y: 16 } }))?.nodes[2]?.position).toEqual({
      x: 640,
      y: 16,
    });
    expect(roundTrip(renameNode("ask", "  Câu hỏi "))?.nodes[1]?.label).toBe("Câu hỏi");
    expect(roundTrip(renameNode("ask", ""))?.nodes[1]?.label).toBeUndefined();
    expect(roundTrip(toggleDisabled(["ask"]))?.nodes[1]?.disabled).toBe(true);
    expect(roundTrip(toggleDisabled(["ask"]))?.nodes[1]?.disabled).toBeUndefined();
    expect(roundTrip(updateNodeConfig("ask", "prompt", "Hi"))?.nodes[1]?.config.prompt).toBe("Hi");
    expect(
      roundTrip(updateNodeConfig("ask", "prompt", undefined))?.nodes[1]?.config.prompt,
    ).toBeUndefined();
    expect(roundTrip(updateWorkflowMeta({ name: "Mới", description: "d" }))).toMatchObject({
      name: "Mới",
      description: "d",
    });
    expect(roundTrip(updateWorkflowMeta({ description: "" }))?.description).toBeUndefined();
    const other = {
      id: "e10",
      source: "input",
      sourcePort: "text",
      target: "ask",
      targetPort: "text",
    };
    expect(roundTrip(connect(other, "e0"))?.edges.map((e) => e.id)).toEqual(["e9", "e10"]);
    expect(roundTrip(disconnect(["e9"]))?.edges.map((e) => e.id)).toEqual(["e10"]);
    expect(roundTrip(removeNodes(["save"], []))?.nodes.map((n) => n.id)).toEqual(["input", "ask"]);
    expect(roundTrip(removeNodes(["ask"]))?.edges).toEqual([]);
  });

  it("ignores no-op commands, missing nodes and an empty store", () => {
    g().run(renameNode("ghost", "x"));
    g().run(updateNodeConfig("ghost", "a", 1));
    g().run(moveNodes({}));
    expect(g().past).toHaveLength(0);
    useGraphStore.setState({ doc: undefined });
    g().run(renameNode("ask", "x"));
    g().undo();
    g().redo();
    expect(g().doc).toBeUndefined();
  });

  it("coalesces typing in one field within 600 ms into one undo step", () => {
    g().run(updateNodeConfig("ask", "prompt", "H"), 1000);
    g().run(updateNodeConfig("ask", "prompt", "Hi"), 1400);
    g().run(updateNodeConfig("ask", "prompt", "Hi!"), 1900);
    expect(g().past).toHaveLength(1);
    g().run(updateNodeConfig("ask", "prompt", "Hi!?"), 3000);
    expect(g().past).toHaveLength(2);
    g().undo();
    g().undo();
    expect(g().doc?.nodes[1]?.config.prompt).toBeUndefined();
  });

  it("clears redo on a new command, caps history at 200, bumps the revision", () => {
    g().run(renameNode("ask", "a"));
    g().undo();
    expect(g().future).toHaveLength(1);
    g().run(renameNode("ask", "b"));
    expect(g().future).toHaveLength(0);
    for (let i = 0; i < 210; i++) g().run(moveNodes({ ask: { x: i, y: 1 } }));
    expect(g().past).toHaveLength(200);
    expect(g().revision).toBeGreaterThan(200);
    expect(g().past.at(-1)?.label).toEqual({ key: "command.moveNodes", count: 1 });
  });

  it("keeps the selection on existing things and skips equal selections", () => {
    g().select({ nodes: ["ask"], edges: ["e0"] });
    const sel = g().selection;
    g().select({ nodes: ["ask"] });
    expect(g().selection).toBe(sel);
    g().run(removeNodes(["ask"]));
    expect(g().selection).toEqual({ nodes: [], edges: [] });
    g().undo();
    g().select({ nodes: ["input"] });
    g().clearSelection();
    expect(g().selection).toEqual({ nodes: [], edges: [] });
    const cleared = g().selection;
    g().clearSelection();
    expect(g().selection).toBe(cleared);
  });

  it("computes step numbers once per document", () => {
    const d = g().doc;
    expect(orderOf(d)).toBe(orderOf(d));
    expect([...(orderOf(d)?.entries() ?? [])]).toEqual([
      ["input", 1],
      ["ask", 2],
    ]);
    expect(orderOf(undefined)).toBeUndefined();
  });
});
