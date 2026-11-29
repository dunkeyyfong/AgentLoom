import { type ExprScope, renderJson, renderTemplate } from "@agentloom/expr";
import {
  AgentLoomError,
  formatIssuePath,
  type JsonObject,
  JsonValue,
  type NodeInstance,
  parseWorkflow,
  type RunEventBody,
  serializeError,
  type Workflow,
} from "@agentloom/schema";
import type { CacheStore } from "../cache-store.js";
import type { Clock } from "../clock.js";
import type { CompileOptions } from "../compile-options.js";
import { compileWorkflow, isCompileErrors } from "../compile-workflow.js";
import type { EngineLogger } from "../engine-logger.js";
import type { NodeRegistry } from "../node-registry.js";
import type { RunRecord, RunStore } from "../run-store.js";
import type { WorkflowSource } from "../workflow-source.js";
import { cacheKey, inputHash } from "./cache-key.js";
import { gatherInputs, isLive, type RunState } from "./gather-inputs.js";
import { DEFAULT_NODE_TIMEOUT_MS, runNode } from "./run-node.js";

export interface ExecuteDeps {
  registry: NodeRegistry;
  store: RunStore;
  /** Node output cache; absent = nothing is cached. */
  cache?: CacheStore | undefined;
  workflows: WorkflowSource;
  clock: Clock;
  newId: () => string;
  log: EngineLogger;
  compile: CompileOptions;
  /** Values for `{{ env.NAME }}`, already limited to `exposedEnv`. */
  env: Record<string, string>;
  notify(runId: string): void;
}

const TERMINAL = new Set(["succeeded", "failed", "cancelled"]);

/** JSON-safe copy of a node result: `undefined` ports become `null` (a present port stays active). */
function normalizeOutputs(nodeId: string, result: unknown): Record<string, JsonValue> {
  if (result === null || typeof result !== "object" || Array.isArray(result)) {
    throw new AgentLoomError({
      code: "INTERNAL_ERROR",
      message: `Node '${nodeId}' must return an object of outputs by port`,
    });
  }
  const out: Record<string, JsonValue> = {};
  for (const [port, value] of Object.entries(result)) {
    const v = value === undefined ? null : value;
    if (!JsonValue.safeParse(v).success) {
      throw new AgentLoomError({
        code: "INTERNAL_ERROR",
        message: `Node '${nodeId}' returned a value on '${port}' that is not JSON`,
      });
    }
    out[port] = v as JsonValue;
  }
  return out;
}

/**
 * Executes one run in sequential mode (execution-engine §2). Nodes that already finished (a
 * re-leased run after a crash) are reused, not run again. Returns when the run is terminal.
 */
