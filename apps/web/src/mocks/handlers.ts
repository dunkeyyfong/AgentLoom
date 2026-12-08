import type { NodeDefinitionMeta, Workflow } from "@agentloom/schema";
import { HttpResponse, http } from "msw";
import type { StudioSettings, WorkflowSummary } from "../api/types.js";
import { demoWorkflow } from "./fixtures/demo-workflow.js";
import nodeTypes from "./fixtures/node-types.json" with { type: "json" };

const BASE = "/api/studio";

interface Stored {
  draft: Workflow;
  updatedAt: number;
}

const slug = (name: string) =>
  name
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .replace(/đ/gi, "d")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 40);

const error = (status: number, code: string, message: string) =>
  HttpResponse.json({ error: { code, message, requestId: "mock" } }, { status });

/**
 * In-memory Studio API (§21.1) for building the UI without a server. Same shapes as
 * `apps/server/src/studio/studio-routes.ts`; `node-types.json` is the real core-node registry
 * (a server test keeps it in step).
 */
export function createMockHandlers(opts: { now?: () => number } = {}) {
  const now = opts.now ?? Date.now;
  const workflows = new Map<string, Stored>([
    ["demo", { draft: structuredClone(demoWorkflow), updatedAt: now() }],
  ]);
  let settings: StudioSettings = { theme: "system", defaultMode: "simple", wizardDone: false };

  const uniqueId = (base: string) => {
    const b = base.length >= 3 ? base : `workflow${base ? `-${base}` : ""}`;
    for (let n = 1; ; n++) {
      const id = n === 1 ? b : `${b}-${n}`;
      if (!workflows.has(id)) return id;
    }
  };

  const handlers = [
    http.get(`${BASE}/node-types`, () =>
      HttpResponse.json(nodeTypes as unknown as NodeDefinitionMeta[]),
    ),
    http.get(`${BASE}/workflows`, () => {
      const items: WorkflowSummary[] = [...workflows.entries()]
        .map(([id, w]) => ({ id, name: w.draft.name, updatedAt: w.updatedAt }))
        .sort((a, b) => b.updatedAt - a.updatedAt);
      return HttpResponse.json({ items });
    }),
    http.post(`${BASE}/workflows`, async ({ request }) => {
      const body = (await request.json()) as { name?: string; doc?: Workflow };
      if (!body || (body.name === undefined && body.doc === undefined))
        return error(400, "INPUT_INVALID", "name or doc is required");
      const base = body.doc && !body.name ? body.doc : undefined;
      const name = body.name ?? body.doc?.name ?? "Quy trình mới";
      const id = uniqueId(slug(base ? base.id : name));
      const draft: Workflow = base
        ? { ...structuredClone(base), id }
        : {
            schemaVersion: "1.0",
            id,
            name,
            mode: "sequential",
            inputs: [],
            vars: {},
            nodes: [],
            edges: [],
          };
      if (body.name && body.doc) draft.name = body.name;
      workflows.set(id, { draft, updatedAt: now() });
      return HttpResponse.json({ id, doc: draft }, { status: 201 });
    }),
    http.get(`${BASE}/workflows/:id`, ({ params }) => {
      const w = workflows.get(String(params.id));
      if (!w) return error(404, "NOT_FOUND", "Workflow not found");
      return HttpResponse.json({ id: params.id, draft: w.draft, versions: [] });
    }),
    http.put(`${BASE}/workflows/:id/draft`, async ({ params, request }) => {
      const id = String(params.id);
      const w = workflows.get(id);
      if (!w) return error(404, "NOT_FOUND", "Workflow not found");
      const doc = (await request.json()) as Workflow;
      const savedAt = now();
      workflows.set(id, { draft: { ...doc, id }, updatedAt: savedAt });
      return HttpResponse.json({ savedAt });
    }),
    http.delete(`${BASE}/workflows/:id`, ({ params }) => {
      if (!workflows.delete(String(params.id)))
        return error(404, "NOT_FOUND", "Workflow not found");
      return new HttpResponse(null, { status: 204 });
    }),
    http.get(`${BASE}/settings`, () => HttpResponse.json(settings)),
    http.put(`${BASE}/settings`, async ({ request }) => {
      settings = { ...settings, ...((await request.json()) as Partial<StudioSettings>) };
      return HttpResponse.json(settings);
    }),
    http.get(`${BASE}/providers`, () => HttpResponse.json([])),
    http.get(`${BASE}/providers/:id/models`, () => HttpResponse.json([])),
    http.post(`${BASE}/providers/:id/health`, () => HttpResponse.json({ ok: true })),
    http.get(`${BASE}/credentials`, () => HttpResponse.json([])),
    http.get(`${BASE}/auth`, () =>
      HttpResponse.json({ required: false, configured: false, signedIn: true }),
    ),
  ];
  return { handlers, workflows };
}
