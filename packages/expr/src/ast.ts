import type { FilterName } from "./filters.js";
import type { Literal } from "./literal.js";

export type { Literal };

/** Offsets into the template source; `end` is exclusive. */
export interface Span {
  start: number;
  end: number;
}

export const EXPR_ROOTS = ["inputs", "vars", "nodes", "item", "index", "run", "env"] as const;
export type ExprRoot = (typeof EXPR_ROOTS)[number];

/** `nodes.fetch.output.text[0]` → root `nodes`, segments `["fetch", "output", "text", 0]`. */
export interface PathRef {
  kind: "path";
  root: ExprRoot;
  segments: readonly (string | number)[];
  span: Span;
}

export interface LiteralRef {
  kind: "literal";
  value: Literal;
  span: Span;
}

export interface FilterCall {
  name: FilterName;
  args: readonly Literal[];
  span: Span;
}

/** One `{{ … }}`. `span` covers the braces. */
export interface Expression {
  head: PathRef | LiteralRef;
  filters: readonly FilterCall[];
  span: Span;
}

export type TemplateSegment =
  | { kind: "text"; value: string; span: Span }
  | { kind: "expr"; expr: Expression; span: Span };

export interface Template {
  source: string;
  segments: readonly TemplateSegment[];
}