export async function executeRun(
  deps: ExecuteDeps,
  runId: string,
  signal: AbortSignal,
): Promise<void> {
  const { store, clock } = deps;
  const emit = async (body: RunEventBody) => {
    await store.appendEvent(runId, body);
    deps.notify(runId);
  };
  const iso = () => new Date(clock.now()).toISOString();

  const run = await store.getRun(runId);
  if (!run || TERMINAL.has(run.status)) return;

  const finish = async (
    status: "succeeded" | "failed" | "cancelled",
    patch: { outputs?: JsonValue; errorCode?: string } = {},
  ) => {
    const now = await store.getRun(runId);
    if (now?.status === "cancelled") return; // cancelled from elsewhere: already finished
    await store.finishRun(runId, status, patch);
    deps.notify(runId);
  };

  if (run.status === "queued") {
    await store.setRunStatus(runId, "running");
    // `rerunFrom` writes run.started itself, before the outputs it copies.
    const [first] = await store.listEvents(runId);
    if (first?.type !== "run.started") await emit({ type: "run.started", runId, at: iso() });
  }

  const loaded = await deps.workflows.load(run.workflowId, run.version);
  const parsed = loaded ? parseWorkflow(loaded.doc) : undefined;
  const plan =
    loaded && compileWorkflow(loaded.doc, deps.registry, { ...deps.compile, version: run.version });
  if (!parsed?.ok || !plan || isCompileErrors(plan)) {
    return finish("failed", { errorCode: "WORKFLOW_INVALID" });
  }
  if (Object.keys(plan.subgraphs).length > 0) {
    deps.log.error("containers are not supported yet", { runId });
    return finish("failed", { errorCode: "INTERNAL_ERROR" });
  }

  const wf = parsed.workflow;
  const nodes = new Map(wf.nodes.map((n) => [n.id, n]));
  const state: RunState = { outputs: new Map(), skipped: new Set() };
  for (const [nodeId, done] of await store.finishedNodes(runId)) {
    if (done.status === "skipped" && !nodes.get(nodeId)?.disabled) state.skipped.add(nodeId);
    else state.outputs.set(nodeId, done.output);
  }

  for (const step of plan.steps) {
    if (state.outputs.has(step.nodeId) || state.skipped.has(step.nodeId)) continue;
    if (signal.aborted || (await store.getRun(runId))?.status === "cancelled") {
      return finish("cancelled");
    }
    const node = nodes.get(step.nodeId);
    if (!node) continue;

    const incoming = wf.edges.filter((e) => e.target === node.id);
    const deadBranch = incoming.length > 0 && incoming.every((e) => !isLive(e, state, nodes));
    if (node.disabled || deadBranch) {
      await skipNode(deps, runId, node);
      if (node.disabled) state.outputs.set(node.id, undefined);
      else state.skipped.add(node.id);
      continue;
    }

    const failed = await runStep(deps, run, wf, node, state, nodes, signal);
    if (failed) {
      return failed === "RUN_CANCELLED"
        ? finish("cancelled")
        : finish("failed", { errorCode: failed });
    }
  }

  const scope = scopeOf(deps, run, wf, state);
  const outputs: Record<string, JsonValue> = {};
  for (const out of wf.outputs ?? []) {
    const v = renderTemplate(out.from, scope);
    outputs[out.key] = JsonValue.safeParse(v).success ? (v as JsonValue) : null;
  }
  return finish("succeeded", { outputs });
}

function scopeOf(deps: ExecuteDeps, run: RunRecord, wf: Workflow, state: RunState): ExprScope {
  const nodes: Record<string, { output: Record<string, unknown> }> = {};
  for (const [id, output] of state.outputs) nodes[id] = { output: output ?? {} };
  return {
    inputs: run.inputs,
    vars: wf.vars,
    nodes,
    run: { id: run.id, startedAt: new Date(run.startedAt).toISOString() },
    env: deps.env,
  };
}

async function skipNode(deps: ExecuteDeps, runId: string, node: NodeInstance): Promise<void> {
  const id = deps.newId();
  await deps.store.startNodeRun({ id, runId, nodeId: node.id, attempt: 1 });
  await deps.store.finishNodeRun(
    id,
    { status: "skipped" },
    { type: "node.skipped", nodeId: node.id },
  );
  deps.notify(runId);
}

/** Model ref used in the cache key: the node's provider, `"default"` resolved, else empty. */
function modelRefOf(deps: ExecuteDeps, wf: Workflow, node: NodeInstance): string {
  const ref = node.provider?.ref;
  if (ref === "default") return wf.defaults?.model ?? deps.compile.defaultModel ?? "";
  return ref ?? "";
}

/**
 * Runs one node; returns the error code when it failed, undefined when it succeeded. Order:
 * pinned output (when the run uses pins) → prepare inputs and config → cache → `run()`.
 */
