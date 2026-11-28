import { describe, expect, it } from "vitest";
import type { CompileOptions } from "../src/compile-options.js";
import { compileWorkflow, isCompileErrors } from "../src/compile-workflow.js";
import type { ExecutionPlan } from "../src/execution-plan.js";
import { suggestConverter } from "../src/port-converters.js";
import { edge, node, workflow } from "./fixtures/build.js";
import { fakeRegistry } from "./fixtures/registry.js";

const registry = fakeRegistry();

function planOf(doc: unknown, opts?: CompileOptions): ExecutionPlan {
  const r = compileWorkflow(doc, registry, opts);
  if (isCompileErrors(r)) throw new Error(r.map((e) => `${e.code}: ${e.message}`).join("\n"));
  return r;
}

/** Errors as `{ code, ...details }` for compact assertions. */
function errorsOf(doc: unknown, opts?: CompileOptions) {
  const r = compileWorkflow(doc, registry, opts);
  if (!isCompileErrors(r)) throw new Error("expected compile errors, got a plan");
  return r.map((e): { code: string } & Record<string, unknown> => ({ code: e.code, ...e.details }));
}

const order = (plan: ExecutionPlan) => plan.steps.map((s) => s.nodeId);

/** data.list → For each { ask (item → text, text → result) } → save */
const foreachDoc = (
  extra: { nodes?: ReturnType<typeof node>[]; edges?: ReturnType<typeof edge>[] } = {},
) =>
  workflow({
    nodes: [
      node("list", "data.list@1"),
      node("each", "logic.foreach@1", { x: 200 }),
      node("ask", "ai.prompt@1", { parentId: "each", config: { prompt: "Explain {{ item }}" } }),
      node("save", "file.save@1", { x: 400 }),
      ...(extra.nodes ?? []),
    ],
    edges: [
      edge("e1", "list.items", "each.list"),
      edge("e2", "each.item", "ask.text"),
      edge("e3", "ask.text", "each.result"),
      edge("e4", "each.results", "save.content"),
      ...(extra.edges ?? []),
    ],
  });

