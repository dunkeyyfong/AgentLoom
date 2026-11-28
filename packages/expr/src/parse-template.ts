import { AgentLoomError } from "@agentloom/schema";
import {
  EXPR_ROOTS,
  type Expression,
  type ExprRoot,
  type FilterCall,
  type Literal,
  type LiteralRef,
  type PathRef,
  type Span,
  type Template,
  type TemplateSegment,
} from "./ast.js";
import { exprError } from "./expr-error.js";
import {
  FILTER_NAMES,
  type FilterArgType,
  type FilterName,
  getFilter,
  isFilterName,
} from "./filters.js";
import { lexExpression, type Token } from "./lexer.js";
import { validateRef } from "./validate-ref.js";

export type ParseTemplateResult =
  | { ok: true; template: Template }
  | { ok: false; error: AgentLoomError };

const ROOTS: ReadonlySet<string> = new Set(EXPR_ROOTS);
const KEYWORDS: Readonly<Record<string, Literal>> = { true: true, false: false, null: null };

function describe(tok: Token): string {
  switch (tok.type) {
    case "close":
      return '"}}"';
    case "ident":
      return `"${tok.value}"`;
    case "number":
      return tok.raw;
    case "string":
      return "a string";
    case "punct":
      return `"${tok.value}"`;
  }
}

function argMatches(type: FilterArgType, value: Literal): boolean {
  return type === "any" || typeof value === type;
}

/** Recursive-descent parser over the tokens of one `{{ … }}`. */
class ExpressionParser {
  private pos = 0;

  constructor(
    private readonly source: string,
    private readonly tokens: readonly Token[],
  ) {}

  private peek(): Token {
    // The lexer always ends the list with a `close` token.
    return this.tokens[this.pos] ?? (this.tokens[this.tokens.length - 1] as Token);
  }

  private next(): Token {
    const tok = this.peek();
    this.pos++;
    return tok;
  }

  private fail(message: string, span: Span, hint?: string): never {
    throw exprError("EXPR_SYNTAX", message, this.source, span, hint);
  }

  private isPunct(value: string): boolean {
    const tok = this.peek();
    return tok.type === "punct" && tok.value === value;
  }

  private expectPunct(value: string): Token {
    const tok = this.next();
    if (tok.type !== "punct" || tok.value !== value) {
      this.fail(`Expected "${value}" but found ${describe(tok)}`, tok.span);
    }
    return tok;
  }

  parse(span: Span): Expression {
    const head = this.parseHead();
    const filters: FilterCall[] = [];
    while (this.isPunct("|")) {
      this.next();
      filters.push(this.parseFilter());
    }
    const tok = this.next();
    if (tok.type !== "close") this.fail(`Unexpected ${describe(tok)}`, tok.span);
    return { head, filters, span };
  }

  private parseLiteral(): LiteralRef | undefined {
    const tok = this.peek();
    if (tok.type === "string" || tok.type === "number") {
      this.next();
      return { kind: "literal", value: tok.value, span: tok.span };
    }
    if (tok.type === "ident" && Object.hasOwn(KEYWORDS, tok.value)) {
      this.next();
      return { kind: "literal", value: KEYWORDS[tok.value] ?? null, span: tok.span };
    }
    return undefined;
  }

