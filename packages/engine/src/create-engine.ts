import {
  AgentLoomError,
  type JsonObject,
  type JsonValue,
  matchesPortType,
  parseWorkflow,
  type RunEvent,
  type Workflow,
} from "@agentloom/schema";
import { type Clock, sleep, systemClock } from "./clock.js";
import type { CompileOptions } from "./compile-options.js";
import { compileWorkflow, isCompileErrors } from "./compile-workflow.js";
import type { EngineLogger } from "./engine-logger.js";
import { noopLogger } from "./engine-logger.js";
import type { JobQueue, LeasedJob } from "./job-queue.js";
import type { NodeRegistry } from "./node-registry.js";
import { executeRun } from "./run/execute-run.js";
import { RunNotifier } from "./run/run-notifier.js";
import type { RunStore } from "./run-store.js";
import type { StartRunRequest } from "./start-run-request.js";
import type { WorkflowSource } from "./workflow-source.js";

/** execution-engine §11: 60 s lease, renewed every 20 s. */
export const LEASE_MS = 60_000;
export const LEASE_RENEW_MS = 20_000;

export interface EngineOptions {
  registry: NodeRegistry;
  store: RunStore;
  queue: JobQueue;
  workflows: WorkflowSource;
  clock?: Clock;
  newId?: () => string;
  log?: EngineLogger;
  compile?: CompileOptions;
  /** Values for `{{ env.NAME }}`; only names in `compile.exposedEnv` are passed on. */
  env?: Record<string, string>;
  workerId?: string;
  /** How often idle workers and event readers look for work from other processes. */
  pollMs?: number;
}

/**
 * The engine API (execution-engine §2). `resume` (human review) and `rerunFrom` arrive with
 * their milestones (M3, M1-03).
 */
export interface Engine {
  start(req: StartRunRequest): Promise<{ runId: string }>;
  events(
    runId: string,
    opts?: { sinceSeq?: number; signal?: AbortSignal },
  ): AsyncIterable<RunEvent>;
  cancel(runId: string): Promise<void>;
  /** Leases and runs jobs until `signal` aborts. */
  runWorker(opts: { signal: AbortSignal }): Promise<void>;
  /** Runs every due job, then returns (tests, `agentloom run`). */
  drain(): Promise<void>;
}

const TERMINAL = new Set(["succeeded", "failed", "cancelled"]);

/** Applies defaults and checks `start` inputs against the workflow inputs (`INPUT_INVALID`). */
function resolveInputs(wf: Workflow, given: Record<string, JsonValue>): Record<string, JsonValue> {
  const issues: { key: string; message: string }[] = [];
  const resolved: Record<string, JsonValue> = {};
  const known = new Set(wf.inputs.map((i) => i.key));
  for (const key of Object.keys(given)) {
    if (!known.has(key)) issues.push({ key, message: "Unknown input" });
  }
  for (const input of wf.inputs) {
    const value = Object.hasOwn(given, input.key) ? given[input.key] : input.default;
    if (value === undefined) {
      if (input.required !== false) issues.push({ key: input.key, message: "Required" });
      continue;
    }
    if (!matchesPortType(value, input.type)) {
      issues.push({ key: input.key, message: `Expected ${input.type}` });
    } else if (input.enum && !input.enum.some((e) => JSON.stringify(e) === JSON.stringify(value))) {
      issues.push({ key: input.key, message: "Not one of the allowed values" });
    }
    resolved[input.key] = value;
  }
  if (issues.length > 0) {
    throw new AgentLoomError({
      code: "INPUT_INVALID",
      message: `Invalid inputs: ${issues.map((i) => `${i.key}: ${i.message}`).join("; ")}`,
      details: { issues },
    });
  }
  return resolved;
}