describe("compileWorkflow: plans", () => {
  it("orders a linear workflow and records dependencies", () => {
    const plan = planOf(
      workflow({
        nodes: [
          node("save", "file.save@1", { x: 400 }),
          node("ask", "ai.prompt@1", {
            x: 200,
            config: { prompt: "Hi {{ nodes.src.output.text }}" },
          }),
          node("src", "input.text@1"),
        ],
        edges: [edge("e1", "src.text", "ask.text"), edge("e2", "ask.text", "save.content")],
      }),
    );
    expect(plan).toEqual({
      workflowId: "test-wf",
      version: 0,
      subgraphs: {},
      steps: [
        { nodeId: "src", order: 1, dependsOn: [], resources: [] },
        { nodeId: "ask", order: 2, dependsOn: ["src"], resources: [] },
        { nodeId: "save", order: 3, dependsOn: ["ask"], resources: [] },
      ],
    });
  });

  it("breaks ties by canvas x, then y, then id", () => {
    const plan = planOf(
      workflow({
        nodes: [
          node("c", "input.text@1", { x: 100 }),
          node("b", "input.text@1", { x: 0, y: 50 }),
          node("z", "input.text@1", { x: 0, y: 0 }),
          node("a", "input.text@1", { x: 0, y: 0 }),
        ],
      }),
    );
    expect(order(plan)).toEqual(["a", "z", "b", "c"]);
  });

  it("does not let an expression reference reorder steps", () => {
    // `late` is upstream through an edge; the ref alone adds no dependency, edges decide.
    const plan = planOf(
      workflow({
        nodes: [
          node("late", "input.text@1", { x: 500 }),
          node("ask", "ai.prompt@1", { x: 0, config: { prompt: "{{ nodes.late.output.text }}" } }),
        ],
        edges: [edge("e1", "late.text", "ask.text")],
      }),
    );
    expect(order(plan)).toEqual(["late", "ask"]);
  });

  it("plans a For each body as a sub-plan (ADR-0010)", () => {
    const plan = planOf(foreachDoc(), { version: 7 });
    expect(order(plan)).toEqual(["list", "each", "save"]);
    expect(plan.steps[1]).toMatchObject({ nodeId: "each", dependsOn: ["list"] });
    expect(plan.subgraphs).toEqual({
      each: {
        workflowId: "test-wf",
        version: 7,
        steps: [{ nodeId: "ask", order: 1, dependsOn: [], resources: [] }],
        subgraphs: {},
      },
    });
  });

  it("nests containers and lets an outer node feed an inner one", () => {
    const plan = planOf(
      workflow({
        nodes: [
          node("topic", "input.text@1", { x: 300 }),
          node("list", "data.list@1"),
          node("outer", "logic.foreach@1", { x: 400 }),
          node("inner", "logic.foreach@1", { parentId: "outer" }),
          node("ask", "ai.prompt@1", { parentId: "inner", config: { prompt: "{{ index }}" } }),
        ],
        edges: [
          edge("e1", "list.items", "outer.list"),
          edge("e2", "outer.item", "inner.list"),
          edge("e3", "topic.text", "ask.text"),
          edge("e4", "ask.text", "inner.result"),
          edge("e5", "inner.results", "outer.result"),
        ],
      }),
    );
    expect(order(plan)).toEqual(["list", "topic", "outer"]);
    expect(plan.steps[2]?.dependsOn).toEqual(["list", "topic"]);
    expect(order(plan.subgraphs.outer as ExecutionPlan)).toEqual(["inner"]);
    expect(order(plan.subgraphs.outer?.subgraphs.inner as ExecutionPlan)).toEqual(["ask"]);
  });

  it("collects resources from the node type and the provider", () => {
    const opts: CompileOptions = {
      providerResources: (ref) => (ref.startsWith("claude-cli:") ? ["cli.claude"] : []),
      defaultModel: "openrouter:x/y",
    };
    const doc = workflow({
      defaults: { model: "claude-cli:sonnet" },
      nodes: [
        node("asr", "audio.transcribe@1", { config: { audio: "{{ inputs.a }}" } }),
        node("ask", "ai.prompt@1", { x: 1, provider: "default", config: { prompt: "p" } }),
        node("ask2", "ai.prompt@1", { x: 2, provider: "claude-cli:opus", config: { prompt: "p" } }),
      ],
      inputs: [{ key: "a", type: "audio" }],
    });
    expect(planOf(doc, opts).steps.map((s) => s.resources)).toEqual([
      ["gpu"],
      ["cli.claude"],
      ["cli.claude"],
    ]);
    const noDefaults = { ...doc, defaults: undefined };
    expect(planOf(noDefaults, opts).steps[1]?.resources).toEqual([]);
  });

  it("accepts required inputs set in config, templates in typed fields, multiple edges, disabled nodes", () => {
    const plan = planOf(
      workflow({
        vars: { t: 0.5 },
        nodes: [
          node("a", "input.text@1"),
          node("b", "input.text@1", { y: 1 }),
          node("m", "logic.merge@1", { x: 1 }),
          node("ask", "ai.prompt@1", {
            x: 2,
            config: { prompt: "p", temperature: "{{ vars.t }}" },
          }),
          node("save", "file.save@1", { x: 3, config: { content: "hello" } }),
          node("off", "file.save@1", {
            x: 4,
            disabled: true,
            config: { bogus: "{{ nodes.zz.output.x }}" },
          }),
        ],
        edges: [edge("e1", "a.text", "m.in"), edge("e2", "b.text", "m.in")],
      }),
    );
    expect(order(plan)).toEqual(["a", "b", "m", "ask", "save", "off"]);
  });
});