async function runStep(
  deps: ExecuteDeps,
  run: RunRecord,
  wf: Workflow,
  node: NodeInstance,
  state: RunState,
  nodes: Map<string, NodeInstance>,
  signal: AbortSignal,
): Promise<string | undefined> {
  const { store, clock } = deps;
  const runId = run.id;
  const attempt = 1; // retries: M1-04
  const nodeRunId = deps.newId();
  // Events pushed by the node are written in order, before its final event.
  let pending = Promise.resolve();
  const push = (body: RunEventBody) => {
    pending = pending.then(async () => {
      await store.appendEvent(runId, body);
      deps.notify(runId);
    });
  };
  let started = false;
  const markStarted = async () => {
    if (started) return;
    started = true;
    await store.appendEvent(runId, {
      type: "node.started",
      nodeId: node.id,
      attempt,
      at: new Date(clock.now()).toISOString(),
    });
    deps.notify(runId);
  };
  const succeed = async (
    status: "succeeded" | "cached",
    output: Record<string, JsonValue>,
    hash?: string,
  ) => {
    await pending;
    // Checkpoint and event in one transaction: the output is stored before the event shows.
    await store.finishNodeRun(
      nodeRunId,
      { status, output, ...(hash ? { inputHash: hash } : {}) },
      { type: status === "cached" ? "node.cached" : "node.succeeded", nodeId: node.id },
    );
    deps.notify(runId);
    state.outputs.set(node.id, output);
  };

  await store.startNodeRun({ id: nodeRunId, runId, nodeId: node.id, attempt });
  let hash: string | undefined;
  try {
    if (run.usePins && node.pinnedOutput !== undefined) {
      const pin = node.pinnedOutput;
      if (pin === null || typeof pin !== "object" || Array.isArray(pin)) {
        throw new AgentLoomError({
          code: "NODE_CONFIG_INVALID",
          message: `Node '${node.id}': pinned output must be an object of outputs by port`,
          details: { nodeId: node.id, field: "pinnedOutput" },
        });
      }
      await succeed("succeeded", pin);
      return undefined;
    }

    const type = deps.registry.get(node.type);
    if (!type)
      throw new AgentLoomError({
        code: "NODE_TYPE_MISSING",
        message: `${node.type} is not installed`,
      });
    const inputs = gatherInputs(wf, node, deps.registry, state, nodes);
    const rendered = renderJson(node.config, scopeOf(deps, run, wf, state)) as JsonObject;
    const parsed = type.parseConfig(rendered);
    if (!parsed.ok) {
      const issues = parsed.issues.map((i) => ({
        field: formatIssuePath(i.path),
        message: i.message,
      }));
      throw new AgentLoomError({
        code: "NODE_CONFIG_INVALID",
        message: `Node '${node.id}': ${issues.map((i) => `${i.field || "(config)"}: ${i.message}`).join("; ")}`,
        details: { nodeId: node.id, field: issues[0]?.field ?? "", issues },
      });
    }
    // An unconnected input may be set in the config under the port name (compile rule 6). It is
    // read from the rendered config: the type's config schema does not know port names.
    for (const port of Object.keys(type.meta.inputs)) {
      if (!(port in inputs) && rendered[port] !== undefined) inputs[port] = rendered[port];
    }
    hash = inputHash(inputs);

    const cacheable =
      deps.cache !== undefined &&
      type.meta.cacheable &&
      !type.meta.sideEffects &&
      node.cache !== false;
    const key = cacheable
      ? cacheKey(node.type, parsed.config, hash, modelRefOf(deps, wf, node))
      : undefined;
    const hit = key ? await deps.cache?.get(key) : undefined;
    if (hit) {
      await succeed("cached", hit.output, hash);
      return undefined;
    }

    await markStarted();
    const result = await runNode(
      type,
      { inputs, config: parsed.config },
      {
        runId,
        nodeId: node.id,
        attempt,
        log: deps.log.child({ runId, nodeId: node.id }),
        progress: (fraction, message) =>
          push({
            type: "node.progress",
            nodeId: node.id,
            fraction: Math.min(1, Math.max(0, fraction)),
            ...(message === undefined ? {} : { message }),
          }),
        emit: (e) =>
          push(
            e.type === "text_delta"
              ? { type: "node.text_delta", nodeId: node.id, text: e.text }
              : { type: "node.log", nodeId: node.id, level: e.level, message: e.message },
          ),
      },
      {
        timeoutMs: node.timeoutMs ?? wf.defaults?.timeoutMs ?? DEFAULT_NODE_TIMEOUT_MS,
        runSignal: signal,
        clock,
      },
    );
    const output = normalizeOutputs(node.id, result);
    await succeed("succeeded", output, hash);
    if (key) {
      await deps.cache?.put(key, node.type, output).catch((err: unknown) => {
        deps.log.warn("cache write failed", { runId, nodeId: node.id, err: String(err) });
      });
    }
    return undefined;
  } catch (err) {
    await pending.catch(() => {});
    await markStarted();
    const error = serializeError(err);
    await store.finishNodeRun(
      nodeRunId,
      { status: "failed", error, ...(hash ? { inputHash: hash } : {}) },
      { type: "node.failed", nodeId: node.id, error, willRetry: false },
    );
    deps.notify(runId);
    deps.log.warn("node failed", { runId, nodeId: node.id, code: error.code });
    return error.code;
  }
}
