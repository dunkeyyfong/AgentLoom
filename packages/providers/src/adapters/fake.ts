import {
  AgentLoomError,
  type ModelProvider,
  type ProviderEvent,
  type ProviderRequest,
  TEXT_ONLY_CAPABILITIES,
} from "@agentloom/schema";

/** A scripted model: events to stream, or an error to throw (tests, E2E). */
export type FakeScript = (req: ProviderRequest) => ProviderEvent[];

/**
 * `fake:echo` answers with the last user message; `fake:<name>` runs `scripts[name]`
 * (providers.md §1, tests and E2E only).
 */
export function createFakeProvider(scripts: Record<string, FakeScript> = {}): ModelProvider {
  const echo: FakeScript = (req) => {
    const last = [...req.messages].reverse().find((m) => m.role === "user");
    const text =
      typeof last?.content === "string"
        ? last.content
        : (last?.content ?? []).flatMap((p) => (p.type === "text" ? [p.text] : [])).join("");
    return [
      { type: "text-delta", text },
      { type: "usage", inTokens: text.length, outTokens: text.length, costUsd: 0 },
      { type: "done", output: text },
    ];
  };
  const models: Record<string, FakeScript> = { echo, ...scripts };
  return {
    id: "fake",
    kind: "fake",
    displayName: { en: "Fake (tests)", vi: "Giả lập (kiểm thử)", ja: "フェイク（テスト用）" },
    billing: "free",
    listModels: async () =>
      Object.keys(models).map((id) => ({ id, name: id, caps: TEXT_ONLY_CAPABILITIES })),
    capabilities: () => TEXT_ONLY_CAPABILITIES,
    async *run(req, signal) {
      if (signal.aborted) throw signal.reason;
      const script = models[req.model];
      if (!script) {
        throw new AgentLoomError({
          code: "PROVIDER_UNAVAILABLE",
          message: `fake: no model '${req.model}'`,
          retryable: false,
          details: { providerId: "fake" },
        });
      }
      for (const event of script(req)) {
        if (signal.aborted) throw signal.reason;
        yield event;
      }
    },
    healthCheck: async () => ({ ok: true, latencyMs: 0 }),
  };
}
