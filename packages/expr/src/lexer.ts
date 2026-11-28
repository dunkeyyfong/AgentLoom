import type { Span } from "./ast.js";
import { exprError } from "./expr-error.js";

export type Token =
  | { type: "ident"; value: string; span: Span }
  | { type: "number"; value: number; raw: string; span: Span }
  | { type: "string"; value: string; span: Span }
  | { type: "punct"; value: "." | "[" | "]" | "|" | "(" | ")" | ","; span: Span }
  | { type: "close"; span: Span };

const PUNCT = new Set([".", "[", "]", "|", "(", ")", ","]);
const ESCAPES: Readonly<Record<string, string>> = {
  "\\": "\\",
  "'": "'",
  '"': '"',
  n: "\n",
  t: "\t",
};
const UNCLOSED_HINT = 'Close it with "}}". To write a literal "{{", use {{ "{{" }}.';

function isIdentStart(c: string): boolean {
  return (c >= "a" && c <= "z") || (c >= "A" && c <= "Z") || c === "_";
}
function isIdentPart(c: string): boolean {
  return isIdentStart(c) || isDigit(c);
}
function isDigit(c: string): boolean {
  return c >= "0" && c <= "9";
}

/**
 * Tokenizes the inside of one `{{ … }}`. `open` is the offset of the opening `{{`.
 * Stops after the closing `}}` (outside string literals). Single pass, no backtracking.
 */
export function lexExpression(source: string, open: number): { tokens: Token[]; end: number } {
  const tokens: Token[] = [];
  let i = open + 2;
  const n = source.length;
  while (i < n) {
    const c = source.charAt(i);
    if (c === " " || c === "\t" || c === "\n" || c === "\r") {
      i++;
      continue;
    }
    if (c === "}") {
      if (source.charAt(i + 1) === "}") {
        tokens.push({ type: "close", span: { start: i, end: i + 2 } });
        return { tokens, end: i + 2 };
      }
      throw exprError("EXPR_SYNTAX", 'Unexpected "}"', source, { start: i, end: i + 1 });
    }
    if (PUNCT.has(c)) {
      tokens.push({
        type: "punct",
        value: c as "." | "[" | "]" | "|" | "(" | ")" | ",",
        span: { start: i, end: i + 1 },
      });
      i++;
      continue;
    }
    if (isIdentStart(c)) {
      const start = i;
      while (i < n && isIdentPart(source.charAt(i))) i++;
      tokens.push({ type: "ident", value: source.slice(start, i), span: { start, end: i } });
      continue;
    }
    if (isDigit(c) || (c === "-" && isDigit(source.charAt(i + 1)))) {
      const start = i;
      i++;
      while (i < n && isDigit(source.charAt(i))) i++;
      if (source.charAt(i) === "." && isDigit(source.charAt(i + 1))) {
        i++;
        while (i < n && isDigit(source.charAt(i))) i++;
      }
      const raw = source.slice(start, i);
      tokens.push({ type: "number", value: Number(raw), raw, span: { start, end: i } });
      continue;
    }
    if (c === '"' || c === "'") {
      const start = i;
      i++;
      let value = "";
      for (;;) {
        if (i >= n) {
          throw exprError("EXPR_SYNTAX", "Unclosed string", source, { start, end: n });
        }
        const ch = source.charAt(i);
        if (ch === c) {
          i++;
          break;
        }
        if (ch === "\\") {
          const esc = ESCAPES[source.charAt(i + 1)];
          if (esc === undefined) {
            throw exprError("EXPR_SYNTAX", "Unknown escape in string", source, {
              start: i,
              end: i + 2,
            });
          }
          value += esc;
          i += 2;
          continue;
        }
        value += ch;
        i++;
      }
      tokens.push({ type: "string", value, span: { start, end: i } });
      continue;
    }
    throw exprError("EXPR_SYNTAX", `Unexpected character "${c}"`, source, {
      start: i,
      end: i + 1,
    });
  }
  throw exprError(
    "EXPR_SYNTAX",
    'Unclosed "{{"',
    source,
    { start: open, end: open + 2 },
    UNCLOSED_HINT,
  );
}
