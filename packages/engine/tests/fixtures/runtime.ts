import { openSqlite, type SqliteDatabase, sqliteSchema } from "@agentloom/db";
import {
  AgentLoomError,
  type ContainerBody,
  type JsonObject,
  NodeDefinitionMeta,
  type NodeTypeName,
  type NodeTypeRef,
  nodeTypeRefOf,
  type PortSpec,
} from "@agentloom/schema";
import { z } from "zod";
import type { CacheStore } from "../../src/cache-store.js";
import type { Clock } from "../../src/clock.js";
import { createEngine, type Engine, type EngineOptions } from "../../src/create-engine.js";
import type { JobQueue } from "../../src/job-queue.js";
import type { NodeRegistry, NodeRunArgs, RegisteredNodeType } from "../../src/node-registry.js";
import type { RunStore } from "../../src/run-store.js";
import { createSqliteCacheStore } from "../../src/sqlite-cache-store.js";
import { createSqliteJobQueue } from "../../src/sqlite-job-queue.js";
import { createSqliteRunStore } from "../../src/sqlite-run-store.js";
import type { WorkflowSource } from "../../src/workflow-source.js";

/** Manual clock: timers fire only on `advance` (packages/engine/AGENTS.md: deterministic time). */
export class FakeClock implements Clock {
  private t = Date.parse("2026-11-29T08:00:00.000Z");
  private seq = 0;
  private readonly timers = new Map<number, { at: number; fn: () => void }>();

  now(): number {
    return this.t;
  }
  setTimeout(fn: () => void, ms: number): unknown {
    const id = ++this.seq;
    this.timers.set(id, { at: this.t + ms, fn });
    return id;
  }
  clearTimeout(handle: unknown): void {
    this.timers.delete(handle as number);
  }
  /** Moves time forward, firing due timers in time order. */
  advance(ms: number): void {
    const end = this.t + ms;
    for (;;) {
      const next = [...this.timers.entries()]
        .filter(([, x]) => x.at <= end)
        .sort((a, b) => a[1].at - b[1].at || a[0] - b[0])[0];
      if (!next) break;
      this.timers.delete(next[0]);
      this.t = next[1].at;
      next[1].fn();
    }
    this.t = end;
  }
  pending(): number {
    return this.timers.size;
  }
  /** Due times of the pending timers, soonest first. */
  dueTimes(): number[] {
    return [...this.timers.values()].map((t) => t.at).sort((a, b) => a - b);
  }
}

/** Lets pending promises and SQLite calls settle (real event loop). */
export async function until(cond: () => boolean | Promise<boolean>, tries = 500): Promise<void> {
  for (let i = 0; i < tries; i++) {
    if (await cond()) return;
    await new Promise((r) => setImmediate(r));
  }
  throw new Error("condition not reached");
}

interface RuntimeType {
  type: string;
  version?: number;
  inputs?: Record<string, PortSpec>;
  outputs?: Record<string, PortSpec>;
  body?: ContainerBody;
  config?: z.ZodObject;
  sideEffects?: boolean;
  cacheable?: boolean;
  permissions?: { secrets?: string[] };
  run?: (args: NodeRunArgs) => Promise<Record<string, unknown>>;
}

function registered(t: RuntimeType): RegisteredNodeType {
  const config = t.config ?? z.object({});
  const meta = NodeDefinitionMeta.parse({
    type: t.type,
    version: t.version ?? 1,
    title: { en: t.type },
    description: { en: `Test node ${t.type}` },
    category: t.type.split(".")[0] === "test" ? "code" : t.type.split(".")[0],
    level: "simple",
    inputs: t.inputs ?? {},
    outputs: t.outputs ?? {},
    ...(t.body ? { body: t.body } : {}),
    configSchema: z.toJSONSchema(config) as unknown as JsonObject,
    resources: [],
    sideEffects: t.sideEffects ?? false,
    cacheable: t.cacheable ?? true,
    ...(t.permissions ? { permissions: t.permissions } : {}),
    localOnly: false,
    suggestNext: [],
    examples: [{ title: "default", config: {} }],
  });
  return {
    meta,
    parseConfig(value) {
      const r = config.safeParse(value);
      if (r.success) return { ok: true, config: r.data as JsonObject };
      return {
        ok: false,
        issues: r.error.issues.map((i) => ({
          path: i.path.filter((p): p is string | number => typeof p !== "symbol"),
          message: i.message,
        })),
      };
    },
    run: t.run ?? (async () => ({})),
  };
}

