/**
 * Follows `segments` through plain data. Reads only own properties (`Object.hasOwn`), so prototype
 * keys such as `__proto__` or `constructor` resolve to `undefined`. Arrays take integer indices only.
 */
export function lookupPath(base: unknown, segments: readonly (string | number)[]): unknown {
  let current = base;
  for (const seg of segments) {
    if (current === null || typeof current !== "object") return undefined;
    if (Array.isArray(current)) {
      if (typeof seg !== "number" || seg >= current.length) return undefined;
      current = current[seg];
      continue;
    }
    const key = String(seg);
    if (!Object.hasOwn(current, key)) return undefined;
    current = (current as Record<string, unknown>)[key];
  }
  return current;
}
