import { AgentLoomError, type JsonValue, matchesPortType } from "@agentloom/schema";
import type { CompileOptions } from "./compile-options.js";
import type { JobQueue } from "./job-queue.js";
import type { NodeRegistry } from "./node-registry.js";
import { cappedSteps } from "./run/capped-steps.js";
import { loadPlan } from "./run/load-plan.js";
import type { RunStore } from "./run-store.js";
import type { WorkflowSource } from "./workflow-source.js";

export interface RerunOptions {
  /** Replaces outputs of nodes that do not run again: `{ nodeId: { port: value } }`. */
  overrides?: Record<string, Record<string, JsonValue>>;
  /** Workflow version for the new run; default = the source run's version. */
  version?: number | "latest" | "draft";
  stopAfter?: string;
}

interface RerunDeps {
  registry: NodeRegistry;
  store: RunStore;
  queue: JobQueue;
  workflows: WorkflowSource;
  compile: CompileOptions;
  newId: () => string;
  now: () => number;
  notify(runId: string): void;
}

/**
 * execution-engine §4 `rerunFrom`: a new run that reuses the results of every node not downstream
 * of `nodeId` (as `cached`, or `skipped`), with optional output overrides, then runs the rest.
 */
export async function rerunFrom(
  deps: RerunDeps,
  sourceRunId: string,
  nodeId: string,
  opts: RerunOptions = {},
): Promise<{ runId: string }> {
  const source = await deps.store.getRun(sourceRunId);
  if (!source) {
    throw new AgentLoomError({ code: "NOT_FOUND", message: `Run '${sourceRunId}' not found` });
  }
  const {
    workflow: wf,
    plan,
    version,
  } = await loadPlan(deps, source.workflowId, opts.version ?? source.version);
  if (!plan.steps.some((s) => s.nodeId === nodeId)) {
    throw new AgentLoomError({
      code: "NOT_FOUND",
      message: `Node '${nodeId}' is not a step of this workflow`,
      details: { nodeId },
    });
  }

  const steps = cappedSteps(plan.steps, opts.stopAfter);
  if (!steps.some((step) => step.nodeId === nodeId)) {
    throw new AgentLoomError({
      code: "INPUT_INVALID",
      message: "The last step must be at or after the step being re-run",
      details: { nodeId, stopAfter: opts.stopAfter ?? null },
    });
  }

  const downstream = new Set([nodeId]);
  for (let grew = true; grew; ) {
    grew = false;
    for (const e of wf.edges) {
      if (downstream.has(e.source) && !downstream.has(e.target)) {
        downstream.add(e.target);
        grew = true;
      }
    }
  }

  const nodes = new Map(wf.nodes.map((n) => [n.id, n]));
  const overrides = opts.overrides ?? {};
  const issues: { key: string; message: string }[] = [];
  for (const [id, ports] of Object.entries(overrides)) {
    const node = nodes.get(id);
    if (!node || (opts.stopAfter !== undefined && !steps.some((step) => step.nodeId === id))) {
      issues.push({ key: id, message: "Unknown node" });
      continue;
    }
    if (downstream.has(id)) {
      issues.push({ key: id, message: "This node runs again, so its output cannot be overridden" });
      continue;
    }
    const outputs = deps.registry.get(node.type)?.meta.outputs ?? {};
    for (const [port, value] of Object.entries(ports)) {
      const spec = outputs[port];
      if (!spec) issues.push({ key: `${id}.${port}`, message: "Unknown output" });
      else if (!matchesPortType(value, spec.type)) {
        issues.push({ key: `${id}.${port}`, message: `Expected ${spec.type}` });
      }
    }
  }
  if (issues.length > 0) {
    throw new AgentLoomError({
      code: "INPUT_INVALID",
      message: `Invalid overrides: ${issues.map((i) => `${i.key}: ${i.message}`).join("; ")}`,
      details: { issues },
    });
  }

  const runId = deps.newId();
  await deps.store.createRun({
    id: runId,
    workflowId: source.workflowId,
    version,
    trigger: source.trigger,
    inputs: source.inputs,
    usePins: source.usePins,
    ...(opts.stopAfter !== undefined ? { stopAfter: opts.stopAfter } : {}),
  });
  await deps.store.appendEvent(runId, {
    type: "run.started",
    runId,
    at: new Date(deps.now()).toISOString(),
  });
  const finished = await deps.store.finishedNodes(sourceRunId);
  for (const step of steps) {
    if (downstream.has(step.nodeId)) continue;
    const prev = finished.get(step.nodeId);
    const override = overrides[step.nodeId];
    if (!prev && !override) continue; // never finished: it runs in the new run
    const skipped = prev?.status === "skipped" && !override;
    const id = deps.newId();
    await deps.store.startNodeRun({ id, runId, nodeId: step.nodeId, attempt: 1 });
    await deps.store.finishNodeRun(
      id,
      skipped
        ? { status: "skipped" }
        : { status: "cached", output: { ...(prev?.output ?? {}), ...override } },
      { type: skipped ? "node.skipped" : "node.cached", nodeId: step.nodeId },
    );
  }
  deps.notify(runId);
  await deps.queue.enqueue(runId);
  return { runId };
}
