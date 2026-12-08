import { createReadStream } from "node:fs";
import { Readable } from "node:stream";
import { AddProvider, type Runtime, StudioSettingsPatch } from "@agentloom/core";
import { AgentLoomError, JsonValue, NodeId, type RunEvent } from "@agentloom/schema";
import type { Context, Hono } from "hono";
import { deleteCookie, getCookie, setCookie } from "hono/cookie";
import type { UpgradeWebSocket } from "hono/ws";
import { z } from "zod";
import type { AppEnv } from "../app-env.js";
import { SESSION_COOKIE, type StudioAuth } from "./studio-auth.js";

/** Parses a JSON body with Zod; failures become `INPUT_INVALID` with `details.issues`. */
async function body<T extends z.ZodType>(c: Context<AppEnv>, schema: T): Promise<z.infer<T>> {
  let raw: unknown;
  try {
    raw = await c.req.json();
  } catch {
    raw = undefined;
  }
  const r = schema.safeParse(raw);
  if (!r.success) {
    const issues = r.error.issues.map((i) => ({
      key: i.path.join(".") || "(body)",
      message: i.message,
    }));
    throw new AgentLoomError({
      code: "INPUT_INVALID",
      message: `Invalid request: ${issues.map((i) => `${i.key}: ${i.message}`).join("; ")}`,
      details: { issues },
    });
  }
  return r.data;
}

const notFound = (what: string) =>
  new AgentLoomError({ code: "NOT_FOUND", message: `${what} not found` });
const intParam = (v: string | undefined, max: number) => {
  const n = Number(v);
  return Number.isInteger(n) && n > 0 ? Math.min(n, max) : undefined;
};

/** One `bytes=a-b` / `bytes=a-` / `bytes=-n` range (audio/video seeking); others → whole file. */
function byteRange(
  header: string | undefined,
  size: number,
): { start: number; end: number } | "invalid" | undefined {
  const m = header?.match(/^bytes=(\d*)-(\d*)$/);
  if (!m || (m[1] === "" && m[2] === "")) return undefined;
  let start: number;
  let end: number;
  if (m[1] === "") {
    start = Math.max(0, size - Number(m[2]));
    end = size - 1;
  } else {
    start = Number(m[1]);
    end = m[2] === "" ? size - 1 : Math.min(Number(m[2]), size - 1);
  }
  return start > end || start >= size ? "invalid" : { start, end };
}

function sameHost(origin: string, host: string | undefined): boolean {
  try {
    return host !== undefined && new URL(origin).host === host;
  } catch {
    return false;
  }
}

const StartRun = z.strictObject({
  workflowId: z.string().min(1),
  version: z
    .union([z.number().int().nonnegative(), z.literal("latest"), z.literal("draft")])
    .default("draft"),
  inputs: z.record(z.string(), JsonValue).default({}),
  usePins: z.boolean().optional(),
  stopAfter: NodeId.optional(),
});
const Rerun = z.strictObject({
  nodeId: z.string().min(1),
  stopAfter: NodeId.optional(),
  overrides: z.record(z.string(), z.record(z.string(), JsonValue)).optional(),
  version: z
    .union([z.number().int().nonnegative(), z.literal("latest"), z.literal("draft")])
    .optional(),
});
const Password = z.strictObject({ password: z.string().min(1).max(200) });
const CreateWorkflow = z.union([
  z.strictObject({ name: z.string().min(1).max(80) }),
  z.strictObject({ doc: z.unknown(), name: z.string().min(1).max(80).optional() }),
]);
const SaveCredential = z.strictObject({
  value: z.string().min(1),
  providerKind: z.string().min(1).default("generic"),
});
const WsMessage = z.discriminatedUnion("type", [
  z.strictObject({
    type: z.literal("subscribe"),
    runId: z.string().min(1),
    sinceSeq: z.number().int().nonnegative().default(0),
  }),
  z.strictObject({ type: z.literal("unsubscribe"), runId: z.string().min(1) }),
]);

export interface StudioDeps {
  runtime: Runtime;
  auth: StudioAuth;
  upgradeWebSocket?: UpgradeWebSocket | undefined;
  /** Extra browser origins allowed besides this server's own (`AGENTLOOM_ALLOWED_ORIGINS`). */
  allowedOrigins?: readonly string[] | undefined;
}

/**
 * The Studio's internal API under `/api/studio` (studio-ui.md §21): node types, workflows, runs,
 * files, providers, credentials, settings, auth, and run events over WebSocket. Thin routes:
 * validate → runtime → JSON.
 */
