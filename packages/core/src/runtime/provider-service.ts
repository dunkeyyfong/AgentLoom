import { type SqliteDatabase, sqliteSchema as t } from "@agentloom/db";
import type { SecretStore } from "@agentloom/engine";
import {
  createAnthropicProvider,
  createFakeProvider,
  createGeminiProvider,
  createOpenAiCompatibleProvider,
  findPreset,
  PROVIDER_PRESETS,
} from "@agentloom/providers";
import {
  AgentLoomError,
  type HealthResult,
  type ModelInfo,
  type ModelProvider,
  type ModelProviderResolver,
  type ProviderBilling,
  type ProviderKind,
  parseModelRef,
} from "@agentloom/schema";
import { eq } from "drizzle-orm";
import { z } from "zod";

/** Which adapter a saved provider uses. */
export const ProviderAdapter = z.enum(["openai-compatible", "anthropic", "gemini"]);
export type ProviderAdapter = z.infer<typeof ProviderAdapter>;

/** What Studio sends to add a provider. The key goes to the secret store, never to `providers`. */
export const AddProvider = z.strictObject({
  id: z.string().regex(/^[a-z0-9][a-z0-9-]{0,39}$/, "Use lower-case letters, digits and -"),
  preset: z.string().optional(),
  adapter: ProviderAdapter.optional(),
  baseUrl: z.url().optional(),
  apiKey: z.string().min(1).optional(),
  displayName: z.string().min(1).max(60).optional(),
});
export type AddProvider = z.infer<typeof AddProvider>;

export interface ProviderInfo {
  id: string;
  kind: ProviderKind;
  adapter: ProviderAdapter | "fake";
  displayName: string;
  billing: ProviderBilling;
  baseUrl?: string;
  hasKey: boolean;
  enabled: boolean;
}

const Settings = z.looseObject({
  adapter: ProviderAdapter.default("openai-compatible"),
  displayName: z.string().optional(),
  billing: z.enum(["free", "subscription", "per_token", "on_device"]).optional(),
  preset: z.string().optional(),
});
const ModelsCache = z.object({ at: z.number(), models: z.array(z.unknown()) });

const MODELS_TTL_MS = 24 * 60 * 60 * 1000;
const keyName = (id: string) => `provider.${id}.apiKey`;

export interface ProviderService {
  /** Resolves `provider:model` refs for the engine; follows add/remove without a restart. */
  resolver: ModelProviderResolver;
  list(): Promise<ProviderInfo[]>;
  add(input: AddProvider): Promise<ProviderInfo>;
  remove(id: string): Promise<boolean>;
  models(id: string, opts?: { refresh?: boolean }): Promise<ModelInfo[]>;
  health(id: string): Promise<HealthResult>;
  /** Local servers answering on their preset ports (providers.md §4), 500 ms each. */
  detect(): Promise<{ preset: string; baseUrl: string; models: number }[]>;
  /** Rebuilds adapters from the database (keys from the secret store). */
  reload(): Promise<void>;
}

export interface ProviderServiceOptions {
  /** Adds the `fake` provider (tests and E2E only, providers.md §1). */
  fake?: boolean;
  fetch?: typeof fetch;
  now?: () => number;
}

