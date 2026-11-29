import { FileRef } from "./file-ref.js";
import { JsonValue } from "./json-value.js";
import { isListPortType, type PortType, portItemType } from "./port-type.js";
import { SubtitleSegment } from "./subtitle-segment.js";

function matchesItem(value: unknown, type: PortType): boolean {
  switch (type) {
    case "any":
      return true;
    case "text":
      return typeof value === "string";
    case "json":
      return JsonValue.safeParse(value).success;
    case "subtitles":
      // A subtitle file, or the segments themselves (subtitles ↔ json, workflow-schema §3).
      return FileRef.safeParse(value).success || SubtitleSegment.array().safeParse(value).success;
    default:
      // image | audio | video | file
      return FileRef.safeParse(value).success;
  }
}

/**
 * Whether a run-time value fits a port type. The engine uses it on `runtimeCheck` edges
 * (ADR-0009) and for workflow inputs: `list<T>` needs an array whose items all fit `T`.
 */
export function matchesPortType(value: unknown, type: PortType): boolean {
  if (!isListPortType(type)) return matchesItem(value, type);
  const item = portItemType(type);
  return Array.isArray(value) && value.every((v) => matchesItem(v, item));
}
