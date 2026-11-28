import { readdirSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { formatIssuePath } from "../src/parse-workflow.js";
import { Workflow } from "../src/workflow.js";

const fixtures = new URL("./fixtures/workflows/", import.meta.url);
const load = (rel: string): unknown => JSON.parse(readFileSync(new URL(rel, fixtures), "utf8"));
const list = (dir: string) =>
  readdirSync(new URL(`${dir}/`, fixtures)).filter((f) => f.endsWith(".json"));

/** Invalid fixture → the issue path the error must point at. */
const EXPECTED_INVALID_PATH: Record<string, string> = {
  "unknown-root-key.json": "",
  "bad-workflow-id.json": "id",
  "missing-nodes.json": "nodes",
  "bad-node-type.json": "nodes[0].type",
  "node-type-version-zero.json": "nodes[0].type",
  "bad-node-id.json": "nodes[0].id",
  "duplicate-node-id.json": "nodes[1]",
  "bad-model-ref.json": "nodes[0].provider.ref",
  "bad-port-type.json": "inputs[0].type",
  "retry-max-too-high.json": "defaults.retry.max",
  "wrong-schema-version.json": "schemaVersion",
  "empty-i18n-label.json": "inputs[0].label",
  "bad-parent-id.json": "nodes[0].parentId",
};

describe("Workflow schema v1.0", () => {
  it.each(list("valid"))("accepts valid fixture %s", (file) => {
    const result = Workflow.safeParse(load(`valid/${file}`));
    expect(result.error?.issues ?? []).toEqual([]);
  });

  it("has an expectation for every invalid fixture", () => {
    expect(list("invalid").sort()).toEqual(Object.keys(EXPECTED_INVALID_PATH).sort());
  });

  it.each(list("invalid"))("rejects invalid fixture %s at the expected path", (file) => {
    const result = Workflow.safeParse(load(`invalid/${file}`));
    expect(result.success).toBe(false);
    const paths = result.error?.issues.map((i) => formatIssuePath(i.path)) ?? [];
    expect(paths).toContain(EXPECTED_INVALID_PATH[file]);
  });

  it.each(list("valid"))("round-trips %s: parse → JSON → parse is stable", (file) => {
    const once = Workflow.parse(load(`valid/${file}`));
    const twice = Workflow.parse(JSON.parse(JSON.stringify(once)));
    expect(twice).toEqual(once);
  });

  it("preserves a fully specified document exactly", () => {
    const raw = load("valid/full.json");
    expect(Workflow.parse(raw)).toEqual(raw);
  });

  it("applies documented defaults: mode, retry max/backoff/on", () => {
    const wf = Workflow.parse({
      ...(load("valid/minimal.json") as object),
      defaults: { retry: {} },
    });
    expect(wf.mode).toBe("sequential");
    expect(wf.defaults?.retry).toEqual({
      max: 2,
      backoff: "exponential",
      on: ["rate_limit", "timeout", "5xx", "network"],
    });
    expect(wf.defaults?.retry?.baseMs).toBeUndefined();
  });

  it("does not inject defaults for optional fields", () => {
    const wf = Workflow.parse(load("valid/minimal.json"));
    expect(Object.keys(wf).sort()).toEqual(
      ["schemaVersion", "id", "name", "mode", "inputs", "vars", "nodes", "edges"].sort(),
    );
  });

  it.each([
    ["edges", { id: "e", source: "a", sourcePort: "o", target: "b", targetPort: "i" }, "edges[1]"],
    ["inputs", { key: "k", type: "text" }, "inputs[1]"],
    ["outputs", { key: "k", type: "text", from: "{{ inputs.k }}" }, "outputs[1]"],
  ] as const)("rejects duplicate %s", (field, item, path) => {
    const wf = { ...(load("valid/minimal.json") as object), [field]: [item, item] };
    const result = Workflow.safeParse(wf);
    expect(result.error?.issues.map((i) => formatIssuePath(i.path))).toEqual([path]);
  });

  it("leaves graph semantics to the compiler (dangling edge parses)", () => {
    const wf = {
      ...(load("valid/minimal.json") as object),
      edges: [{ id: "e", source: "ghost", sourcePort: "o", target: "nobody", targetPort: "i" }],
    };
    expect(Workflow.safeParse(wf).success).toBe(true);
  });
});
