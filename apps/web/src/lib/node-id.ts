/**
 * New node id (§7.5): the action of the type (`ai.prompt` → `prompt`), made unique with `_2`, `_3`…
 * and kept within `^[a-z][a-z0-9_]*$`.
 */
export function uniqueNodeId(type: string, taken: Iterable<string>): string {
  const used = new Set(taken);
  const action = (type.split("@")[0] ?? "").split(".").at(-1) ?? "";
  let base = action.toLowerCase().replace(/[^a-z0-9_]/g, "_");
  if (!/^[a-z]/.test(base)) base = `step_${base}`.replace(/_+$/, "");
  if (!used.has(base)) return base;
  for (let i = 2; ; i++) if (!used.has(`${base}_${i}`)) return `${base}_${i}`;
}