describe("compileWorkflow: errors", () => {
  it("stops at the schema step with WORKFLOW_INVALID", () => {
    expect(errorsOf({ nodes: "nope" }).map((e) => e.code)).toEqual(["WORKFLOW_INVALID"]);
  });

  it("reports missing node types with a hint about installed versions", () => {
    const r = compileWorkflow(
      workflow({ nodes: [node("a", "ai.prompt@2"), node("b", "foo.bar@1", { x: 1 })] }),
      registry,
    );
    expect(isCompileErrors(r) && r.map((e) => [e.code, e.details?.nodeId, e.hint])).toEqual([
      ["NODE_TYPE_MISSING", "a", expect.stringContaining("@1, @3")],
      ["NODE_TYPE_MISSING", "b", "Install the plugin that provides foo.bar@1."],
    ]);
  });

  it("reports invalid configs with the field path", () => {
    expect(
      errorsOf(workflow({ nodes: [node("a", "ai.prompt@1", { config: { prompt: "" } })] })),
    ).toEqual([
      expect.objectContaining({ code: "NODE_CONFIG_INVALID", nodeId: "a", field: "prompt" }),
    ]);
  });

  it.each([
    ["dangling_edge", [node("a", "input.text@1")], [edge("e", "a.text", "ghost.text")]],
    [
      "unknown_port",
      [node("a", "input.text@1"), node("b", "ai.prompt@1", { config: { prompt: "p" } })],
      [edge("e", "a.nope", "b.text")],
    ],
    [
      "unknown_port",
      [node("a", "input.text@1"), node("b", "ai.prompt@1", { config: { prompt: "p" } })],
      [edge("e", "a.text", "b.nope")],
    ],
    [
      "port_has_many_edges",
      [
        node("a", "input.text@1"),
        node("b", "input.text@1"),
        node("c", "ai.prompt@1", { config: { prompt: "p" } }),
      ],
      [edge("e1", "a.text", "c.text"), edge("e2", "b.text", "c.text")],
    ],
    ["parent_missing", [node("a", "input.text@1", { parentId: "ghost" })], []],
    [
      "parent_not_container",
      [node("p", "input.text@1"), node("a", "input.text@1", { parentId: "p" })],
      [],
    ],
    [
      "parent_not_container",
      [node("a", "logic.foreach@1", { parentId: "a", config: { list: "x" } })],
      [],
    ],
  ])("reports GRAPH_INVALID %s", (reason, nodes, edges) => {
    const errs = errorsOf(workflow({ nodes, edges })).filter((e) => e.code === "GRAPH_INVALID");
    expect(errs).toEqual([expect.objectContaining({ reason })]);
  });

  it("reports containers nested in a ring once and detaches them", () => {
    const errs = errorsOf(
      workflow({
        nodes: [
          node("x", "logic.foreach@1", { parentId: "y", config: { list: "l" } }),
          node("y", "logic.foreach@1", { parentId: "x", config: { list: "l" } }),
        ],
      }),
    );
    expect(errs.filter((e) => e.code === "GRAPH_INVALID")).toEqual([
      expect.objectContaining({ reason: "parent_cycle", nodeIds: ["x", "y"] }),
    ]);
  });

  it.each([
    [
      "inner → outer step",
      [node("out", "file.save@1", { x: 900 })],
      [edge("e9", "ask.text", "out.content")],
    ],
    [
      "container output → own child",
      [node("ask2", "ai.prompt@1", { parentId: "each", config: { prompt: "p" } })],
      [edge("e9", "each.results", "ask2.text")],
    ],
    ["child → container outer input", [], [edge("e9", "ask.text", "each.list")]],
  ])("rejects an edge that crosses a For each boundary: %s", (_name, nodes, edges) => {
    const errs = errorsOf(foreachDoc({ nodes, edges }));
    expect(errs).toContainEqual(
      expect.objectContaining({
        code: "GRAPH_INVALID",
        reason: "edge_crosses_scope",
        edgeId: "e9",
      }),
    );
  });

  it("reports cycles at top level and inside a body", () => {
    const top = errorsOf(
      workflow({
        nodes: [
          node("a", "ai.prompt@1", { config: { prompt: "p" } }),
          node("b", "ai.prompt@1", { config: { prompt: "p" } }),
        ],
        edges: [edge("e1", "a.text", "b.text"), edge("e2", "b.text", "a.text")],
      }),
    );
    expect(top).toEqual([expect.objectContaining({ code: "GRAPH_CYCLE", nodeIds: ["a", "b"] })]);

    const inner = errorsOf(
      foreachDoc({
        nodes: [node("ask2", "logic.merge@1", { parentId: "each" })],
        edges: [edge("e5", "ask.text", "ask2.in"), edge("e6", "ask2.out", "ask.text")],
      }),
    );
    expect(inner).toContainEqual(
      expect.objectContaining({ code: "GRAPH_CYCLE", parentId: "each" }),
    );
  });

  it("reports port type mismatches with a converter hint when one exists", () => {
    const r = compileWorkflow(
      workflow({
        nodes: [
          node("dl", "video.download@1"),
          node("asr", "audio.transcribe@1", { x: 1 }),
          node("list", "data.list@1"),
          node("ask", "ai.prompt@1", { x: 1, y: 1, config: { prompt: "p" } }),
        ],
        edges: [edge("e1", "dl.video", "asr.audio"), edge("e2", "list.items", "ask.text")],
      }),
      registry,
    );
    expect(
      isCompileErrors(r) && r.map((e) => ({ code: e.code, hint: e.hint, ...e.details })),
    ).toEqual([
      {
        code: "PORT_TYPE_MISMATCH",
        edgeId: "e1",
        expected: "audio",
        actual: "video",
        converter: "video.extract_audio@1",
        hint: "Put a video.extract_audio@1 node between them.",
      },
      {
        code: "PORT_TYPE_MISMATCH",
        edgeId: "e2",
        expected: "text",
        actual: "list<text>",
        hint: undefined,
      },
    ]);
  });

  it("reports unconnected required inputs, including a container's body input", () => {
    const errs = errorsOf(
      workflow({
        nodes: [
          node("save", "file.save@1", { config: { content: "" } }),
          node("each", "logic.foreach@1", {
            x: 1,
            config: { list: "{{ inputs.l }}", result: "x" },
          }),
        ],
        inputs: [{ key: "l", type: "list<text>" }],
      }),
    );
    expect(errs).toEqual([
      { code: "PORT_REQUIRED", nodeId: "save", port: "content" },
      { code: "PORT_REQUIRED", nodeId: "each", port: "result" },
    ]);
  });
});

