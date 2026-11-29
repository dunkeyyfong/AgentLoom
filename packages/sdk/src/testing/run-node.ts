import { mkdtemp } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  createFilesFacade,
  createLlmFacade,
  type NodeContext,
  noopLogger,
  type SecretStore,
} from "@agentloom/engine";
import {
  AgentLoomError,
  type JsonValue,
  type ModelProvider,
  type ModelRef,
  type RunEventBody,
} from "@agentloom/schema";
import type { NodeDefinition } from "../define-node.js";

export interface RunNodeOptions {
  inputs?: Record<string, unknown>;
  /** Raw config; parsed (defaults applied) like the engine does. */
  config?: Record<string, unknown>;
  /** Workflow run inputs visible as `ctx.inputs`. */
  runInputs?: Record<string, JsonValue>;
  /** Provider and model for `ctx.llm` (e.g. `createFakeProvider()` and `"fake:echo"`). */
  provider?: ModelProvider;
  model?: ModelRef;
  secrets?: Record<string, string>;
  /** Where `ctx.files.save` writes; default a fresh temp folder. */
  filesDir?: string;
  signal?: AbortSignal;
}

export interface RunNodeResult {
  outputs: Record<string, unknown>;
  /** Events the node produced (`node.text_delta`, `node.log`, `node.progress`). */
  events: RunEventBody[];
  filesDir: string;
}

/**
 * Runs one node definition outside the engine (plugin-sdk `@agentloom/sdk/testing`): config is
 * parsed with defaults, `ctx` has a real `llm` facade over `provider`, in-memory secrets and a temp
 * files folder. A config that does not parse throws `NODE_CONFIG_INVALID`.
 */
export async function runNode(
  def: NodeDefinition,
  opts: RunNodeOptions = {},
): Promise<RunNodeResult> {
  const parsed = def.parseConfig((opts.config ?? {}) as never);
  if (!parsed.ok) {
    throw new AgentLoomError({
      code: "NODE_CONFIG_INVALID",
      message: parsed.issues.map((i) => `${i.path.join(".")}: ${i.message}`).join("; "),
    });
  }
  const events: RunEventBody[] = [];
  const push = (e: RunEventBody) => events.push(e);
  const filesDir = opts.filesDir ?? (await mkdtemp(join(tmpdir(), "agentloom-node-")));
  const signal = opts.signal ?? new AbortController().signal;
  const nodeId = "node";
  const secretValues = opts.secrets ?? {};
  const secretStore: Pick<SecretStore, "reveal"> = { reveal: async (n) => secretValues[n] };
  const declared = def.meta.permissions?.secrets ?? [];
  const model = opts.model;
  const ctx: NodeContext = {
    runId: "test-run",
    nodeId,
    attempt: 1,
    signal,
    ...(model ? { model } : {}),
    log: noopLogger,
    inputs: opts.runInputs ?? {},
    files: createFilesFacade({ filesDir, runId: "test-run", nodeId }),
    secrets: {
      async get(name) {
        if (!declared.includes(name)) {
          throw new AgentLoomError({
            code: "INTERNAL_ERROR",
            message: `secret '${name}' is not declared`,
          });
        }
        const v = await secretStore.reveal(name);
        if (v === undefined)
          throw new AgentLoomError({
            code: "SECRET_MISSING",
            message: `secret '${name}' is not saved`,
          });
        return v;
      },
    },
    llm: createLlmFacade({
      model,
      providers: opts.provider
        ? {
            resolve: (ref) => ({
              provider: opts.provider as ModelProvider,
              model: ref.slice(ref.indexOf(":") + 1),
            }),
          }
        : undefined,
      signal,
      nodeId,
      push,
    }),
    progress: (fraction, message) =>
      push({
        type: "node.progress",
        nodeId,
        fraction,
        ...(message === undefined ? {} : { message }),
      }),
    emit: (e) =>
      push(
        e.type === "text_delta"
          ? { type: "node.text_delta", nodeId, text: e.text }
          : { type: "node.log", nodeId, level: e.level, message: e.message },
      ),
  };
  const outputs = await def.run({ inputs: opts.inputs ?? {}, config: parsed.config, ctx });
  return { outputs, events, filesDir };
}
