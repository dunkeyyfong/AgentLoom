import { type SqliteDatabase, sqliteSchema as t } from "@agentloom/db";
import type { WorkflowSource } from "@agentloom/engine";
import { AgentLoomError, type JsonValue, parseWorkflow, type Workflow } from "@agentloom/schema";
import { and, desc, eq, inArray } from "drizzle-orm";

export interface WorkflowSummary {
  id: string;
  name: string;
  updatedAt: number;
  lastRun?: { status: string; at: number };
}

export interface WorkflowDetail {
  id: string;
  draft: Workflow;
  versions: { version: number; note: string | null; published: boolean; createdAt: number }[];
}

/** Workflows for Studio: the draft is `workflows.json`; published versions live in `workflow_versions`. */
export interface WorkflowRepository extends WorkflowSource {
  create(input: { name?: string; doc?: unknown }): Promise<WorkflowDetail>;
  get(id: string): Promise<WorkflowDetail | undefined>;
  saveDraft(id: string, doc: unknown): Promise<{ savedAt: number }>;
  list(query?: { limit?: number; before?: number }): Promise<WorkflowSummary[]>;
  remove(id: string): Promise<boolean>;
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

function invalid(error: AgentLoomError): never {
  throw error;
}

export function createWorkflowRepository(
  database: SqliteDatabase,
  opts: { now?: () => number } = {},
): WorkflowRepository {
  const { db } = database;
  const now = opts.now ?? Date.now;

  const detail = (id: string): WorkflowDetail | undefined => {
    const row = db.select().from(t.workflows).where(eq(t.workflows.id, id)).get();
    if (!row) return undefined;
    const parsed = parseWorkflow(row.json);
    if (!parsed.ok) return invalid(parsed.error);
    const versions = db
      .select()
      .from(t.workflowVersions)
      .where(eq(t.workflowVersions.workflowId, id))
      .orderBy(desc(t.workflowVersions.version))
      .all()
      .map((v) => ({
        version: v.version,
        note: v.note,
        published: v.published,
        createdAt: v.createdAt.getTime(),
      }));
    return { id, draft: parsed.workflow, versions };
  };

  const uniqueId = (name: string) => {
    const s = slug(name);
    const base = s.length >= 3 ? s : `workflow${s ? `-${s}` : ""}`;
    for (let n = 1; ; n++) {
      const candidate = n === 1 ? base : `${base.slice(0, 40)}-${n}`;
      if (
        !db
          .select({ id: t.workflows.id })
          .from(t.workflows)
          .where(eq(t.workflows.id, candidate))
          .get()
      )
        return candidate;
    }
  };

  return {
    async create({ name, doc }) {
      let workflow: Workflow;
      if (doc !== undefined) {
        const parsed = parseWorkflow(doc);
        if (!parsed.ok) invalid(parsed.error);
        workflow = parsed.workflow;
      } else {
        workflow = {
          schemaVersion: "1.0",
          id: "draft",
          name: name?.trim() || "Quy trình mới",
          mode: "sequential",
          inputs: [],
          vars: {},
          nodes: [],
          edges: [],
        };
      }
      // An imported document keeps its own id when it is free (slugged; `-2` … on collision).
      const id = uniqueId(name?.trim() || (doc === undefined ? workflow.name : workflow.id));
      workflow = { ...workflow, id, ...(name?.trim() ? { name: name.trim() } : {}) };
      const at = new Date(now());
      db.insert(t.workflows)
        .values({
          id,
          name: workflow.name,
          json: workflow as unknown as JsonValue,
          createdAt: at,
          updatedAt: at,
        })
        .run();
      return detail(id) as WorkflowDetail;
    },
    get: async (id) => detail(id),
    async saveDraft(id, doc) {
      if (
        !db.select({ id: t.workflows.id }).from(t.workflows).where(eq(t.workflows.id, id)).get()
      ) {
        throw new AgentLoomError({
          code: "NOT_FOUND",
          message: `Workflow '${id}' not found`,
          details: { workflowId: id },
        });
      }
      const parsed = parseWorkflow(doc);
      if (!parsed.ok) invalid(parsed.error);
      const workflow = { ...parsed.workflow, id };
      const at = now();
      db.update(t.workflows)
        .set({
          json: workflow as unknown as JsonValue,
          name: workflow.name,
          updatedAt: new Date(at),
        })
        .where(eq(t.workflows.id, id))
        .run();
      return { savedAt: at };
    },
    async list(query = {}) {
      const rows = db
        .select({ id: t.workflows.id, name: t.workflows.name, updatedAt: t.workflows.updatedAt })
        .from(t.workflows)
        .orderBy(desc(t.workflows.updatedAt))
        .limit(Math.min(query.limit ?? 50, 200))
        .all()
        .filter((r) => query.before === undefined || r.updatedAt.getTime() < query.before);
      const ids = rows.map((r) => r.id);
      const last = new Map<string, { status: string; at: number }>();
      if (ids.length > 0) {
        for (const r of db
          .select({
            workflowId: t.runs.workflowId,
            status: t.runs.status,
            startedAt: t.runs.startedAt,
          })
          .from(t.runs)
          .where(inArray(t.runs.workflowId, ids))
          .orderBy(desc(t.runs.startedAt))
          .all()) {
          if (!last.has(r.workflowId))
            last.set(r.workflowId, { status: r.status, at: r.startedAt.getTime() });
        }
      }
      return rows.map((r) => {
        const run = last.get(r.id);
        return {
          id: r.id,
          name: r.name,
          updatedAt: r.updatedAt.getTime(),
          ...(run ? { lastRun: run } : {}),
        };
      });
    },
    async remove(id) {
      return db.delete(t.workflows).where(eq(t.workflows.id, id)).run().changes > 0;
    },
    async load(workflowId, version) {
      if (version === "draft" || version === 0) {
        const row = db.select().from(t.workflows).where(eq(t.workflows.id, workflowId)).get();
        return row ? { doc: row.json, version: 0 } : undefined;
      }
      const row =
        version === "latest"
          ? db
              .select()
              .from(t.workflowVersions)
              .where(
                and(
                  eq(t.workflowVersions.workflowId, workflowId),
                  eq(t.workflowVersions.published, true),
                ),
              )
              .orderBy(desc(t.workflowVersions.version))
              .get()
          : db
              .select()
              .from(t.workflowVersions)
              .where(
                and(
                  eq(t.workflowVersions.workflowId, workflowId),
                  eq(t.workflowVersions.version, version),
                ),
              )
              .get();
      return row ? { doc: row.json, version: row.version } : undefined;
    },
  };
}