const waitForAbort = (signal: AbortSignal) =>
  new Promise<never>((_, reject) => {
    if (signal.aborted) reject(signal.reason);
    signal.addEventListener("abort", () => reject(signal.reason), { once: true });
  });

/** Node types with behaviour; `calls` records `nodeId` for every `run` in order. */
export function runtimeTypes(calls: string[]): RuntimeType[] {
  const track = (args: NodeRunArgs) => calls.push(args.ctx.nodeId);
  const tracked =
    (fn: (a: NodeRunArgs) => Promise<Record<string, unknown>>) =>
    (a: NodeRunArgs): Promise<Record<string, unknown>> => {
      track(a);
      return fn(a);
    };
  const tries = new Map<string, number>();
  const failure = (
    code: string,
    retryable: boolean | undefined,
    errorClass: string | undefined,
    retryAfterMs: number | undefined,
  ) =>
    new AgentLoomError({
      code: code as never,
      message: `fake ${code}`,
      ...(retryable === undefined ? {} : { retryable }),
      ...(errorClass === undefined ? {} : { errorClass: errorClass as never }),
      ...(retryAfterMs === undefined ? {} : { details: { retryAfterMs } }),
    });
  const errorConfig = {
    code: z.string().default("PROVIDER_UNAVAILABLE"),
    retryable: z.boolean().optional(),
    errorClass: z.string().optional(),
    retryAfterMs: z.number().optional(),
  };
  return [
    {
      // Fails its first `fails` calls (per node), then succeeds; logs `node@attempt`.
      type: "test.flaky",
      outputs: { text: { type: "text" } },
      config: z.object({ fails: z.number().int().default(0), ...errorConfig }),
      run: async (a) => {
        const n = (tries.get(a.ctx.nodeId) ?? 0) + 1;
        tries.set(a.ctx.nodeId, n);
        calls.push(`${a.ctx.nodeId}@${a.ctx.attempt}`);
        const c = a.config as {
          fails: number;
          code: string;
          retryable?: boolean;
          errorClass?: string;
          retryAfterMs?: number;
        };
        if (n <= c.fails) throw failure(c.code, c.retryable, c.errorClass, c.retryAfterMs);
        return { text: "ok" };
      },
    },
    {
      // Provider-style node: fails for the models in `failFor`; logs `node@model`.
      type: "test.model",
      outputs: { text: { type: "text" } },
      config: z.object({ failFor: z.array(z.string()).default([]), ...errorConfig }),
      run: async (a) => {
        calls.push(`${a.ctx.nodeId}@${a.ctx.model ?? "-"}`);
        const c = a.config as {
          failFor: string[];
          code: string;
          retryable?: boolean;
          errorClass?: string;
          retryAfterMs?: number;
        };
        if (c.failFor.includes(a.ctx.model ?? "-"))
          throw failure(c.code, c.retryable, c.errorClass, c.retryAfterMs);
        return { text: a.ctx.model ?? "-" };
      },
    },
    {
      // Calls its model through ctx.llm with the text input as the user message.
      type: "ai.ask",
      inputs: { text: { type: "text" } },
      outputs: { text: { type: "text" }, usage: { type: "json" } },
      run: async (a) => {
        calls.push(`${a.ctx.nodeId}@${a.ctx.model ?? "-"}`);
        const r = await a.ctx.llm.generate({
          messages: [{ role: "user", content: String(a.inputs.text ?? "") }],
        });
        return { text: r.text, usage: r.usage ?? null };
      },
    },
    {
      // Structured output through ctx.llm.generateObject with the schema from its config.
      type: "ai.extract",
      inputs: { text: { type: "text" } },
      outputs: { data: { type: "json" }, attempts: { type: "json" } },
      config: z.object({ schema: z.record(z.string(), z.unknown()) }),
      run: async (a) => {
        calls.push(`${a.ctx.nodeId}@${a.ctx.model ?? "-"}`);
        const r = await a.ctx.llm.generateObject({
          messages: [{ role: "user", content: String(a.inputs.text ?? "") }],
          outputSchema: a.config.schema as JsonObject,
        });
        return { data: r.object as JsonObject, attempts: r.attempts };
      },
    },
    {
      // Reads a declared secret; can log it or fail with it in the message (masking tests).
      type: "test.secret",
      permissions: { secrets: ["API_TOKEN"] },
      cacheable: false,
      outputs: { length: { type: "json" } },
      config: z.object({
        name: z.string(),
        log: z.boolean().default(false),
        fail: z.boolean().default(false),
      }),
      run: async (a) => {
        const v = await a.ctx.secrets.get(String(a.config.name));
        if (a.config.log) a.ctx.emit({ type: "log", level: "info", message: `using ${v}` });
        if (a.config.fail) throw new Error(`upstream rejected ${v}`);
        return { length: v.length };
      },
    },
    {
      type: "input.text",
      outputs: { text: { type: "text" } },
      config: z.object({ value: z.string().default("") }),
      run: tracked(async (a) => ({ text: a.config.value })),
    },
    {
      type: "ai.upper",
      inputs: { text: { type: "text", required: true } },
      outputs: { text: { type: "text" } },
      run: tracked(async (a) => ({ text: String(a.inputs.text).toUpperCase() })),
    },
    {
      type: "logic.if",
      inputs: { value: { type: "any" } },
      outputs: { true: { type: "any" }, false: { type: "any" } },
      config: z.object({ cond: z.boolean() }),
      run: tracked(async (a) =>
        a.config.cond ? { true: a.inputs.value } : { false: a.inputs.value },
      ),
    },
    {
      type: "data.join",
      inputs: { parts: { type: "text", multiple: true } },
      outputs: { text: { type: "text" } },
      run: tracked(async (a) => ({ text: ((a.inputs.parts as unknown[]) ?? []).join("+") })),
    },
    {
      type: "data.count",
      inputs: { items: { type: "list<text>", required: true } },
      outputs: { n: { type: "json" } },
      run: tracked(async (a) => ({ n: (a.inputs.items as unknown[]).length })),
    },
    {
      type: "file.save",
      sideEffects: true,
      inputs: { content: { type: "any", required: true } },
      outputs: { saved: { type: "any" } },
      run: tracked(async (a) => ({ saved: a.inputs.content })),
    },
    {
      type: "test.any",
      outputs: { value: { type: "any" } },
      config: z.object({ value: z.json().optional() }),
      run: tracked(async (a) => ({ value: a.config.value })),
    },
    {
      type: "test.chatty",
      outputs: { text: { type: "text" } },
      run: async (a) => {
        track(a);
        a.ctx.progress(0.5, "half");
        a.ctx.progress(7);
        a.ctx.emit({ type: "text_delta", text: "Hel" });
        a.ctx.emit({ type: "log", level: "warn", message: "careful" });
        a.ctx.log.info("ignored by the no-op logger");
        return { text: "Hello" };
      },
    },
    {
      type: "test.slow",
      outputs: { text: { type: "text" } },
      run: tracked(async (a) => waitForAbort(a.ctx.signal)),
    },
    {
      type: "test.stubborn",
      outputs: { text: { type: "text" } },
      run: tracked(() => new Promise(() => {})),
    },
    {
      type: "test.boom",
      inputs: { text: { type: "any" } },
      outputs: { text: { type: "text" } },
      config: z.object({ plain: z.boolean().default(false) }),
      run: async (a) => {
        track(a);
        if (a.config.plain) throw new Error("kaput");
        throw new AgentLoomError({ code: "PROVIDER_AUTH", message: "bad key" });
      },
    },
    {
      type: "test.weird",
      outputs: { value: { type: "any" } },
      config: z.object({ mode: z.enum(["array", "function", "undefined"]) }),
      run: async (a) => {
        track(a);
        if (a.config.mode === "array") return [] as unknown as Record<string, unknown>;
        if (a.config.mode === "function") return { value: () => 1 };
        return { value: undefined };
      },
    },
    {
      type: "test.random",
      cacheable: false,
      outputs: { value: { type: "json" } },
      run: tracked(async () => ({ value: 4 })),
    },
    {
      type: "test.tick",
      cacheable: false, // returns its own node id
      inputs: { in: { type: "any", multiple: true } },
      outputs: { out: { type: "any" } },
      run: tracked(async (a) => ({ out: a.ctx.nodeId })),
    },
    {
      type: "logic.foreach",
      inputs: { list: { type: "list<any>", required: true } },
      outputs: { results: { type: "list<any>" } },
      body: {
        outputs: { item: { type: "any" } },
        inputs: { result: { type: "any", required: true } },
      },
    },
  ];
}