export function mountStudioRoutes(app: Hono<AppEnv>, deps: StudioDeps): void {
  const { runtime: rt, auth } = deps;
  const allowed = new Set(deps.allowedOrigins ?? []);
  const base = "/api/studio";
  const cookie = (c: Context<AppEnv>, token: string) =>
    setCookie(c, SESSION_COOKIE, token, {
      httpOnly: true,
      sameSite: "Strict",
      path: "/",
      maxAge: 7 * 24 * 3600,
    });

  // Origin gate: a page on another site must not drive the Studio API or read run events, even
  // with auth off (CSRF / cross-site WebSocket). Requests without `Origin` (curl, SDKs) pass.
  app.use(`${base}/*`, async (c, next) => {
    const origin = c.req.header("origin");
    if (origin && !allowed.has(origin) && !sameHost(origin, c.req.header("host"))) {
      throw new AgentLoomError({
        code: "ORIGIN_NOT_ALLOWED",
        message: `Requests from ${origin} are not allowed`,
        details: { origin },
      });
    }
    await next();
  });

  // Auth gate for every Studio route except the auth endpoints themselves.
  app.use(`${base}/*`, async (c, next) => {
    if (!c.req.path.startsWith(`${base}/auth`) && !auth.valid(getCookie(c, SESSION_COOKIE))) {
      throw new AgentLoomError({ code: "AUTH_REQUIRED", message: "Sign in to use the Studio" });
    }
    await next();
  });

  app.get(`${base}/auth`, (c) =>
    c.json({
      required: auth.required,
      configured: auth.configured(),
      signedIn: auth.valid(getCookie(c, SESSION_COOKIE)),
    }),
  );
  app.post(`${base}/auth/setup`, async (c) => {
    cookie(c, await auth.setup((await body(c, Password)).password));
    return c.json({ signedIn: true });
  });
  app.post(`${base}/auth/login`, async (c) => {
    cookie(c, await auth.login((await body(c, Password)).password));
    return c.json({ signedIn: true });
  });
  app.post(`${base}/auth/logout`, (c) => {
    auth.logout(getCookie(c, SESSION_COOKIE));
    deleteCookie(c, SESSION_COOKIE, { path: "/" });
    return c.body(null, 204);
  });

  app.get(`${base}/node-types`, (c) => c.json(rt.nodes.list()));

  app.get(`${base}/workflows`, async (c) => {
    const limit = intParam(c.req.query("limit"), 100) ?? 50;
    const before = intParam(c.req.query("cursor"), Number.MAX_SAFE_INTEGER);
    const items = await rt.workflows.list({ limit, ...(before ? { before } : {}) });
    const last = items.at(-1);
    return c.json({
      items,
      ...(items.length === limit && last ? { nextCursor: String(last.updatedAt) } : {}),
    });
  });
  app.post(`${base}/workflows`, async (c) => {
    const input = await body(c, CreateWorkflow);
    const created = await rt.workflows.create(input as { name?: string; doc?: unknown });
    return c.json({ id: created.id, doc: created.draft }, 201);
  });
  app.get(`${base}/workflows/:id`, async (c) => {
    const wf = await rt.workflows.get(c.req.param("id"));
    if (!wf) throw notFound("Workflow");
    return c.json(wf);
  });
  app.put(`${base}/workflows/:id/draft`, async (c) => {
    const doc = await body(c, z.unknown());
    return c.json(await rt.workflows.saveDraft(c.req.param("id"), doc));
  });
  app.delete(`${base}/workflows/:id`, async (c) => {
    if (!(await rt.workflows.remove(c.req.param("id")))) throw notFound("Workflow");
    return c.body(null, 204);
  });

  app.post(`${base}/runs`, async (c) => {
    const req = await body(c, StartRun);
    const { runId } = await rt.engine.start({
      workflowId: req.workflowId,
      version: req.version,
      inputs: req.inputs,
      trigger: "manual",
      ...(req.usePins === undefined ? {} : { usePins: req.usePins }),
      ...(req.stopAfter === undefined ? {} : { stopAfter: req.stopAfter }),
    });
    return c.json({ runId }, 201);
  });
  app.post(`${base}/runs/:runId/rerun-from`, async (c) => {
    const req = await body(c, Rerun);
    const { runId } = await rt.engine.rerunFrom(c.req.param("runId"), req.nodeId, {
      ...(req.overrides ? { overrides: req.overrides } : {}),
      ...(req.version === undefined ? {} : { version: req.version }),
      ...(req.stopAfter === undefined ? {} : { stopAfter: req.stopAfter }),
    });
    return c.json({ runId }, 201);
  });
  app.post(`${base}/runs/:runId/cancel`, async (c) => {
    await rt.engine.cancel(c.req.param("runId"));
    return c.body(null, 204);
  });
  app.get(`${base}/runs`, async (c) => {
    const limit = intParam(c.req.query("limit"), 100) ?? 50;
    const before = intParam(c.req.query("cursor"), Number.MAX_SAFE_INTEGER);
    const status = c.req.query("status");
    const workflowId = c.req.query("workflowId");
    const items = await rt.runs.listRuns({
      limit,
      ...(before ? { before } : {}),
      ...(workflowId ? { workflowId } : {}),
      ...(status ? { status: status as never } : {}),
    });
    const last = items.at(-1);
    return c.json({
      items,
      ...(items.length === limit && last ? { nextCursor: String(last.startedAt) } : {}),
    });
  });
  app.get(`${base}/runs/:runId`, async (c) => {
    const run = await rt.runs.getRun(c.req.param("runId"));
    if (!run) throw notFound("Run");
    const latest = new Map<string, Awaited<ReturnType<typeof rt.runs.nodeRunsOf>>[number]>();
    for (const nr of await rt.runs.nodeRunsOf(run.id)) latest.set(nr.nodeId, nr);
    const nodes = [...latest.values()].map(({ output: _output, ...rest }) => rest);
    return c.json({ run, nodes });
  });
  app.get(`${base}/runs/:runId/nodes/:nodeId`, async (c) => {
    const attempts = (await rt.runs.nodeRunsOf(c.req.param("runId"))).filter(
      (n) => n.nodeId === c.req.param("nodeId"),
    );
    if (attempts.length === 0) throw notFound("Node run");
    const last = attempts.at(-1);
    return c.json({
      nodeId: c.req.param("nodeId"),
      ...(last?.output === undefined ? {} : { output: last.output }),
      attempts,
    });
  });

  app.get(`${base}/files/:fileId`, async (c) => {
    const file = await rt.artifacts.find(c.req.param("fileId"));
    if (!file) throw notFound("File");
    c.header("Content-Type", file.mime);
    c.header("Content-Disposition", "inline");
    c.header("Accept-Ranges", "bytes");
    const range = byteRange(c.req.header("range"), file.bytes);
    if (range === "invalid") {
      c.header("Content-Range", `bytes */${file.bytes}`);
      return c.body(null, 416);
    }
    if (range) {
      c.header("Content-Range", `bytes ${range.start}-${range.end}/${file.bytes}`);
      c.header("Content-Length", String(range.end - range.start + 1));
      return c.body(Readable.toWeb(createReadStream(file.path, range)) as ReadableStream, 206);
    }
    c.header("Content-Length", String(file.bytes));
    return c.body(Readable.toWeb(createReadStream(file.path)) as ReadableStream);
  });

  app.get(`${base}/providers`, async (c) => c.json(await rt.providers.list()));
  app.get(`${base}/providers/detect`, async (c) => c.json(await rt.providers.detect()));
  app.post(`${base}/providers`, async (c) =>
    c.json(await rt.providers.add(await body(c, AddProvider)), 201),
  );
  app.delete(`${base}/providers/:id`, async (c) => {
    if (!(await rt.providers.remove(c.req.param("id")))) throw notFound("Provider");
    return c.body(null, 204);
  });
  app.get(`${base}/providers/:id/models`, async (c) =>
    c.json(
      await rt.providers.models(c.req.param("id"), { refresh: c.req.query("refresh") === "1" }),
    ),
  );
  app.post(`${base}/providers/:id/health`, async (c) =>
    c.json(await rt.providers.health(c.req.param("id"))),
  );

  app.get(`${base}/credentials`, async (c) => c.json(await rt.secrets.list()));
  app.put(`${base}/credentials/:name`, async (c) => {
    const input = await body(c, SaveCredential);
    return c.json(
      await rt.secrets.save({
        name: c.req.param("name"),
        providerKind: input.providerKind,
        value: input.value,
      }),
    );
  });
  app.delete(`${base}/credentials/:name`, async (c) => {
    if (!(await rt.secrets.remove(c.req.param("name")))) throw notFound("Credential");
    return c.body(null, 204);
  });

  app.get(`${base}/settings`, (c) => c.json(rt.settings.get()));
  app.put(`${base}/settings`, async (c) =>
    c.json(await rt.settings.update(await body(c, StudioSettingsPatch))),
  );

  if (deps.upgradeWebSocket) {
    app.get(
      `${base}/ws`,
      deps.upgradeWebSocket(() => {
        const subs = new Map<string, AbortController>();
        return {
          onMessage(evt, ws) {
            let msg: z.infer<typeof WsMessage>;
            try {
              msg = WsMessage.parse(JSON.parse(String(evt.data)));
            } catch {
              ws.send(
                JSON.stringify({
                  type: "error",
                  error: { code: "INPUT_INVALID", message: "Unknown message" },
                }),
              );
              return;
            }
            subs.get(msg.runId)?.abort();
            subs.delete(msg.runId);
            if (msg.type === "unsubscribe") return;
            const controller = new AbortController();
            subs.set(msg.runId, controller);
            const { runId, sinceSeq } = msg;
            void (async () => {
              try {
                for await (const event of rt.engine.events(runId, {
                  sinceSeq,
                  signal: controller.signal,
                })) {
                  ws.send(
                    JSON.stringify({ type: "event", runId, event: event satisfies RunEvent }),
                  );
                }
              } catch (err) {
                const e = err instanceof AgentLoomError ? err : undefined;
                ws.send(
                  JSON.stringify({
                    type: "error",
                    runId,
                    error: {
                      code: e?.code ?? "INTERNAL_ERROR",
                      message: e?.message ?? "Internal error",
                    },
                  }),
                );
              }
            })();
          },
          onClose() {
            for (const s of subs.values()) s.abort();
            subs.clear();
          },
        };
      }),
    );
  }
}
