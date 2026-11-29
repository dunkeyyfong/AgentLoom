import { describe, expect, it } from "vitest";
import { sleep, systemClock } from "../src/clock.js";
import { FakeClock } from "./fixtures/runtime.js";

describe("clock", () => {
  it("systemClock tells the time and runs timers", async () => {
    expect(Math.abs(systemClock.now() - Date.now())).toBeLessThan(1000);
    await sleep(systemClock, 1);
    let fired = false;
    systemClock.clearTimeout(systemClock.setTimeout(() => (fired = true), 1));
    await sleep(systemClock, 5);
    expect(fired).toBe(false);
  });

  it("sleep rejects with the abort reason, before or during the wait", async () => {
    const clock = new FakeClock();
    const already = new AbortController();
    already.abort("stop");
    await expect(sleep(clock, 10, already.signal)).rejects.toBe("stop");
    const later = new AbortController();
    const waiting = sleep(clock, 10, later.signal);
    later.abort("later");
    await expect(waiting).rejects.toBe("later");
    expect(clock.pending()).toBe(0);
  });
});