describe("compileWorkflow: expressions", () => {
  const ask = (id: string, prompt: string, opts = {}) =>
    node(id, "ai.prompt@1", { config: { prompt }, ...opts });
  const codes = (doc: unknown, opts?: CompileOptions) =>
    errorsOf(doc, opts).map((e) => [e.code, e.nodeId ?? e.output, e.field]);

  it("reports syntax and shape errors with the node and field", () => {
    const doc = workflow({
      nodes: [ask("a", "{{ nodes.x. }}"), ask("b", "{{ secrets.k }}", { x: 1 })],
    });
    expect(codes(doc)).toEqual([
      ["EXPR_SYNTAX", "a", "prompt"],
      ["EXPR_UNKNOWN_REF", "b", "prompt"],
    ]);
  });

  it("checks inputs, vars and exposed env names", () => {
    const doc = workflow({
      inputs: [{ key: "topic", type: "text" }],
      vars: { tone: "calm" },
      nodes: [
        ask(
          "a",
          "{{ inputs.topic }} {{ inputs.nope }} {{ vars.tone }} {{ vars.nope }} {{ env.HOME }} {{ env.LANG }} {{ run.id }}",
        ),
      ],
    });
    expect(errorsOf(doc, { exposedEnv: ["LANG"] }).map((e) => e.ref)).toEqual([
      "nope",
      "nope",
      "HOME",
    ]);
  });

  it("allows item and index only inside a container", () => {
    expect(codes(workflow({ nodes: [ask("a", "{{ item }} {{ index }}")] }))).toEqual([
      ["EXPR_UNKNOWN_REF", "a", "prompt"],
      ["EXPR_UNKNOWN_REF", "a", "prompt"],
    ]);
    expect(isCompileErrors(compileWorkflow(foreachDoc(), registry))).toBe(false);
  });

  it("checks node refs: unknown node, unknown port, not upstream", () => {
    const doc = workflow({
      nodes: [
        node("src", "input.text@1"),
        node("side", "input.text@1", { y: 1 }),
        ask(
          "a",
          "{{ nodes.ghost.output.text }} {{ nodes.src.output.nope }} {{ nodes.side.output.text }} {{ nodes.src.output.text }}",
          { x: 1 },
        ),
      ],
      edges: [edge("e1", "src.text", "a.text")],
    });
    expect(errorsOf(doc).map((e) => [e.code, e.ref])).toEqual([
      ["EXPR_UNKNOWN_REF", "ghost.output.text"],
      ["EXPR_UNKNOWN_REF", "src.output.nope"],
      ["EXPR_NOT_ANCESTOR", "side.output.text"],
    ]);
  });

  it("sees outer upstream nodes from a body, but never its own container or a sibling body", () => {
    const doc = foreachDoc({
      nodes: [
        node("topic", "input.text@1", { x: 100 }),
        node("each2", "logic.foreach@1", { x: 300 }),
        node("ask2", "ai.prompt@1", {
          parentId: "each2",
          config: { prompt: "{{ nodes.ask.output.text }}" },
        }),
        ask("ask3", "{{ nodes.topic.output.text }} {{ nodes.each.output.results }}", {
          parentId: "each",
          y: 1,
        }),
      ],
      edges: [
        edge("e5", "topic.text", "each.list"),
        edge("e6", "list.items", "each2.list"),
        edge("e7", "ask2.text", "each2.result"),
      ],
    });
    // e5 doubles each.list (port_has_many_edges) — filter to expression errors.
    const expr = errorsOf(doc).filter((e) => String(e.code).startsWith("EXPR"));
    expect(expr.map((e) => [e.code, e.nodeId, e.ref])).toEqual([
      ["EXPR_NOT_ANCESTOR", "ask2", "ask.output.text"],
      ["EXPR_NOT_ANCESTOR", "ask3", "each.output.results"],
    ]);
  });

  it("checks workflow outputs: top-level nodes only", () => {
    const doc = foreachDoc();
    const withOutputs = {
      ...doc,
      outputs: [
        { key: "file", type: "file", from: "{{ nodes.save.output.file }}" },
        { key: "inner", type: "text", from: "{{ nodes.ask.output.text }}" },
        { key: "bad", type: "text", from: "{{ nodes. }}" },
      ],
    };
    expect(codes(withOutputs)).toEqual([
      ["EXPR_NOT_ANCESTOR", "inner", ""],
      ["EXPR_SYNTAX", "bad", ""],
    ]);
  });
});

describe("compileWorkflow: collects every error", () => {
  it("returns errors from several steps at once", () => {
    const errs = errorsOf(
      workflow({
        nodes: [
          node("a", "nope.missing@1"),
          node("save", "file.save@1", { x: 1 }),
          node("ask", "ai.prompt@1", { x: 2, config: { prompt: "{{ inputs.gone }}" } }),
        ],
      }),
    );
    expect(errs.map((e) => e.code)).toEqual([
      "NODE_TYPE_MISSING",
      "PORT_REQUIRED",
      "EXPR_UNKNOWN_REF",
    ]);
  });
});

describe("suggestConverter", () => {
  it("knows the catalog pairs only", () => {
    expect(suggestConverter("json", "text")).toBe("data.template@1");
    expect(suggestConverter("text", "video")).toBeUndefined();
  });
});