export function createProviderService(
  database: SqliteDatabase,
  secrets: SecretStore,
  opts: ProviderServiceOptions = {},
): ProviderService {
  const { db } = database;
  const now = opts.now ?? Date.now;
  let instances = new Map<string, ModelProvider>();
  const fake = opts.fake ? createFakeProvider() : undefined;

  const build = (
    row: typeof t.providers.$inferSelect,
    apiKey: string | undefined,
  ): ModelProvider => {
    const s = Settings.parse(row.settingsJson ?? {});
    const common = { ...(opts.fetch ? { fetch: opts.fetch } : {}) };
    if (s.adapter === "anthropic") {
      return createAnthropicProvider({
        apiKey: apiKey ?? "",
        ...(row.baseUrl ? { baseUrl: row.baseUrl } : {}),
        ...common,
      });
    }
    if (s.adapter === "gemini") {
      return createGeminiProvider({
        apiKey: apiKey ?? "",
        ...(row.baseUrl ? { baseUrl: row.baseUrl } : {}),
        ...common,
      });
    }
    return createOpenAiCompatibleProvider({
      id: row.id,
      kind: row.kind as "api" | "gateway" | "local",
      displayName: s.displayName ?? row.id,
      billing: s.billing ?? "per_token",
      baseUrl: row.baseUrl ?? "",
      ...(apiKey ? { apiKey } : {}),
      ...(row.id === "openrouter" ? { headers: { "x-title": "AgentLoom" } } : {}),
      ...common,
    });
  };

  const info = (row: typeof t.providers.$inferSelect, hasKey: boolean): ProviderInfo => {
    const s = Settings.parse(row.settingsJson ?? {});
    return {
      id: row.id,
      kind: row.kind as ProviderKind,
      adapter: s.adapter,
      displayName: s.displayName ?? findPreset(row.id)?.displayName.toString() ?? row.id,
      billing: s.billing ?? "per_token",
      ...(row.baseUrl ? { baseUrl: row.baseUrl } : {}),
      hasKey,
      enabled: row.enabled,
    };
  };

  const get = (id: string) => {
    const row = db.select().from(t.providers).where(eq(t.providers.id, id)).get();
    if (!row)
      throw new AgentLoomError({
        code: "NOT_FOUND",
        message: `Provider '${id}' not found`,
        details: { providerId: id },
      });
    return row;
  };

  const instance = (id: string): ModelProvider => {
    if (id === "fake" && fake) return fake;
    const p = instances.get(id);
    if (!p)
      throw new AgentLoomError({
        code: "NOT_FOUND",
        message: `Provider '${id}' not found`,
        details: { providerId: id },
      });
    return p;
  };

  const service: ProviderService = {
    resolver: {
      resolve(ref) {
        const { providerId, model } = parseModelRef(ref);
        const provider = providerId === "fake" ? fake : instances.get(providerId);
        return provider ? { provider, model } : undefined;
      },
    },
    async list() {
      const rows = db.select().from(t.providers).all();
      const out: ProviderInfo[] = [];
      for (const row of rows)
        out.push(info(row, (await secrets.reveal(keyName(row.id))) !== undefined));
      if (fake)
        out.push({
          id: "fake",
          kind: "fake",
          adapter: "fake",
          displayName: "Fake (tests)",
          billing: "free",
          hasKey: false,
          enabled: true,
        });
      return out;
    },
    async add(input) {
      const preset = input.preset ? findPreset(input.preset) : findPreset(input.id);
      const adapter =
        input.adapter ??
        (input.id === "anthropic"
          ? "anthropic"
          : input.id === "gemini"
            ? "gemini"
            : "openai-compatible");
      const baseUrl =
        input.baseUrl ??
        preset?.baseUrl ??
        (input.id === "openai" ? "https://api.openai.com/v1" : undefined);
      if (adapter === "openai-compatible" && !baseUrl) {
        throw new AgentLoomError({
          code: "INPUT_INVALID",
          message: "A custom provider needs a base URL",
          details: { issues: [{ key: "baseUrl", message: "Required" }] },
        });
      }
      const kind: ProviderKind =
        adapter === "openai-compatible"
          ? (preset?.kind ?? (input.id === "openai" ? "api" : "gateway"))
          : "api";
      const settings = {
        adapter,
        ...(input.displayName
          ? { displayName: input.displayName }
          : preset
            ? { displayName: String(preset.displayName) }
            : {}),
        billing: preset?.billing ?? "per_token",
        ...(preset ? { preset: preset.id } : {}),
      };
      if (input.apiKey)
        await secrets.save({
          name: keyName(input.id),
          providerKind: input.id,
          value: input.apiKey,
        });
      db.insert(t.providers)
        .values({
          id: input.id,
          kind,
          baseUrl: baseUrl ?? null,
          settingsJson: settings,
          enabled: true,
        })
        .onConflictDoUpdate({
          target: t.providers.id,
          set: { kind, baseUrl: baseUrl ?? null, settingsJson: settings, modelsCacheJson: null },
        })
        .run();
      await service.reload();
      return info(
        get(input.id),
        input.apiKey !== undefined || (await secrets.reveal(keyName(input.id))) !== undefined,
      );
    },
    async remove(id) {
      const removed = db.delete(t.providers).where(eq(t.providers.id, id)).run().changes > 0;
      await secrets.remove(keyName(id));
      await service.reload();
      return removed;
    },
    async models(id, o = {}) {
      if (id === "fake" && fake) return fake.listModels();
      const row = get(id);
      const cached = ModelsCache.safeParse(row.modelsCacheJson);
      if (!o.refresh && cached.success && now() - cached.data.at < MODELS_TTL_MS)
        return cached.data.models as ModelInfo[];
      const models = await instance(id).listModels();
      db.update(t.providers)
        .set({ modelsCacheJson: { at: now(), models } as never })
        .where(eq(t.providers.id, id))
        .run();
      return models;
    },
    health: async (id) => instance(id).healthCheck(),
    async detect() {
      const found: { preset: string; baseUrl: string; models: number }[] = [];
      await Promise.all(
        PROVIDER_PRESETS.filter((p) => p.kind === "local" || p.id === "9router").map(async (p) => {
          try {
            const res = await (opts.fetch ?? fetch)(`${p.baseUrl}/models`, {
              signal: AbortSignal.timeout(500),
            });
            if (!res.ok && res.status !== 401) return;
            const body = res.ok ? ((await res.json()) as { data?: unknown[] }) : {};
            found.push({
              preset: p.id,
              baseUrl: p.baseUrl,
              models: Array.isArray(body.data) ? body.data.length : 0,
            });
          } catch {
            // nothing listening there
          }
        }),
      );
      return found.sort((a, b) => a.preset.localeCompare(b.preset));
    },
    async reload() {
      const next = new Map<string, ModelProvider>();
      for (const row of db.select().from(t.providers).all()) {
        if (row.enabled) next.set(row.id, build(row, await secrets.reveal(keyName(row.id))));
      }
      instances = next;
    },
  };
  return service;
}
