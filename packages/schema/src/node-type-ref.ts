import { z } from "zod";

/** `group.action` — node type name without version, e.g. `audio.transcribe`. */
export const NODE_TYPE_NAME_PATTERN = /^[a-z][a-z0-9_]*\.[a-z][a-z0-9_]*$/;
/** `group.action@N`, N >= 1 (ADR-0008). */
export const NODE_TYPE_REF_PATTERN = /^[a-z][a-z0-9_]*\.[a-z][a-z0-9_]*@[1-9][0-9]*$/;

export const NodeTypeName = z
  .string()
  .regex(NODE_TYPE_NAME_PATTERN, "Expected 'group.action', e.g. 'audio.transcribe'")
  .pipe(z.templateLiteral([z.string(), ".", z.string()]));
export type NodeTypeName = z.infer<typeof NodeTypeName>;

export const NodeTypeRef = z
  .string()
  .regex(NODE_TYPE_REF_PATTERN, "Expected 'group.action@N', e.g. 'ai.translate@1'")
  .pipe(z.templateLiteral([z.string(), ".", z.string(), "@", z.number()]));
export type NodeTypeRef = z.infer<typeof NodeTypeRef>;

export function parseNodeTypeRef(ref: NodeTypeRef): {
  name: NodeTypeName;
  group: string;
  action: string;
  version: number;
} {
  const at = ref.lastIndexOf("@");
  const name = NodeTypeName.parse(ref.slice(0, at));
  const dot = name.indexOf(".");
  return {
    name,
    group: name.slice(0, dot),
    action: name.slice(dot + 1),
    version: Number(ref.slice(at + 1)),
  };
}

export function formatNodeTypeRef(name: NodeTypeName, version: number): NodeTypeRef {
  return NodeTypeRef.parse(`${name}@${version}`);
}
