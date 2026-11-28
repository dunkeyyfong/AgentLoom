const TOKEN_RE = /YYYY|MM|DD|HH|mm|ss|SSS/g;

function toDate(value: unknown): Date | undefined {
  let d: Date;
  if (value instanceof Date) d = new Date(value.getTime());
  else if (typeof value === "number") d = new Date(value);
  else if (typeof value === "string" && value.trim() !== "") d = new Date(value);
  else return undefined;
  return Number.isNaN(d.getTime()) ? undefined : d;
}

/**
 * `date` filter. Accepts a `Date`, epoch milliseconds or a date string. Without `fmt` returns ISO 8601
 * (UTC). Tokens: `YYYY MM DD HH mm ss SSS`, rendered in `timeZone`. Invalid input or zone → `""`.
 */
export function formatDate(value: unknown, fmt: string | undefined, timeZone: string): string {
  const d = toDate(value);
  if (d === undefined) return "";
  if (fmt === undefined) return d.toISOString();
  let parts: Intl.DateTimeFormatPart[];
  try {
    parts = new Intl.DateTimeFormat("en-US", {
      timeZone,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
      hourCycle: "h23",
    }).formatToParts(d);
  } catch {
    return "";
  }
  const get = (type: Intl.DateTimeFormatPartTypes): string =>
    parts.find((p) => p.type === type)?.value ?? "";
  const values: Readonly<Record<string, string>> = {
    YYYY: get("year").padStart(4, "0"),
    MM: get("month"),
    DD: get("day"),
    HH: get("hour"),
    mm: get("minute"),
    ss: get("second"),
    SSS: String(d.getUTCMilliseconds()).padStart(3, "0"),
  };
  return fmt.replace(TOKEN_RE, (t) => values[t] ?? t);
}
