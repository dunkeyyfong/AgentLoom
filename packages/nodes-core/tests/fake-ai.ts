import { createFakeProvider } from "@agentloom/providers";
import type { ProviderEvent, ProviderRequest } from "@agentloom/schema";

/** A fake model that records requests and answers with `answer(req)`. */
export function fakeAi(answer: (req: ProviderRequest) => string) {
  const requests: ProviderRequest[] = [];
  const provider = createFakeProvider({
    script: (req) => {
      requests.push(req);
      const text = answer(req);
      return [
        { type: "text-delta", text },
        { type: "done", output: text },
      ] as ProviderEvent[];
    },
  });
  return { provider, model: "fake:script" as const, requests };
}
