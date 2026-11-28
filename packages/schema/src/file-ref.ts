import { z } from "zod";

/** Reference to an artifact on disk; what `image|audio|video|subtitles|file` ports carry. */
export const FileRef = z.strictObject({
  kind: z.literal("file"),
  id: z.string().min(1),
  path: z.string().min(1),
  mime: z.string().regex(/^[\w.+-]+\/[\w.+-]+$/, "Expected a MIME type like 'audio/wav'"),
  bytes: z.number().int().nonnegative(),
  sha256: z.string().regex(/^[a-f0-9]{64}$/, "Expected a lowercase hex sha256"),
  meta: z
    .strictObject({
      durationMs: z.number().nonnegative().optional(),
      width: z.number().int().positive().optional(),
      height: z.number().int().positive().optional(),
      sampleRate: z.number().int().positive().optional(),
    })
    .optional(),
});
export type FileRef = z.infer<typeof FileRef>;
