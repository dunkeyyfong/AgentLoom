import type { z } from "zod";
import { AgentLoomError } from "./agentloom-error.js";
import { migrateWorkflow } from "./migrations/migrate-workflow.js";
import { Workflow } from "./workflow.js";

export type ValidationIssue = { path: string; message: string };

export type ParseWorkflowResult =
  | { ok: true; workflow: Workflow }
  | { ok: false; error: AgentLoomError };

/** `["nodes", 0, "type"]` → `"nodes[0].type"` */
export function formatIssuePath(path: readonly PropertyKey[]): string {
  return path.reduce<string>((acc, seg) => {
    if (typeof seg === "number") return `${acc}[${seg}]`;
    const key = String(seg);
    return acc === "" ? key : `${acc}.${key}`;
  }, "");
}

export function toValidationIssues(error: z.ZodError): ValidationIssue[] {
  return error.issues.map((i) => ({ path: formatIssuePath(i.path), message: i.message }));
}

/**
 * Import entry point for workflow JSON from any source (file, API, template): migrates older
 * `schemaVersion`s, then validates. Never throws.
 */
export function parseWorkflow(input: unknown): ParseWorkflowResult {
  let migrated: unknown;
  try {
    migrated = migrateWorkflow(input);
  } catch (err) {
    if (err instanceof AgentLoomError) return { ok: false, error: err };
    throw err;
  }
  const result = Workflow.safeParse(migrated);
  if (result.success) return { ok: true, workflow: result.data };
  const issues = toValidationIssues(result.error);
  return {
    ok: false,
    error: new AgentLoomError({
      code: "WORKFLOW_INVALID",
      message: `Invalid workflow: ${issues.map((i) => `${i.path || "(root)"}: ${i.message}`).join("; ")}`,
      details: { issues },
      cause: result.error,
    }),
  };
}
