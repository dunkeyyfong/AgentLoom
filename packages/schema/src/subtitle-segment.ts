import { z } from "zod";

const Ms = z.number().int().nonnegative();

/** One subtitle line, times in milliseconds. `endMs` must not be before `startMs`. */
export const SubtitleSegment = z
  .strictObject({
    id: z.string().min(1),
    startMs: Ms,
    endMs: Ms,
    speaker: z.string().optional(),
    text: z.string(),
    translation: z.string().optional(),
    words: z.array(z.strictObject({ w: z.string(), s: Ms, e: Ms })).optional(),
  })
  .refine((seg) => seg.endMs >= seg.startMs, {
    message: "endMs must be >= startMs",
    path: ["endMs"],
  });
export type SubtitleSegment = z.infer<typeof SubtitleSegment>;
