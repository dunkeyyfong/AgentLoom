import { parseWorkflow } from "@agentloom/schema";
import { checkConfig } from "./compile/check-config.js";
import { checkEdges, checkRequiredInputs } from "./compile/check-edges.js";
import { checkExpressions } from "./compile/check-expressions.js";
import { checkNodeTypes } from "./compile/check-node-types.js";
import { CompileState } from "./compile/compile-state.js";
import { buildGraphIndex } from "./compile/graph-index.js";
import { planScopes } from "./compile/plan-scopes.js";
import type { CompileError } from "./compile-error.js";
import type { CompileOptions } from "./compile-options.js";
import type { ExecutionPlan } from "./execution-plan.js";
import type { NodeRegistry } from "./node-registry.js";

/**
 * Compiles a workflow document (execution-engine §1): schema, node types, configs, graph and
 * container bodies (ADR-0010), port types (ADR-0009), required inputs, expressions, then the
 * plan. Collects every error and never throws. A document that fails the schema stops at step 1.
 */
export function compileWorkflow(
  doc: unknown,
  registry: NodeRegistry,
  opts: CompileOptions = {},
): ExecutionPlan | CompileError[] {
  const parsed = parseWorkflow(doc);
  if (!parsed.ok) return [parsed.error];

  const state = new CompileState();
  const index = buildGraphIndex(parsed.workflow, registry, state);
  checkNodeTypes(index, registry, state);
  checkConfig(index, state);
  const edges = checkEdges(index, state);
  checkRequiredInputs(index, edges, state);
  checkExpressions(index, edges, opts.exposedEnv ?? [], state);
  const plan = planScopes(index, edges, opts, state);
  return state.errors.length > 0 ? state.errors : plan;
}

/** Narrows the result of `compileWorkflow`. */
export function isCompileErrors(result: ExecutionPlan | CompileError[]): result is CompileError[] {
  return Array.isArray(result);
}
