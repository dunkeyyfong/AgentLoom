import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { extractRefs } from "../src/extract-refs.js";
import { parseTemplate } from "../src/parse-template.js";
import { renderTemplate } from "../src/render-template.js";
import { stringifyValue } from "../src/stringify-value.js";

/** Escapes a string for a double-quoted literal inside `{{ }}`. */
function quote(s: string): string {
  return `"${s.replace(/\\/g, "\\\\").replace(/"/g, '\\"').replace(/\n/g, "\\n").replace(/\t/g, "\\t")}"`;
}

const identifier = fc.stringMatching(/^[a-z][a-z0-9_]{0,8}$/);
const anyText = fc.string({ unit: "binary", maxLength: 60 });
/** Fragments that exercise the parser far more than random characters do. */
const templateish = fc
  .array(
    fc.oneof(
      fc.constantFrom("{{", "}}", "{", "}", " ", "|", ".", "[", "]", "(", ")", ",", '"', "'", "\\"),
      fc.constantFrom("inputs", "nodes", "output", "vars", "item", "index", "run", "env", "id"),
      fc.constantFrom("upper", "truncate", "default", "pick", "date", "0", "-1", "1.5", "true"),
      anyText,
    ),
    { maxLength: 30 },
  )
  .map((parts) => parts.join(""));

/** Builds a value where `path` leads to `leaf`, with decoy siblings. */
function nest(path: readonly (string | number)[], leaf: unknown): unknown {
  let value = leaf;
  for (const seg of [...path].reverse()) {
    if (typeof seg === "number") {
      const arr: unknown[] = Array.from({ length: seg + 1 }, () => "decoy");
      arr[seg] = value;
      value = arr;
    } else {
      value = Object.fromEntries([
        ["decoy", 1],
        [seg, value],
      ]);
    }
  }
  return value;
}

describe("expr properties", () => {
  it("parseTemplate never throws", () => {
    fc.assert(
      fc.property(fc.oneof(anyText, templateish), (s) => {
        const r = parseTemplate(s);
        expect(typeof r.ok).toBe("boolean");
        if (!r.ok) expect(["EXPR_SYNTAX", "EXPR_UNKNOWN_REF"]).toContain(r.error.code);
      }),
      { numRuns: 2000 },
    );
  });

  it("text without {{ renders to itself", () => {
    fc.assert(
      fc.property(
        anyText.filter((s) => !s.includes("{{")),
        (s) => {
          expect(renderTemplate(s, {})).toBe(s);
        },
      ),
    );
  });

  it("a quoted string literal round-trips", () => {
    fc.assert(
      fc.property(anyText, (s) => {
        expect(renderTemplate(`{{ ${quote(s)} }}`, {})).toBe(s);
      }),
    );
  });

  it("a single path expression returns the value at that path", () => {
    const segment = fc.oneof(
      fc.nat({ max: 4 }),
      anyText.filter((k) => k !== "__proto__"),
    );
    fc.assert(
      fc.property(
        identifier,
        fc.array(segment, { maxLength: 5 }),
        fc.jsonValue(),
        (key, path, leaf) => {
          const source = `{{ inputs.${key}${path
            .map((seg) => (typeof seg === "number" ? `[${seg}]` : `[${quote(seg)}]`))
            .join("")} }}`;
          const inputs = Object.fromEntries([[key, nest(path, leaf)]]);
          expect(renderTemplate(source, { inputs })).toEqual(leaf);
        },
      ),
    );
  });

  it("mixed text is the concatenation of its parts, and every expression is a ref", () => {
    const text = fc.string({ unit: "binary", maxLength: 20 }).filter((s) => !s.includes("{"));
    const part = fc.oneof(
      text.map((value) => ({ kind: "text" as const, value })),
      fc
        .tuple(identifier, fc.oneof(anyText, fc.integer(), fc.boolean(), fc.constant(null)))
        .map(([key, value]) => ({ kind: "expr" as const, key, value })),
    );
    fc.assert(
      fc.property(fc.array(part, { maxLength: 8 }), (parts) => {
        const inputs: Record<string, unknown> = {};
        let source = "";
        let expected = "";
        let exprCount = 0;
        parts.forEach((p, i) => {
          if (p.kind === "text") {
            source += p.value;
            expected += p.value;
          } else {
            const key = `${p.key}_${i}`;
            inputs[key] = p.value;
            source += `{{ inputs.${key} }}`;
            expected += stringifyValue(p.value);
            exprCount++;
          }
        });
        const visible = parts.filter((p) => p.kind === "expr" || p.value !== "");
        const only = visible.length === 1 ? visible[0] : undefined;
        const rendered = renderTemplate(source, { inputs });
        if (only?.kind === "expr") expect(rendered).toEqual(only.value);
        else expect(rendered).toBe(expected);
        expect(extractRefs(source)).toHaveLength(exprCount);
      }),
    );
  });

  it("prototype keys never leak inherited values", () => {
    const protoKey = fc.constantFrom(
      "__proto__",
      "constructor",
      "prototype",
      "toString",
      "hasOwnProperty",
      "valueOf",
      "length",
    );
    const container = fc.constantFrom<unknown>({}, [], "text", 5, Object.create(null));
    fc.assert(
      fc.property(protoKey, container, (k, c) => {
        expect(renderTemplate(`{{ inputs.a[${quote(k)}] }}`, { inputs: { a: c } })).toBeUndefined();
        expect(renderTemplate(`{{ vars[${quote(k)}] }}`, { vars: {} })).toBeUndefined();
      }),
    );
  });

  it("parses large templates in linear time", () => {
    const source = "Tóm tắt {{ nodes.fetch.output.text | trim | truncate(100) }} rồi dịch. ".repeat(
      3000,
    );
    expect(source.length).toBeGreaterThan(200_000);
    const t0 = performance.now();
    const r = parseTemplate(source);
    const elapsed = performance.now() - t0;
    expect(r.ok && r.template.segments.length).toBe(6001);
    expect(elapsed).toBeLessThan(2000);
  });
});
