import { describe, expect, it } from "vitest";
import type { Expression } from "../src/ast.js";
import { parseTemplate } from "../src/parse-template.js";

function parseOne(source: string): Expression {
  const r = parseTemplate(source);
  if (!r.ok) throw new Error(`unexpected error: ${r.error.message}`);
  const seg = r.template.segments.find((s) => s.kind === "expr");
  if (seg?.kind !== "expr") throw new Error("no expression");
  return seg.expr;
}

function parseError(source: string) {
  const r = parseTemplate(source);
  if (r.ok) throw new Error(`expected an error for ${source}`);
  return r.error;
}

describe("parseTemplate — valid", () => {
  it.each([
    ["{{ inputs.topic }}", "inputs", ["topic"]],
    ["{{vars.tone}}", "vars", ["tone"]],
    ['{{ vars["key with space"] }}', "vars", ["key with space"]],
    ["{{ nodes.fetch.output.text }}", "nodes", ["fetch", "output", "text"]],
    ["{{ nodes.asr.output.segments[0].text }}", "nodes", ["asr", "output", "segments", 0, "text"]],
    ["{{ item }}", "item", []],
    ["{{ item.title }}", "item", ["title"]],
    ["{{ index }}", "index", []],
    ["{{ run.id }}", "run", ["id"]],
    ["{{ run.startedAt }}", "run", ["startedAt"]],
    ["{{ env.OPENAI_BASE_URL }}", "env", ["OPENAI_BASE_URL"]],
  ])("%s", (source, root, segments) => {
    const { head } = parseOne(source);
    expect(head).toMatchObject({ kind: "path", root, segments });
  });

  it("splits text and expressions with spans", () => {
    const r = parseTemplate("Hi {{ inputs.name }}!");
    expect(r.ok && r.template.segments).toEqual([
      { kind: "text", value: "Hi ", span: { start: 0, end: 3 } },
      expect.objectContaining({ kind: "expr", span: { start: 3, end: 20 } }),
      { kind: "text", value: "!", span: { start: 20, end: 21 } },
    ]);
  });

  it("parses an empty string and plain text", () => {
    expect(parseTemplate("")).toEqual({ ok: true, template: { source: "", segments: [] } });
    const r = parseTemplate("no braces } here {");
    expect(r.ok && r.template.segments).toHaveLength(1);
  });

  it("parses filter chains with literal arguments", () => {
    const expr = parseOne(
      `{{ inputs.text | trim | truncate(100) | default("n/a") | pick('a', "b") }}`,
    );
    expect(expr.filters.map((f) => [f.name, f.args])).toEqual([
      ["trim", []],
      ["truncate", [100]],
      ["default", ["n/a"]],
      ["pick", ["a", "b"]],
    ]);
  });

  it("accepts literal heads, keywords and negative/decimal numbers", () => {
    expect(parseOne('{{ "{{" }}').head).toMatchObject({ kind: "literal", value: "{{" });
    expect(parseOne("{{ true }}").head).toMatchObject({ value: true });
    expect(parseOne("{{ null | default(-1.5) }}").filters[0]?.args).toEqual([-1.5]);
    expect(parseOne("{{ inputs.x | default(false) }}").filters[0]?.args).toEqual([false]);
  });

  it("decodes string escapes and allows }} inside strings", () => {
    expect(parseOne(String.raw`{{ "a\"b\\c\nd\te'" }}`).head).toMatchObject({
      value: "a\"b\\c\nd\te'",
    });
    expect(parseOne(String.raw`{{ 'it\'s }}' }}`).head).toMatchObject({ value: "it's }}" });
  });

  it("allows newlines inside the braces and empty filter parens", () => {
    expect(parseOne("{{\n  inputs.a\n  | upper()\n}}").filters[0]?.name).toBe("upper");
  });
});

