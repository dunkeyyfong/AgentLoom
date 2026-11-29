const KEY_PATTERNS = [/sk-[A-Za-z0-9_-]{8,}/g, /Bearer\s+[A-Za-z0-9._~+/-]+=*/gi];

/**
 * Replaces known secret values (≥ 4 chars) and common key formats (`sk-…`, `Bearer …`) with
 * `••••` (security.md §1). Shared by providers, the engine and the server.
 */
export function maskSecrets(text: string, secrets: readonly string[]): string {
  let out = text;
  for (const s of secrets) if (s.length >= 4) out = out.split(s).join("••••");
  for (const re of KEY_PATTERNS) out = out.replace(re, "••••");
  return out;
}

/** `••••abcd`: what the UI may show of a saved secret (last 4 characters). */
export function secretHint(value: string): string {
  return value.length >= 8 ? `••••${value.slice(-4)}` : "••••";
}