export function createEngine(opts: EngineOptions): Engine {
  const clock = opts.clock ?? systemClock;
  const newId = opts.newId ?? (() => crypto.randomUUID());
  const log = opts.log ?? noopLogger;
  const workerId = opts.workerId ?? `worker-${newId()}`;
  const pollMs = opts.pollMs ?? 1000;
  const exposed = new Set(opts.compile?.exposedEnv ?? []);
  const env = Object.fromEntries(Object.entries(opts.env ?? {}).filter(([k]) => exposed.has(k)));
  const notifier = new RunNotifier(clock);
  const active = new Map<string, { controller: AbortController; done: Promise<void> }>();
  const { store, queue } = opts;

  const deps = {
    registry: opts.registry,
    store,
    workflows: opts.workflows,
    clock,
    newId,
    log,
    compile: opts.compile ?? {},
    env,
    notify: (runId: string) => notifier.notify(runId),
  };

  async function process(job: LeasedJob): Promise<void> {
    const controller = new AbortController();
    let renew: unknown;
    const keepLease = () => {
      renew = clock.setTimeout(() => {
        void queue.extend(job.id, workerId, LEASE_MS).then((held) => {
          if (held) keepLease();
        });
      }, LEASE_RENEW_MS);
    };
    keepLease();
    const done = executeRun(deps, job.runId, controller.signal).catch(async (err: unknown) => {
      log.error("run crashed", { runId: job.runId, err: String(err) });
      await store.setRunStatus(job.runId, "failed", {
        errorCode: "INTERNAL_ERROR",
        finished: true,
      });
      await store.appendEvent(job.runId, { type: "run.finished", status: "failed" });
      notifier.notify(job.runId);
    });
    active.set(job.runId, { controller, done });
    try {
      await done;
      await queue.complete(job.id);
    } finally {
      clock.clearTimeout(renew);
      active.delete(job.runId);
    }
  }

  return {
    async start(req) {
      const loaded = await opts.workflows.load(req.workflowId, req.version ?? "latest");
      if (!loaded) {
        throw new AgentLoomError({
          code: "NOT_FOUND",
          message: `Workflow '${req.workflowId}' (${req.version ?? "latest"}) not found`,
          details: { workflowId: req.workflowId },
        });
      }
      const plan = compileWorkflow(loaded.doc, opts.registry, {
        ...opts.compile,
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
      if (!parsed.ok) throw parsed.error; // compile succeeded, so this cannot happen
      const inputs = resolveInputs(parsed.workflow, req.inputs);
      const runId = newId();
      await store.createRun({
        id: runId,
        workflowId: req.workflowId,
        version: loaded.version,
        trigger: req.trigger,
        inputs,
        ...(req.apiKeyId ? { apiKeyId: req.apiKeyId } : {}),
      });
      await queue.enqueue(runId);
      return { runId };
    },

    async *events(runId, o = {}) {
      let last = o.sinceSeq ?? 0;
      for (;;) {
        const seen = notifier.version(runId);
        const batch = await store.listEvents(runId, last);
        for (const event of batch) {
          yield event;
          last = event.seq;
          if (event.type === "run.finished") return;
        }
        if (batch.length === 0) {
          const run = await store.getRun(runId);
          if (!run)
            throw new AgentLoomError({ code: "NOT_FOUND", message: `Run '${runId}' not found` });
          if (TERMINAL.has(run.status)) return;
        }
        if (o.signal?.aborted) return;
        await notifier.wait(runId, seen, pollMs, o.signal);
      }
    },

    async cancel(runId) {
      const mine = active.get(runId);
      if (mine) {
        mine.controller.abort();
        await mine.done;
        return;
      }
      const run = await store.getRun(runId);
      if (!run)
        throw new AgentLoomError({ code: "NOT_FOUND", message: `Run '${runId}' not found` });
      if (TERMINAL.has(run.status)) return;
      await queue.cancelRun(runId);
      await store.setRunStatus(runId, "cancelled", { finished: true });
      await store.appendEvent(runId, { type: "run.finished", status: "cancelled" });
      notifier.notify(runId);
    },

    async runWorker({ signal }) {
      while (!signal.aborted) {
        const job = await queue.lease(workerId, LEASE_MS);
        if (job) await process(job);
        else await sleep(clock, pollMs, signal).catch(() => {});
      }
    },

    async drain() {
      for (
        let job = await queue.lease(workerId, LEASE_MS);
        job;
        job = await queue.lease(workerId, LEASE_MS)
      ) {
        await process(job);
      }
    },
  };
}
