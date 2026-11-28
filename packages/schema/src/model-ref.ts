import { z } from "zod";

/** `providerId:model` — provider id is kebab-case; the model part may itself contain ':' (`ollama:qwen3:14b`). */
export const MODEL_REF_PATTERN = /^[a-z0-9][a-z0-9-]*:\S+$/;

export const ModelRef = z
  .string()
  .regex(
    MODEL_REF_PATTERN,
    "Expected 'providerId:model', e.g. 'openrouter:google/gemini-2.5-flash'",
  )
  .pipe(z.templateLiteral([z.string(), ":", z.string()]));
export type ModelRef = z.infer<typeof ModelRef>;

export function parseModelRef(ref: ModelRef): { providerId: string; model: string } {
  const i = ref.indexOf(":");
  return { providerId: ref.slice(0, i), model: ref.slice(i + 1) };
}
