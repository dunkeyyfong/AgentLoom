import { describe, expect, it } from "vitest";
import { parseCli } from "../src/parse-cli.js";

describe("parseCli", () => {
  it("parses start with options", () => {
    expect(parseCli(["start"])).toEqual({ kind: "start" });
    expect(parseCli(["start", "--port", "5000", "--host=0.0.0.0", "--data-dir", "/data"])).toEqual({
      kind: "start",
      port: "5000",
      host: "0.0.0.0",
      dataDir: "/data",
    });
  });

  it("shows help and version", () => {
    expect(parseCli([])).toEqual({ kind: "help" });
    expect(parseCli(["--help"])).toEqual({ kind: "help" });
    expect(parseCli(["start", "-h"])).toEqual({ kind: "help" });
    expect(parseCli(["-v"])).toEqual({ kind: "version" });
  });

  it("names the milestone of planned commands", () => {
    expect(parseCli(["mcp"])).toEqual({ kind: "planned", name: "mcp", milestone: "M2-10" });
    expect(parseCli(["engines", "install", "x"])).toMatchObject({
      kind: "planned",
      milestone: "M3-02",
    });
  });

  it("reports unknown commands and options without throwing", () => {
    expect(parseCli(["launch"])).toEqual({ kind: "error", message: 'Unknown command "launch"' });
    expect(parseCli(["start", "--bogus"])).toMatchObject({ kind: "error" });
    expect(parseCli(["start", "extra"])).toMatchObject({ kind: "error" });
    expect(parseCli(["start", "--port"])).toMatchObject({ kind: "error" });
  });
});
