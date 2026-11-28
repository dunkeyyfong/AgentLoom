import { z } from "zod";

/** Canvas coordinates. Also the tie-break for plan order (x, then y). */
export const Position = z.strictObject({ x: z.number(), y: z.number() });
export type Position = z.infer<typeof Position>;
