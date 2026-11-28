import { describe, expect, it } from "vitest";
import { renderJson } from "../src/render-json.js";
import { type ExprScope, renderTemplate } from "../src/render-template.js";
import { stringifyValue } from "../src/stringify-value.js";

const scope: ExprScope = {
  inputs: { name: "Phong", count: 3, tags: ["a", "b"], empty: "", obj: { x: 1, y: 2, z: 3 } },
  vars: { tone: "vui vẻ", "key with space": "ok" },
  nodes: {
    fetch: { output: { text: "  Hello World  ", meta: { status: 200 } } },
    asr: { output: { segments: [{ text: "xin chào" }, { text: "tạm biệt" }] } },
  },
  item: { title: "Video 1" },
  index: 2,
  run: { id: "run_1", startedAt: "2026-11-28T17:30:05.123Z" },
  env: { REGION: "ap" },
};

const r = (source: string, s: ExprScope = scope, timeZone?: string) =>
  renderTemplate(source, s, { timeZone });

describe("renderTemplate", () => {
  it("keeps the value type for a single expression", () => {
    expect(r("{{ inputs.count }}")).toBe(3);
    expect(r("{{ inputs.tags }}")).toEqual(["a", "b"]);
    expect(r("{{ nodes.fetch.output.meta }}")).toEqual({ status: 200 });
    expect(r("{{ index }}")).toBe(2);
    expect(r("{{ inputs.missing }}")).toBeUndefined();
  });

  it("stringifies values in mixed text", () => {
    expect(
      r("Hi {{ inputs.name }}, {{ inputs.count }} {{ inputs.tags }} {{ inputs.missing }}."),
    ).toBe('Hi Phong, 3 ["a","b"] .');
    expect(r(" {{ inputs.count }}")).toBe(" 3");
    expect(r("")).toBe("");
    expect(r("plain")).toBe("plain");
  });

  it("reads every root", () => {
    expect(r('{{ vars["key with space"] }}')).toBe("ok");
    expect(r("{{ nodes.asr.output.segments[1].text }}")).toBe("tạm biệt");
    expect(r("{{ item.title }}")).toBe("Video 1");
    expect(r("{{ run.id }}")).toBe("run_1");
    expect(r("{{ env.REGION }}")).toBe("ap");
    expect(r("{{ inputs.name }}", {})).toBeUndefined();
  });

  it("escapes a literal {{", () => {
    expect(r('Use {{ "{{" }} inputs.x }} to insert')).toBe("Use {{ inputs.x }} to insert");
  });

  it("does not follow prototype keys", () => {
    expect(r("{{ inputs.constructor }}")).toBeUndefined();
    expect(r('{{ vars["__proto__"] }}')).toBeUndefined();
    expect(r('{{ inputs.obj["__proto__"] }}')).toBeUndefined();
    expect(r("{{ inputs.tags.length }}")).toBeUndefined();
    expect(r('{{ inputs.name["0"] }}')).toBeUndefined();
    expect(r("{{ inputs.tags[5] }}")).toBeUndefined();
    expect(r("{{ inputs.name }}", Object.create({ inputs: { name: "x" } }))).toBeUndefined();
  });

  it("throws parse errors for string input", () => {
    expect(() => r("{{ nope }}")).toThrow(expect.objectContaining({ code: "EXPR_UNKNOWN_REF" }));
  });
});

