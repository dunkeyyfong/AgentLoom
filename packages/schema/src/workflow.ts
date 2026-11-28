import { z } from "zod";
import { Edge } from "./edge.js";
import { WorkflowId } from "./identifiers.js";
import { JsonValue } from "./json-value.js";
import { ModelRef } from "./model-ref.js";
import { NodeInstance } from "./node-instance.js";
import { RetryPolicy } from "./retry-policy.js";
import { WorkflowInput } from "./workflow-input.js";
import { WorkflowOutput } from "./workflow-output.js";
import { WorkflowUi } from "./workflow-ui.js";

export const CURRENT_SCHEMA_VERSION = "1.0";

/**
 * Workflow document v1.0 (workflow-schema §1). Unknown keys are rejected. Graph semantics (dangling
 * edges, cycles, port types, expressions) are checked by the engine compiler, not here.
 */
export const Workflow = z
  .strictObject({
    schemaVersion: z.literal(CURRENT_SCHEMA_VERSION),
    id: WorkflowId,
    name: z.string().min(1),
    description: z.string().optional(),
    mode: z.enum(["sequential", "parallel"]).default("sequential"),
    /** Parallel mode only; 4 when absent. */
    concurrency: z.number().int().positive().optional(),
    inputs: z.array(WorkflowInput),
    outputs: z.array(WorkflowOutput).optional(),
    vars: z.record(z.string(), JsonValue),
    defaults: z
      .strictObject({
        model: ModelRef.optional(),
        retry: RetryPolicy.optional(),
        timeoutMs: z.number().int().positive().optional(),
      })
      .optional(),
    nodes: z.array(NodeInstance),
    edges: z.array(Edge),
    budget: z.strictObject({ maxCostUsd: z.number().nonnegative().optional() }).optional(),
    publish: z
      .strictObject({ mcp: z.boolean(), api: z.boolean(), slug: WorkflowId.optional() })
      .optional(),
    ui: WorkflowUi.optional(),
    meta: z
      .strictObject({
        createdWith: z.string().optional(),
        template: z.string().optional(),
        tags: z.array(z.string()).optional(),
      })
      .optional(),
  })
  .superRefine((wf, ctx) => {
    const unique = (
      path: "nodes" | "edges" | "inputs" | "outputs",
      ids: string[],
      what: string,
    ) => {
      const seen = new Set<string>();
      ids.forEach((id, i) => {
        if (seen.has(id)) {
          ctx.addIssue({ code: "custom", message: `Duplicate ${what} '${id}'`, path: [path, i] });
        }
        seen.add(id);
      });
    };
    unique(
      "nodes",
      wf.nodes.map((n) => n.id),
      "node id",
    );
    unique(
      "edges",
      wf.edges.map((e) => e.id),
      "edge id",
    );
    unique(
      "inputs",
      wf.inputs.map((x) => x.key),
      "input key",
    );
    unique(
      "outputs",
      (wf.outputs ?? []).map((x) => x.key),
      "output key",
    );
  });
export type Workflow = z.infer<typeof Workflow>;