  private parseHead(): PathRef | LiteralRef {
    const literal = this.parseLiteral();
    if (literal) return literal;
    const tok = this.next();
    if (tok.type !== "ident") {
      this.fail(`Expected a variable such as inputs.topic but found ${describe(tok)}`, tok.span);
    }
    if (!ROOTS.has(tok.value)) {
      throw exprError(
        "EXPR_UNKNOWN_REF",
        `Unknown variable "${tok.value}". Use one of: ${EXPR_ROOTS.join(", ")}`,
        this.source,
        tok.span,
      );
    }
    const segments: (string | number)[] = [];
    let end = tok.span.end;
    for (;;) {
      if (this.isPunct(".")) {
        this.next();
        const name = this.next();
        if (name.type !== "ident") {
          this.fail(
            `Expected a field name after "." but found ${describe(name)}`,
            name.span,
            name.type === "number" ? `Use [${name.raw}] for list items.` : undefined,
          );
        }
        segments.push(name.value);
        end = name.span.end;
      } else if (this.isPunct("[")) {
        this.next();
        const key = this.next();
        if (key.type === "string") segments.push(key.value);
        else if (key.type === "number" && Number.isSafeInteger(key.value) && key.value >= 0) {
          segments.push(key.value);
        } else {
          this.fail(
            `Expected a list index or "key" inside [ ] but found ${describe(key)}`,
            key.span,
          );
        }
        end = this.expectPunct("]").span.end;
      } else {
        break;
      }
    }
    const ref: PathRef = {
      kind: "path",
      root: tok.value as ExprRoot,
      segments,
      span: { start: tok.span.start, end },
    };
    validateRef(ref, this.source);
    return ref;
  }

  private parseFilter(): FilterCall {
    const tok = this.next();
    if (tok.type !== "ident")
      this.fail(`Expected a filter name but found ${describe(tok)}`, tok.span);
    if (!isFilterName(tok.value)) {
      this.fail(`Unknown filter "${tok.value}"`, tok.span, `Filters: ${FILTER_NAMES.join(", ")}`);
    }
    const name = tok.value;
    const args: Literal[] = [];
    let end = tok.span.end;
    if (this.isPunct("(")) {
      this.next();
      if (!this.isPunct(")")) {
        for (;;) {
          const lit = this.parseLiteral();
          if (!lit) {
            const bad = this.peek();
            this.fail(
              `Filter arguments must be text in quotes, numbers, true, false or null; found ${describe(bad)}`,
              bad.span,
            );
          }
          args.push(lit.value);
          if (!this.isPunct(",")) break;
          this.next();
        }
      }
      end = this.expectPunct(")").span.end;
    }
    const span = { start: tok.span.start, end };
    this.checkArgs(name, args, span);
    return { name, args, span };
  }

  private checkArgs(name: FilterName, args: Literal[], span: Span): void {
    const spec = getFilter(name);
    const max = spec.rest === undefined ? spec.params.length : Number.POSITIVE_INFINITY;
    if (args.length < spec.required || args.length > max) {
      const expected =
        spec.required === max
          ? `${spec.required}`
          : max === Number.POSITIVE_INFINITY
            ? `at least ${spec.required}`
            : `${spec.required} to ${max}`;
      this.fail(`Filter "${name}" takes ${expected} argument(s), got ${args.length}`, span);
    }
    args.forEach((value, i) => {
      const type = spec.params[i] ?? spec.rest ?? "any";
      if (!argMatches(type, value)) {
        this.fail(`Argument ${i + 1} of "${name}" must be a ${type}`, span);
      }
    });
  }
}

/**
 * Parses a template string (`"Hello {{ inputs.name | upper }}"`). Never throws: returns
 * `EXPR_SYNTAX` / `EXPR_UNKNOWN_REF` with `details.offset/line/column/length`.
 */
export function parseTemplate(source: string): ParseTemplateResult {
  try {
    const segments: TemplateSegment[] = [];
    let pos = 0;
    for (;;) {
      const open = source.indexOf("{{", pos);
      if (open === -1) break;
      if (open > pos) {
        segments.push({
          kind: "text",
          value: source.slice(pos, open),
          span: { start: pos, end: open },
        });
      }
      const { tokens, end } = lexExpression(source, open);
      const span = { start: open, end };
      const expr = new ExpressionParser(source, tokens).parse(span);
      segments.push({ kind: "expr", expr, span });
      pos = end;
    }
    if (pos < source.length) {
      segments.push({
        kind: "text",
        value: source.slice(pos),
        span: { start: pos, end: source.length },
      });
    }
    return { ok: true, template: { source, segments } };
  } catch (err) {
    if (err instanceof AgentLoomError) return { ok: false, error: err };
    throw err;
  }
}