describe("filters", () => {
  it("json", () => {
    expect(r("{{ inputs.obj | json }}")).toBe('{"x":1,"y":2,"z":3}');
    expect(r("{{ inputs.tags | json(2) }}")).toBe('[\n  "a",\n  "b"\n]');
    expect(r("{{ inputs.missing | json }}")).toBe("null");
  });

  it("trim / upper / lower", () => {
    expect(r("{{ nodes.fetch.output.text | trim | upper }}")).toBe("HELLO WORLD");
    expect(r("{{ vars.tone | upper }}")).toBe("VUI VẺ");
    expect(r("{{ inputs.count | lower }}")).toBe("3");
    expect(r("{{ inputs.missing | trim }}")).toBe("");
  });

  it("truncate keeps whole code points", () => {
    expect(r('{{ "xin chào thế giới" | truncate(8) }}')).toBe("xin chào");
    expect(r('{{ "👍🏽ok" | truncate(1) }}')).toBe("👍");
    expect(r('{{ "日本語テキスト" | truncate(3) }}')).toBe("日本語");
    expect(r('{{ "abc" | truncate(-2) }}')).toBe("");
  });

  it("join", () => {
    expect(r("{{ inputs.tags | join }}")).toBe("a, b");
    expect(r('{{ inputs.tags | join(" / ") }}')).toBe("a / b");
    expect(r('{{ inputs.name | join("-") }}')).toBe("Phong");
  });

  it("default replaces undefined, null and empty string only", () => {
    expect(r('{{ inputs.missing | default("x") }}')).toBe("x");
    expect(r('{{ inputs.empty | default("x") }}')).toBe("x");
    expect(r('{{ null | default("x") }}')).toBe("x");
    expect(r('{{ inputs.count | default("x") }}')).toBe(3);
    expect(r("{{ 0 | default(5) }}")).toBe(0);
  });

  it("length", () => {
    expect(r('{{ "chào" | length }}')).toBe(4);
    expect(r("{{ inputs.tags | length }}")).toBe(2);
    expect(r("{{ inputs.obj | length }}")).toBe(3);
    expect(r("{{ inputs.missing | length }}")).toBe(0);
  });

  it("first / last", () => {
    expect(r("{{ inputs.tags | first }}")).toBe("a");
    expect(r("{{ inputs.tags | last }}")).toBe("b");
    expect(r('{{ "chào" | last }}')).toBe("o");
    expect(r('{{ "👍x" | first }}')).toBe("👍");
    expect(r("{{ inputs.count | first }}")).toBeUndefined();
    expect(r("{{ inputs.count | last }}")).toBeUndefined();
  });

  it("pick", () => {
    expect(r("{{ inputs.obj | pick('x', 'z', 'nope') }}")).toEqual({ x: 1, z: 3 });
    expect(r("{{ inputs.tags | pick('a') }}")).toBeUndefined();
    const evil = JSON.parse('{"__proto__": {"polluted": true}, "a": 1}');
    const out = renderTemplate("{{ inputs.o | pick('__proto__', 'a') }}", { inputs: { o: evil } });
    expect(Object.getPrototypeOf(out)).toBe(Object.prototype);
    expect(Object.hasOwn(out as object, "__proto__")).toBe(true);
  });

  it("date", () => {
    expect(r("{{ run.startedAt | date }}")).toBe("2026-11-28T17:30:05.123Z");
    expect(r('{{ run.startedAt | date("YYYY-MM-DD HH:mm:ss.SSS") }}')).toBe(
      "2026-11-28 17:30:05.123",
    );
    expect(r('{{ run.startedAt | date("DD/MM/YYYY HH:mm") }}', scope, "Asia/Ho_Chi_Minh")).toBe(
      "29/11/2026 00:30",
    );
    expect(r('{{ 0 | date("YYYY") }}')).toBe("1970");
    const withDate = { inputs: { d: new Date(Date.UTC(2026, 0, 2, 3, 4, 5)) } };
    expect(renderTemplate('{{ inputs.d | date("YYYY-MM-DD") }}', withDate)).toBe("2026-01-02");
    expect(r('{{ "not a date" | date }}')).toBe("");
    expect(r('{{ "" | date }}')).toBe("");
    expect(r("{{ inputs.tags | date }}")).toBe("");
    expect(r('{{ run.startedAt | date("YYYY") }}', scope, "Not/AZone")).toBe("");
  });
});

describe("stringifyValue", () => {
  it("never throws", () => {
    const cyclic: Record<string, unknown> = {};
    cyclic.self = cyclic;
    expect(stringifyValue(cyclic)).toBe("");
    expect(stringifyValue(10n)).toBe("10");
    expect(stringifyValue(new Date(Number.NaN))).toBe("");
    expect(stringifyValue(new Date(0))).toBe("1970-01-01T00:00:00.000Z");
    expect(stringifyValue(Symbol("x"))).toBe("");
    expect(stringifyValue(false)).toBe("false");
  });
});

describe("renderJson", () => {
  it("renders nested strings and keeps other values", () => {
    const config = {
      server: "fetch",
      args: { url: "{{ inputs.name }}", n: 5, list: ["{{ inputs.count }}", true, null] },
    };
    expect(renderJson(config, scope)).toEqual({
      server: "fetch",
      args: { url: "Phong", n: 5, list: [3, true, null] },
    });
  });

  it("adds the config field to parse errors", () => {
    let caught: unknown;
    try {
      renderJson({ args: { items: ["ok", "{{ bad.x }}"] } }, scope);
    } catch (err) {
      caught = err;
    }
    expect(caught).toMatchObject({
      code: "EXPR_UNKNOWN_REF",
      details: { field: "args.items[1]", offset: 3 },
    });
    expect(() => renderJson("{{ bad }}", scope)).toThrow("(value):");
  });
});
