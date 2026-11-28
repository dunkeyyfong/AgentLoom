import { describe, expect, it } from "vitest";
import { AgentLoomError } from "../src/agentloom-error.js";
import { migrateWorkflow } from "../src/migrations/migrate-workflow.js";
import { formatIssuePath, parseWorkflow } from "../src/parse-workflow.js";

const minimal = {
  schemaVersion: "1.0",
  id: "minimal",
  name: "Minimal",
  inputs: [],
  vars: {},
  nodes: [],
  edges: [],
};

describe("parseWorkflow", () => {
  it("returns the workflow when valid", () => {
    const r = parseWorkflow(minimal);
    expect(r.ok && r.workflow.id).toBe("minimal");
  });

  it("returns WORKFLOW_INVALID with issue paths, never throws", () => {
    const r = parseWorkflow({ ...minimal, id: "X", nodes: [{ id: "a" }] });
    expect(r.ok).toBe(false);
    if (r.ok) return;
    expect(r.error.code).toBe("WORKFLOW_INVALID");
    expect(r.error.retryable).toBe(false);
    const issues = r.error.details?.issues;
    expect(Array.isArray(issues) && issues.map((i) => (i as { path: string }).path)).toEqual(
      expect.arrayContaining(["id", "nodes[0].type", "nodes[0].position", "nodes[0].config"]),
    );
    expect(r.error.message).toContain("nodes[0].type");
  });

  it("reports a root-level problem as (root)", () => {
    const r = parseWorkflow("not a workflow");
    expect(!r.ok && r.error.message).toContain("(root)");
  });

  it("returns WORKFLOW_SCHEMA_UNSUPPORTED for unknown versions", () => {
    for (const v of ["9.0", 1]) {
      const r = parseWorkflow({ ...minimal, schemaVersion: v });
      expect(!r.ok && r.error.code).toBe("WORKFLOW_SCHEMA_UNSUPPORTED");
    }
  });

  it("rethrows non-AgentLoom errors from migrations", () => {
    expect(() =>
      migrateWorkflow(
        { ...minimal, schemaVersion: "0.9" },
        {
          "0.9": {
            to: "1.0",
            up() {
              throw new TypeError("boom");
            },
          },
        },
      ),
    ).toThrow(TypeError);
  });
});

describe("migrateWorkflow", () => {
  it("passes through current-version and non-object input", () => {
    expect(migrateWorkflow(minimal)).toEqual(minimal);
    expect(migrateWorkflow(null)).toBeNull();
    expect(migrateWorkflow([1])).toEqual([1]);
    expect(migrateWorkflow({ id: "x" })).toEqual({ id: "x" });
  });

  it("chains migrations up to the current version without mutating input", () => {
    const old = { schemaVersion: "0.8", id: "minimal", title: "Minimal" };
    const out = migrateWorkflow(old, {
      "0.8": { to: "0.9", up: ({ title, ...rest }) => ({ ...rest, name: title }) },
      "0.9": { to: "1.0", up: (d) => ({ ...d, inputs: [], vars: {}, nodes: [], edges: [] }) },
    });
    expect(out).toEqual(minimal);
    expect(old.schemaVersion).toBe("0.8");
  });

  it("stops a migration loop", () => {
    const loop = { "0.1": { to: "0.1", up: (d: Record<string, unknown>) => d } };
    expect(() => migrateWorkflow({ schemaVersion: "0.1" }, loop)).toThrow(AgentLoomError);
  });
});

describe("formatIssuePath", () => {
  it("formats nested paths", () => {
    expect(formatIssuePath([])).toBe("");
    expect(formatIssuePath(["nodes", 0, "provider", "fallback", 1])).toBe(
      "nodes[0].provider.fallback[1]",
    );
    expect(formatIssuePath([0, "a"])).toBe("[0].a");
  });
});
