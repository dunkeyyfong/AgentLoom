/** What may leave the store about a secret: never its value (security.md §1). */
export interface SecretSummary {
  id: string;
  /** The `SecretRef` name nodes and MCP servers use, e.g. `OPENROUTER_API_KEY`. */
  name: string;
  /** Who it is for, e.g. "openrouter", "anthropic", "mcp", "generic". */
  providerKind: string;
  /** `••••abcd` (last 4 characters) for the UI. */
  hint: string;
  createdAt: number;
}

/** Encrypted secrets (table `credentials`). Names are unique: saving a name again replaces it. */
export interface SecretStore {
  save(input: { name: string; providerKind: string; value: string }): Promise<SecretSummary>;
  list(): Promise<SecretSummary[]>;
  /** Decrypted value for the engine and adapters only; never send it to a client. */
  reveal(name: string): Promise<string | undefined>;
  remove(name: string): Promise<boolean>;
}
