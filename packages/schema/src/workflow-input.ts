import { z } from "zod";
import { I18nText } from "./i18n-text.js";
import { IoKey } from "./identifiers.js";
import { JsonValue } from "./json-value.js";
import { PortType } from "./port-type.js";

/** A value the caller provides when starting a run (Studio form, API body, MCP tool argument). */
export const WorkflowInput = z.strictObject({
  key: IoKey,
  type: PortType,
  label: I18nText.optional(),
  description: I18nText.optional(),
  /** Treated as `true` when absent. */
  required: z.boolean().optional(),
  default: JsonValue.optional(),
  enum: z.array(JsonValue).min(1).optional(),
});
export type WorkflowInput = z.infer<typeof WorkflowInput>;
