import { join } from "node:path";
import { openDatabase, type SqliteDatabase } from "@agentloom/db";
import {
  type CacheStore,
  type Clock,
  createEngine,
  createSqliteCacheStore,
  createSqliteJobQueue,
  createSqliteRunStore,
  createSqliteSecretStore,
  type Engine,
  type EngineLogger,
  type RunStore,
  type SecretStore,
} from "@agentloom/engine";
import { CORE_NODES } from "@agentloom/nodes-core";
import { AgentLoomError } from "@agentloom/schema";
import { createNodeRegistry, type NodeCatalog, type NodeDefinition } from "@agentloom/sdk";
import { type ArtifactIndex, createArtifactIndex } from "./artifact-index.js";
import { createProviderService, type ProviderService } from "./provider-service.js";
import { openSettingsStore, type SettingsStore } from "./settings-store.js";
import { createWorkflowRepository, type WorkflowRepository } from "./workflow-repository.js";

export interface RuntimeOptions {
  dataDir: string;
  /** `AGENTLOOM_DB_URL`; Postgres is not supported by the run stores yet. */
  dbUrl?: string | undefined;
  /** 32-byte master key (apps/server resolves it). */
  masterKey: Uint8Array;
  /** Extra node types (plugins, tests) next to the core nodes. */
  nodes?: readonly NodeDefinition[];
  /** Adds the `fake` provider (tests / E2E only). */
  fakeProvider?: boolean;
  fetch?: typeof fetch;
  clock?: Clock;
  log?: EngineLogger;
  /** Values for `{{ env.NAME }}` and the names allowed (`config.yaml: exposedEnv`). */
  env?: Record<string, string>;
  exposedEnv?: string[];
}

/**
 * Everything a server or embedded app needs, wired once: database, stores, node registry,
 * providers, settings and the engine (ARCHITECTURE §2: `core` assembles the packages; the
 * code-first builder on top of it is M5). One instance per process; `close()` releases it.
 */
export interface Runtime {
  dataDir: string;
  filesDir: string;
  database: SqliteDatabase;
  nodes: NodeCatalog;
  engine: Engine;
  runs: RunStore;
  cache: CacheStore;
  secrets: SecretStore;
  workflows: WorkflowRepository;
  providers: ProviderService;
  settings: SettingsStore;
  artifacts: ArtifactIndex;
  /** Starts the in-process worker loop (leases queued runs). */
  startWorker(): void;
  close(): Promise<void>;
}

export async function createRuntime(opts: RuntimeOptions): Promise<Runtime> {
  const database = await openDatabase({ url: opts.dbUrl, dataDir: opts.dataDir });
  if (database.dialect !== "sqlite") {
    await database.close();
    throw new AgentLoomError({
      code: "CONFIG_INVALID",
      message:
        "Running workflows on Postgres is not available yet; remove AGENTLOOM_DB_URL to use SQLite",
      details: { setting: "AGENTLOOM_DB_URL" },
    });
  }
  const clock = opts.clock;
  const filesDir = join(opts.dataDir, "files");
  const nodes = createNodeRegistry([...CORE_NODES, ...(opts.nodes ?? [])]);
  const runs = createSqliteRunStore(database, clock ? { clock } : {});
  const queue = createSqliteJobQueue(database, clock ? { clock } : {});
  const cache = createSqliteCacheStore(database, clock ? { clock } : {});
  const secrets = createSqliteSecretStore(database, opts.masterKey, clock ? { clock } : {});
  const workflows = createWorkflowRepository(database);
  const settings = await openSettingsStore(opts.dataDir);
  const providers = createProviderService(database, secrets, {
    ...(opts.fakeProvider ? { fake: true } : {}),
    ...(opts.fetch ? { fetch: opts.fetch } : {}),
  });
  await providers.reload();
  const artifacts = createArtifactIndex(database, filesDir);
  const engine = createEngine({
    registry: nodes,
    store: runs,
    queue,
    workflows,
    cache,
    providers: providers.resolver,
    secrets,
    filesDir,
    onArtifact: (runId, nodeId, ref) => artifacts.record(runId, nodeId, ref),
    defaultModel: () => settings.get().defaultModel,
    compile: { exposedEnv: opts.exposedEnv ?? [] },
    ...(opts.env ? { env: opts.env } : {}),
    ...(clock ? { clock } : {}),
    ...(opts.log ? { log: opts.log } : {}),
  });

  const worker = new AbortController();
  let working: Promise<void> | undefined;
  return {
    dataDir: opts.dataDir,
    filesDir,
    database,
    nodes,
    engine,
    runs,
    cache,
    secrets,
    workflows,
    providers,
    settings,
    artifacts,
    startWorker() {
      working ??= engine.runWorker({ signal: worker.signal });
    },
    async close() {
      worker.abort();
      await working;
      await database.close();
    },
  };
}
