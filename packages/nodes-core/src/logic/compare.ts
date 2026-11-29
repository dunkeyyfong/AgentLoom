/** Operators of the If node, compared on text (numbers when both sides are numbers). */
export const OPERATORS = [
  "equals",
  "not_equals",
  "contains",
  "not_contains",
  "is_empty",
  "is_not_empty",
  "greater_than",
  "less_than",
] as const;
export type Operator = (typeof OPERATORS)[number];

export function asText(v: unknown): string {
  if (v === undefined || v === null) return "";
  return typeof v === "string" ? v : JSON.stringify(v);
}

function isEmpty(v: unknown): boolean {
  if (v === undefined || v === null) return true;
  if (typeof v === "string") return v.trim() === "";
  if (Array.isArray(v)) return v.length === 0;
  if (typeof v === "object") return Object.keys(v).length === 0;
  return false;
}

export function compare(left: unknown, op: Operator, right: string, ignoreCase: boolean): boolean {
  const norm = (s: string) => (ignoreCase ? s.toLocaleLowerCase() : s).trim();
  const l = norm(asText(left));
  const r = norm(right);
  const ln = Number(l);
  const rn = Number(r);
  const numeric = l !== "" && r !== "" && Number.isFinite(ln) && Number.isFinite(rn);
  switch (op) {
    case "equals":
      return numeric ? ln === rn : l === r;
    case "not_equals":
      return numeric ? ln !== rn : l !== r;
    case "contains":
      return l.includes(r);
    case "not_contains":
      return !l.includes(r);
    case "is_empty":
      return isEmpty(left);
    case "is_not_empty":
      return !isEmpty(left);
    case "greater_than":
      return numeric ? ln > rn : l > r;
    case "less_than":
      return numeric ? ln < rn : l < r;
  }
}
