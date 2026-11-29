import type { ConfigFieldUi, LocalizedText, PortSpec, PortType } from "@agentloom/schema";

/** Shape of each node's `i18n.json` (vi / en / ja for every user-visible string). */
export interface NodeI18n {
  title: LocalizedText;
  description: LocalizedText;
  fields: Record<string, ConfigFieldUi>;
  inputs?: Record<string, LocalizedText>;
  outputs?: Record<string, LocalizedText>;
  examples: LocalizedText;
}

/** Port specs with labels from the node's i18n file. */
export function ports(
  labels: Record<string, LocalizedText> | undefined,
  types: Record<string, PortType | (Omit<PortSpec, "label"> & { type: PortType })>,
): Record<string, PortSpec> {
  const out: Record<string, PortSpec> = {};
  for (const [name, t] of Object.entries(types)) {
    const spec = typeof t === "string" ? { type: t } : t;
    const label = labels?.[name];
    out[name] = label ? { ...spec, label } : spec;
  }
  return out;
}

/** Plain text of any value an input port carries (for prompts). */
export function textOf(value: unknown): string {
  if (value === undefined || value === null) return "";
  if (typeof value === "string") return value;
  return JSON.stringify(value, null, 2);
}
