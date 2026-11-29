import { describe, expect, it } from "vitest";
import { NodeDefinitionMeta, nodeTypeRefOf } from "../src/node-definition.js";

/** Metadata of the `audio.normalize` example in plugin-sdk §1. */
const normalize = {
  type: "audio.normalize",
  version: 1,
  title: { vi: "Chuẩn hoá âm lượng", en: "Normalize loudness", ja: "ラウドネス正規化" },
  description: {
    vi: "Đưa audio về cùng mức to nhỏ, hợp với YouTube/TikTok",
    en: "Make loudness consistent",
  },
  category: "audio",
  level: "simple",
  icon: "volume-2",
  inputs: { audio: { type: "audio", required: true } },
  outputs: { audio: { type: "audio" } },
  configSchema: {
    type: "object",
    properties: { lufs: { type: "number", minimum: -30, maximum: -5, default: -14 } },
  },
  configUi: { simple: ["lufs"] },
  resources: [],
  sideEffects: false,
  cacheable: true,
  localOnly: false,
  permissions: { ffmpeg: true },
  suggestNext: ["video.mux_audio@1", "file.save@1"],
  examples: [{ title: { vi: "Video YouTube", en: "YouTube video" }, config: { lufs: -14 } }],
};

describe("NodeDefinitionMeta", () => {
  it("accepts the plugin-sdk example", () => {
    const r = NodeDefinitionMeta.safeParse(normalize);
    expect(r.error?.issues ?? []).toEqual([]);
    expect(nodeTypeRefOf(NodeDefinitionMeta.parse(normalize))).toBe("audio.normalize@1");
  });

  it("accepts full permissions and a lesson link", () => {
    const def = {
      ...normalize,
      lessonUrl: "https://example.org/lessons/1",
      permissions: {
        network: "*",
        fs: "workspace",
        secrets: ["OPENAI_API_KEY"],
        worker: true,
        spawn: ["ffmpeg"],
      },
    };
    expect(NodeDefinitionMeta.safeParse(def).success).toBe(true);
  });

  it.each([
    ["type with version", { type: "audio.normalize@1" }, "type"],
    ["version 0", { version: 0 }, "version"],
    ["title without English", { title: { vi: "Chuẩn hoá" } }, "title.en"],
    ["unknown category", { category: "misc" }, "category"],
    ["no examples", { examples: [] }, "examples"],
    ["bad suggestNext", { suggestNext: ["file.save"] }, "suggestNext.0"],
    ["bad port type", { inputs: { audio: { type: "sound" } } }, "inputs.audio.type"],
    ["bad port name", { outputs: { Audio: { type: "audio" } } }, "outputs.Audio"],
    ["bad permission", { permissions: { fs: "everything" } }, "permissions.fs"],
    ["simple + localOnly", { localOnly: true }, "localOnly"],
  ])("rejects %s", (_name, patch, path) => {
    const r = NodeDefinitionMeta.safeParse({ ...normalize, ...patch });
    expect(r.success).toBe(false);
    expect(r.error?.issues.map((i) => i.path.join("."))).toContain(path);
  });

  it("accepts a container body (ADR-0010)", () => {
    const foreach = {
      ...normalize,
      type: "logic.foreach",
      category: "logic",
      inputs: { list: { type: "list<any>", required: true } },
      outputs: { results: { type: "list<any>" } },
      body: {
        outputs: { item: { type: "any" }, index: { type: "json" } },
        inputs: { result: { type: "any", required: true } },
      },
    };
    expect(NodeDefinitionMeta.safeParse(foreach).error?.issues ?? []).toEqual([]);
  });

  it("rejects body ports named like outer ports", () => {
    const r = NodeDefinitionMeta.safeParse({
      ...normalize,
      body: { outputs: { audio: { type: "any" } }, inputs: { audio: { type: "any" } } },
    });
    expect(r.error?.issues.map((i) => i.path.join("."))).toEqual([
      "body.inputs.audio",
      "body.outputs.audio",
    ]);
  });

  it("accepts per-field UI labels, widgets and option labels", () => {
    const def = {
      ...normalize,
      configUi: {
        simple: ["lufs"],
        fields: {
          lufs: {
            label: { en: "Loudness", vi: "Độ to" },
            help: { en: "Target loudness" },
            widget: "textarea",
            options: { "-14": { en: "YouTube" } },
          },
        },
      },
    };
    expect(NodeDefinitionMeta.safeParse(def).error?.issues ?? []).toEqual([]);
    expect(
      NodeDefinitionMeta.safeParse({ ...def, configUi: { fields: { lufs: { widget: "slider" } } } })
        .success,
    ).toBe(false);
  });

  it("allows localOnly for advanced nodes (CLI agents)", () => {
    expect(
      NodeDefinitionMeta.safeParse({ ...normalize, level: "advanced", localOnly: true }).success,
    ).toBe(true);
  });
});
