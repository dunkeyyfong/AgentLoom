import { describe, expect, it } from "vitest";
import { sseData } from "../src/sse.js";

async function all<T>(it: AsyncIterable<T>): Promise<T[]> {
  const out: T[] = [];
  for await (const x of it) out.push(x);
  return out;
}

describe("sseData", () => {
  it("splits SSE events across chunks, joins multi-line data, skips comments", async () => {
    const encoder = new TextEncoder();
    const parts = [": hello\r\n", "data: one\n\nda", "ta: two\ndata: lines\n\n", "data: last"];
    const body = new ReadableStream<Uint8Array>({
      start(c) {
        for (const p of parts) c.enqueue(encoder.encode(p));
        c.close();
      },
    });
    expect(await all(sseData(body))).toEqual(["one", "two\nlines", "last"]);
  });
});
