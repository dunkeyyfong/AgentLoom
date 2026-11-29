import type { JsonValue } from "@agentloom/schema";

/** Node output cache (execution-engine §4, table `cache`). */
export interface CacheStore {
  /** Cached outputs for `key`, or undefined; a hit updates `last_hit_at`. */
  get(key: string): Promise<{ output: Record<string, JsonValue> } | undefined>;
  /** Stores (or replaces) the outputs for `key`. */
  put(key: string, nodeType: string, output: Record<string, JsonValue>): Promise<void>;
}
