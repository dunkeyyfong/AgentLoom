import { describe, expect, it } from "vitest";
import { extractJsonRefs, extractRefs, referencedNodeIds } from "../src/extract-refs.js";

describe("extractRefs", () => {
  it("lists refs in order with spans, skipping literals", () => {
    const source =
      'A {{ nodes.fetch.output.text | trim }} B {{ inputs.topic }} {{ "{{" }} {{ nodes.fetch.output.meta.status }}';
    const refs = extractRefs(source);
    expect(refs.map((r) => source.slice(r.span.start, r.span.end))).toEqual([
      "nodes.fetch.output.text",
      "inputs.topic",
      "nodes.fetch.output.meta.status",
    ]);
    expect(refs[0]).toEqual({
      root: "nodes",
      nodeId: "fetch",
      port: "text",
      segments: ["fetch", "output", "text"],
      span: { start: 5, end: 28 },
    });
    expect(refs[1]).toEqual({ root: "inputs", segments: ["topic"], span: expect.any(Object) });
    expect(refs[2]).toMatchObject({ nodeId: "fetch", port: "meta" });
    expect(referencedNodeIds(refs)).toEqual(["fetch"]);
  });

  it("throws on unparsable source", () => {
    expect(() => extractRefs("{{ x")).toThrow(expect.objectContaining({ code: "EXPR_SYNTAX" }));
  });
});

describe("extractJsonRefs", () => {
  it("collects refs with fields and every error", () => {
    const { refs, errors } = extractJsonRefs({
      prompt: "{{ nodes.a.output.text }} and {{ nodes.b.output.text }}",
      args: { list: ["{{ nodes.a.output.x }}", "{{ oops }}", 3] },
      bad: "{{ inputs.x",
      n: null,
    });
    expect(refs.map((r) => [r.field, r.root === "nodes" ? r.nodeId : r.root])).toEqual([
      ["prompt", "a"],
      ["prompt", "b"],
      ["args.list[0]", "a"],
    ]);
    expect(referencedNodeIds(refs)).toEqual(["a", "b"]);
    expect(errors.map((e) => [e.code, e.details?.field])).toEqual([
      ["EXPR_UNKNOWN_REF", "args.list[1]"],
      ["EXPR_SYNTAX", "bad"],
    ]);
    expect(extractJsonRefs("{{ x }}").errors[0]?.message).toMatch(/^\(value\):/);
  });
});