export function runtimeRegistry(types: RuntimeType[]): NodeRegistry {
  const byRef = new Map<string, RegisteredNodeType>();
  for (const t of types) {
    const r = registered(t);
    byRef.set(nodeTypeRefOf(r.meta), r);
  }
  return {
    get: (ref: NodeTypeRef) => byRef.get(ref),
    versions: (name: NodeTypeName) =>
      [...byRef.values()].filter((r) => r.meta.type === name).map((r) => r.meta.version),
  };
}

export interface Harness {
  db: SqliteDatabase;
  clock: FakeClock;
  calls: string[];
  store: RunStore;
  queue: JobQueue;
  engine: Engine;
  cache: CacheStore;
  /** Saves a workflow document as version 1, or as the draft (version 0). */
  save(doc: { id: string } & Record<string, unknown>, opts?: { draft?: boolean }): void;
  newEngine(extra?: Partial<EngineOptions>): Engine;
  close(): Promise<void>;
}

export function harness(extra: Partial<EngineOptions> = {}): Harness {
  const db = openSqlite(":memory:");
  const clock = new FakeClock();
  const calls: string[] = [];
  const registry = runtimeRegistry(runtimeTypes(calls));
  let n = 0;
  const newId = () => `id${++n}`;
  const store = createSqliteRunStore(db, { clock });
  const queue = createSqliteJobQueue(db, { clock, newId });
  const cache = createSqliteCacheStore(db, { clock });
  const docs = new Map<string, unknown>();
  const workflows: WorkflowSource = {
    load: async (id, version) => {
      const v = version === "draft" || version === 0 ? 0 : 1;
      const doc = docs.get(`${id}@${v}`) ?? (v === 0 ? docs.get(`${id}@1`) : undefined);
      return doc === undefined ? undefined : { doc, version: v };
    },
  };
  const newEngine = (more: Partial<EngineOptions> = {}) =>
    createEngine({
      registry,
      store,
      queue,
      workflows,
      cache,
      clock,
      newId,
      workerId: "w1",
      ...extra,
      ...more,
    });
  return {
    db,
    clock,
    calls,
    store,
    queue,
    cache,
    engine: newEngine(),
    save(doc, opts = {}) {
      docs.set(`${doc.id}@${opts.draft ? 0 : 1}`, doc);
      db.db
        .insert(sqliteSchema.workflows)
        .values({ id: doc.id, name: doc.id, json: {} })
        .onConflictDoNothing()
        .run();
    },
    newEngine,
    close: () => db.close(),
  };
}
