import { AgentLoomError, type JsonObject, parseWorkflow, type Workflow } from "@agentloom/schema";
import type { CompileOptions } from "../compile-options.js";
import { compileWorkflow, isCompileErrors } from "../compile-workflow.js";
import type { ExecutionPlan } from "../execution-plan.js";
import type { NodeRegistry } from "../node-registry.js";
import type { WorkflowSource } from "../workflow-source.js";

/**
 * Loads and compiles a workflow for `start` / `rerunFrom`: `NOT_FOUND` when unknown,
 * `WORKFLOW_INVALID` with every compile error in `details.errors`.
 */
export async function loadPlan(
  deps: { workflows: WorkflowSource; registry: NodeRegistry; compile: CompileOptions },
  workflowId: string,
  version: number | "latest" | "draft",
): Promise<{ workflow: Workflow; plan: ExecutionPlan; version: number }> {
  const loaded = await deps.workflows.load(workflowId, version);
  if (!loaded) {
    throw new AgentLoomError({
      code: "NOT_FOUND",
      message: `Workflow '${workflowId}' (${version}) not found`,
      details: { workflowId },
    });
  }
  const plan = compileWorkflow(loaded.doc, deps.registry, {
    ...deps.compile,
    version: loaded.version,
  });
  if (isCompileErrors(plan)) {
    throw new AgentLoomError({
      code: "WORKFLOW_INVALID",
      message: `The workflow has ${plan.length} problem(s): ${plan.map((e) => e.code).join(", ")}`,
      details: { errors: plan.map((e) => e.toJSON() as unknown as JsonObject) },
    });
  }
  const parsed = parseWorkflow(loaded.doc);
  if (!parsed.ok) throw parsed.error; // compiled, so it parses
  return { workflow: parsed.workflow, plan, version: loaded.version };
}