describe("parseTemplate — errors", () => {
  it("unclosed {{ points at the braces with a hint", () => {
    const err = parseError("line1\nab {{ inputs.x");
    expect(err.code).toBe("EXPR_SYNTAX");
    expect(err.details).toEqual({ offset: 9, line: 2, column: 4, length: 2 });
    expect(err.hint).toContain('{{ "{{" }}');
  });

  it.each([
    ["{{ }}", "EXPR_SYNTAX"],
    ["{{ inputs.x } }}", "EXPR_SYNTAX"],
    ["{{ inputs.x @ }}", "EXPR_SYNTAX"],
    ["{{ inputs.x inputs.y }}", "EXPR_SYNTAX"],
    ["{{ inputs.0 }}", "EXPR_SYNTAX"],
    ["{{ inputs.items[-1] }}", "EXPR_SYNTAX"],
    ["{{ inputs.items[1.5] }}", "EXPR_SYNTAX"],
    ["{{ inputs[x] }}", "EXPR_SYNTAX"],
    ["{{ inputs.items[0 }}", "EXPR_SYNTAX"],
    ['{{ "abc }}', "EXPR_SYNTAX"],
    [String.raw`{{ "\q" }}`, "EXPR_SYNTAX"],
    ["{{ inputs.x | }}", "EXPR_SYNTAX"],
    ["{{ inputs.x | shout }}", "EXPR_SYNTAX"],
    ["{{ inputs.x | truncate }}", "EXPR_SYNTAX"],
    ["{{ inputs.x | truncate(1, 2) }}", "EXPR_SYNTAX"],
    ['{{ inputs.x | truncate("5") }}', "EXPR_SYNTAX"],
    ["{{ inputs.x | join(inputs.y) }}", "EXPR_SYNTAX"],
    ["{{ inputs.x | default(1 }}", "EXPR_SYNTAX"],
    ["{{ inputs.x | pick() }}", "EXPR_SYNTAX"],
    ["{{ inputs.x | pick('a', 2) }}", "EXPR_SYNTAX"],
    ["{{{ inputs.x }}", "EXPR_SYNTAX"],
    ["{{ secrets.key }}", "EXPR_UNKNOWN_REF"],
    ["{{ inputs }}", "EXPR_UNKNOWN_REF"],
    ["{{ inputs.Topic }}", "EXPR_UNKNOWN_REF"],
    ["{{ vars }}", "EXPR_UNKNOWN_REF"],
    ["{{ nodes.fetch }}", "EXPR_UNKNOWN_REF"],
    ["{{ nodes.fetch.text }}", "EXPR_UNKNOWN_REF"],
    ["{{ nodes.fetch.output }}", "EXPR_UNKNOWN_REF"],
    ["{{ nodes.Fetch.output.text }}", "EXPR_UNKNOWN_REF"],
    ["{{ index.x }}", "EXPR_UNKNOWN_REF"],
    ["{{ run.token }}", "EXPR_UNKNOWN_REF"],
    ["{{ run }}", "EXPR_UNKNOWN_REF"],
    ["{{ env.home }}", "EXPR_UNKNOWN_REF"],
    ["{{ env.HOME.x }}", "EXPR_UNKNOWN_REF"],
  ])("%s → %s", (source, code) => {
    expect(parseError(source).code).toBe(code);
  });

  it("names the filter list for unknown filters and suggests [n] after a dot", () => {
    expect(parseError("{{ inputs.x | shout }}").hint).toContain("truncate");
    expect(parseError("{{ inputs.items.0 }}").hint).toBe("Use [0] for list items.");
  });

  it("reports the arity range", () => {
    expect(parseError("{{ inputs.x | json(1, 2) }}").message).toContain("0 to 1");
    expect(parseError("{{ inputs.x | truncate }}").message).toContain("takes 1");
    expect(parseError("{{ inputs.x | pick }}").message).toContain("at least 1");
  });

  it("underlines the whole path for unknown refs", () => {
    const err = parseError("ab {{ nodes.fetch.text }}");
    expect(err.details).toMatchObject({ offset: 6, length: 16 });
  });
});
