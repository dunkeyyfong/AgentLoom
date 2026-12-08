import type { JsonObject, JsonValue } from "@agentloom/schema";

export interface FieldSchema {
  type?: string;
  title?: string;
  description?: string;
  format?: string;
  "x-widget"?: string;
  default?: JsonValue;
  const?: JsonValue;
  enum?: string[];
  properties?: Record<string, FieldSchema>;
  required?: string[];
  items?: FieldSchema;
  oneOf?: FieldSchema[];
  anyOf?: FieldSchema[];
  minLength?: number;
  maxLength?: number;
  pattern?: string;
  minimum?: number;
  maximum?: number;
  multipleOf?: number;
  minItems?: number;
  maxItems?: number;
  uniqueItems?: boolean;
}

export function asObject(value: JsonValue | undefined): JsonObject {
  return value !== null && typeof value === "object" && !Array.isArray(value) ? value : {};
}

export function discriminator(schema: FieldSchema) {
  const options = schema.oneOf ?? schema.anyOf ?? [];
  const key = Object.keys(options[0]?.properties ?? {}).find((name) => {
    const values = options.map((option) => option.properties?.[name]?.const);
    return (
      values.every((value) => typeof value === "string") && new Set(values).size === options.length
    );
  });
  return key ? { key, options } : undefined;
}

export function objectDefaults(schema: FieldSchema): JsonObject {
  return Object.fromEntries(
    Object.entries(schema.properties ?? {}).flatMap(([key, field]) => {
      const value = field.const ?? field.default;
      return value === undefined ? [] : [[key, value]];
    }),
  );
}

export function widgetFor(schema: FieldSchema, key: string, override?: string): string {
  const explicit = override ?? schema["x-widget"];
  if (explicit) return explicit;
  if (discriminator(schema)) return "union";
  if (schema.type === "string") {
    if (["prompt", "system", "instructions"].includes(key)) return "prompt";
    if (schema.enum) return schema.enum.length <= 6 ? "segment" : "select";
    if (schema.format === "uri") return "uri";
    return (schema.maxLength ?? 0) > 200 ? "textarea" : "text";
  }
  if (schema.type === "number" || schema.type === "integer") {
    return schema.minimum !== undefined && schema.maximum !== undefined ? "slider" : "number";
  }
  if (schema.type === "boolean") return "switch";
  if (schema.type === "array" && schema.items?.type === "string") return "tags";
  if (schema.type === "array" && schema.items?.properties) return "rows";
  if (
    schema.properties &&
    ["path", "mime", "kind"].every((name) => name in (schema.properties ?? {}))
  )
    return "file";
  return schema.properties ? "object" : "json";
}

export function fieldError(
  schema: FieldSchema,
  value: JsonValue | undefined,
  required: boolean,
  allowsTemplate: boolean,
): { key: string; limit?: number } | undefined {
  if (value === undefined) return required ? { key: "required" } : undefined;
  if (typeof value === "string") {
    if (allowsTemplate && /\{\{[\s\S]+?\}\}/.test(value)) return undefined;
    if (schema.minLength !== undefined && [...value].length < schema.minLength)
      return { key: "minLength", limit: schema.minLength };
    if (schema.maxLength !== undefined && [...value].length > schema.maxLength)
      return { key: "maxLength", limit: schema.maxLength };
    if (schema.pattern && !new RegExp(schema.pattern, "u").test(value)) return { key: "pattern" };
    if (schema.enum && !schema.enum.includes(value)) return { key: "enum" };
    if (schema.format === "uri" && !URL.canParse(value)) return { key: "uri" };
  }
  if (typeof value === "number") {
    if (schema.type === "integer" && !Number.isInteger(value)) return { key: "integer" };
    if (schema.minimum !== undefined && value < schema.minimum)
      return { key: "minimum", limit: schema.minimum };
    if (schema.maximum !== undefined && value > schema.maximum)
      return { key: "maximum", limit: schema.maximum };
    if (
      schema.multipleOf &&
      Math.abs(value / schema.multipleOf - Math.round(value / schema.multipleOf)) > 1e-8
    )
      return { key: "multipleOf", limit: schema.multipleOf };
  }
  if (Array.isArray(value)) {
    if (schema.minItems !== undefined && value.length < schema.minItems)
      return { key: "minItems", limit: schema.minItems };
    if (schema.maxItems !== undefined && value.length > schema.maxItems)
      return { key: "maxItems", limit: schema.maxItems };
    if (
      schema.uniqueItems &&
      new Set(value.map((item) => JSON.stringify(item))).size !== value.length
    )
      return { key: "uniqueItems" };
  }
  return undefined;
}
