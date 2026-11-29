import type { Clock } from "../clock.js";

/**
 * Wakes `events()` readers when a run gets a new event in this process. A version counter per run
 * avoids lost wake-ups between "read events" and "wait"; a poll timeout covers other processes.
 */
export class RunNotifier {
  private readonly versions = new Map<string, number>();
  private readonly waiters = new Map<string, Set<() => void>>();

  constructor(private readonly clock: Clock) {}

  version(runId: string): number {
    return this.versions.get(runId) ?? 0;
  }

  notify(runId: string): void {
    this.versions.set(runId, this.version(runId) + 1);
    for (const wake of this.waiters.get(runId) ?? []) wake();
  }

  /** Resolves on the next event after `seen`, after `pollMs`, or when `signal` aborts. */
  wait(runId: string, seen: number, pollMs: number, signal?: AbortSignal): Promise<void> {
    if (this.version(runId) !== seen || signal?.aborted) return Promise.resolve();
    return new Promise((resolve) => {
      const set = this.waiters.get(runId) ?? new Set();
      this.waiters.set(runId, set);
      const done = () => {
        set.delete(done);
        if (set.size === 0) this.waiters.delete(runId);
        this.clock.clearTimeout(timer);
        signal?.removeEventListener("abort", done);
        resolve();
      };
      const timer = this.clock.setTimeout(done, pollMs);
      set.add(done);
      signal?.addEventListener("abort", done, { once: true });
    });
  }
}
