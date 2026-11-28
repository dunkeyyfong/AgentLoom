import type { ModelRef } from "@agentloom/schema";

export interface CompileOptions {
  /** `workflow_versions.version` being compiled; 0 = draft (default). */
  version?: number;
  /** Names from `config.yaml: exposedEnv`; `{{ env.NAME }}` must be one of them. */
  exposedEnv?: readonly string[];
  /** Model used by nodes with `provider.ref: "default"` when the workflow has no `defaults.model`. */
  defaultModel?: ModelRef;
  /** Resource slots a model adds (e.g. `claude-cli:*` → `cli.claude`); from the provider layer. */
  providerResources?: (ref: ModelRef) => readonly string[];
}
