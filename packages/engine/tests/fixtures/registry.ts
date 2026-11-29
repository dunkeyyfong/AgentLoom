import {
  type ContainerBody,
  type JsonObject,
  NodeDefinitionMeta,
  type NodeTypeName,
  type NodeTypeRef,
  nodeTypeRefOf,
  type PortSpec,
} from "@agentloom/schema";
import { z } from "zod";
import type { NodeRegistry, RegisteredNodeType } from "../../src/node-registry.js";

interface FakeType {
  type: string;
  version?: number;
  inputs?: Record<string, PortSpec>;
  outputs?: Record<string, PortSpec>;
  body?: ContainerBody;
  config?: z.ZodObject;
  resources?: string[];
}

function registered(t: FakeType): RegisteredNodeType {
  const config = t.config ?? z.object({});
  const meta = NodeDefinitionMeta.parse({
    type: t.type,
    version: t.version ?? 1,
    title: { en: t.type },
    description: { en: `Test node ${t.type}` },
    category: t.type.split(".")[0],
    level: "simple",
    inputs: t.inputs ?? {},
    outputs: t.outputs ?? {},
    ...(t.body ? { body: t.body } : {}),
    configSchema: z.toJSONSchema(config) as unknown as JsonObject,
    resources: t.resources ?? [],
    sideEffects: false,
    cacheable: true,
    localOnly: false,
    suggestNext: [],
    examples: [{ title: "default", config: {} }],
  });
  return {
    meta,
    run: async () => ({}),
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
  };
}

/** Small catalog covering every compile path; shapes follow node-catalog. */
export const FAKE_TYPES: FakeType[] = [
  {
    type: "input.text",
    outputs: { text: { type: "text" } },
    config: z.object({ value: z.string().default("") }),
  },
  { type: "data.list", outputs: { items: { type: "list<text>" } } },
  {
    type: "ai.prompt",
    inputs: { text: { type: "text" } },
    outputs: { text: { type: "text" } },
    config: z.object({
      prompt: z.string().min(1),
      temperature: z.number().min(0).max(2).default(1),
    }),
  },
  {
    type: "ai.prompt",
    version: 3,
    inputs: { text: { type: "text" } },
    outputs: { text: { type: "text" } },
  },
  {
    type: "logic.foreach",
    inputs: { list: { type: "list<any>", required: true } },
    outputs: { results: { type: "list<any>" } },
    body: {
      outputs: { item: { type: "any" }, index: { type: "json" } },
      inputs: { result: { type: "any", required: true } },
    },
    config: z.object({ concurrency: z.number().int().min(1).default(1) }),
  },
  {
    type: "logic.merge",
    inputs: { in: { type: "any", multiple: true } },
    outputs: { out: { type: "any" } },
  },
  {
    type: "file.save",
    inputs: { content: { type: "any", required: true } },
    outputs: { file: { type: "file" } },
  },
  { type: "video.download", outputs: { video: { type: "video" } } },
  {
    type: "audio.transcribe",
    inputs: { audio: { type: "audio", required: true } },
    outputs: { subtitles: { type: "subtitles" } },
    resources: ["gpu"],
  },
];

export function fakeRegistry(types: FakeType[] = FAKE_TYPES): NodeRegistry {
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
