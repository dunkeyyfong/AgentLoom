import { describe, expect, it } from "vitest";
import { checkConnection, edgeId, portOf } from "../../src/lib/connect-rules.js";
import { doc, metas } from "./helpers.js";

const base = () =>
  doc(
    [
      { id: "input", type: "input.text@1" },
      { id: "ask", type: "ai.prompt@1" },
      { id: "save", type: "file.save@1" },
      { id: "fork", type: "logic.if@1" },
      { id: "file", type: "input.file@1" },
    ],
    [["input.text", "ask.text"]],
  );

describe("connect rules (§8.5)", () => {
  it("accepts compatible ports and reports the edge an occupied single input replaces", () => {
    const d = base();
    expect(
      checkConnection(d, metas.get, {
        source: "ask",
        sourcePort: "text",
        target: "save",
        targetPort: "content",
      }),
    ).toEqual({ ok: true });
    d.nodes.push({ id: "input_2", type: "input.text@1", position: { x: 0, y: 0 }, config: {} });
    expect(
      checkConnection(d, metas.get, {
        source: "input_2",
        sourcePort: "text",
        target: "ask",
        targetPort: "text",
      }),
    ).toEqual({ ok: true, replaces: "e0" });
  });

  it("refuses self-loops, unknown ports, incompatible types, duplicates and cycles", () => {
    const d = base();
    const c = (source: string, sourcePort: string, target: string, targetPort: string) =>
      checkConnection(d, metas.get, { source, sourcePort, target, targetPort });
    expect(c("ask", "text", "ask", "text")).toEqual({ ok: false, reason: "self" });
    expect(c("ask", "nope", "save", "content")).toEqual({ ok: false, reason: "unknown" });
    expect(c("ghost", "text", "save", "content")).toEqual({ ok: false, reason: "unknown" });
    expect(c("file", "file", "ask", "text")).toEqual({ ok: false, reason: "incompatible" });
    expect(c("input", "text", "ask", "text")).toEqual({ ok: false, reason: "duplicate" });
    d.edges.push({
      id: "e1",
      source: "ask",
      sourcePort: "text",
      target: "fork",
      targetPort: "value",
    });
    expect(c("fork", "true", "ask", "text")).toEqual({ ok: false, reason: "cycle" });
  });

  it("finds ports and makes unique edge ids", () => {
    const d = base();
    expect(portOf(d, metas.get, "ask", "outputs", "text")?.type).toBe("text");
    expect(portOf(d, metas.get, "ghost", "outputs", "text")).toBeUndefined();
    const conn = { source: "a", sourcePort: "x", target: "b", targetPort: "y" };
    expect(edgeId(conn, [])).toBe("e_a_x_b_y");
    expect(edgeId(conn, ["e_a_x_b_y", "e_a_x_b_y_2"])).toBe("e_a_x_b_y_3");
  });
});
