import { formatDate } from "./format-date.js";
import type { Literal } from "./literal.js";
import type { RenderOptions } from "./render-options.js";
import { safeJson, stringifyValue } from "./stringify-value.js";

export type FilterArgType = "string" | "number" | "any";

export interface FilterSpec {
  /** Types of positional arguments; the first `required` are mandatory. */
  params: readonly FilterArgType[];
  required: number;
  /** Type of extra arguments after `params` (variadic), if allowed. */
  rest?: FilterArgType;
  /** Never throws: coerces input instead. */
  apply(input: unknown, args: readonly Literal[], opts: RenderOptions): unknown;
}

function isPlainObject(v: unknown): v is Record<string, unknown> {
  return typeof v === "object" && v !== null && !Array.isArray(v) && !(v instanceof Date);
}

const str = stringifyValue;

/** Filters from workflow-schema §4. Semantics are documented there ("Details"). */
export const FILTERS = {
  json: {
    params: ["number"],
    required: 0,
    apply: (input, [indent]) =>
      safeJson(
        input === undefined ? null : input,
        typeof indent === "number" ? indent : undefined,
      ) ?? "",
  },
  trim: { params: [], required: 0, apply: (input) => str(input).trim() },
  upper: { params: [], required: 0, apply: (input) => str(input).toUpperCase() },
  lower: { params: [], required: 0, apply: (input) => str(input).toLowerCase() },
  truncate: {
    params: ["number"],
    required: 1,
    apply: (input, [n]) => {
      const max = Math.max(0, Math.floor(typeof n === "number" ? n : 0));
      return Array.from(str(input)).slice(0, max).join("");
    },
  },
  join: {
    params: ["string"],
    required: 0,
    apply: (input, [sep]) =>
      Array.isArray(input) ? input.map(str).join(typeof sep === "string" ? sep : ", ") : str(input),
  },
  default: {
    params: ["any"],
    required: 1,
    apply: (input, [fallback]) =>
      input === undefined || input === null || input === "" ? fallback : input,
  },
  length: {
    params: [],
    required: 0,
    apply: (input) => {
      if (typeof input === "string") return Array.from(input).length;
      if (Array.isArray(input)) return input.length;
      if (isPlainObject(input)) return Object.keys(input).length;
      return 0;
    },
  },
  date: {
    params: ["string"],
    required: 0,
    apply: (input, [fmt], opts) =>
      formatDate(input, typeof fmt === "string" ? fmt : undefined, opts.timeZone ?? "UTC"),
  },
  first: {
    params: [],
    required: 0,
    apply: (input) => {
      if (Array.isArray(input)) return input[0];
      if (typeof input === "string") return Array.from(input)[0];
      return undefined;
    },
  },
  last: {
    params: [],
    required: 0,
    apply: (input) => {
      if (Array.isArray(input)) return input[input.length - 1];
      if (typeof input === "string") return Array.from(input).at(-1);
      return undefined;
    },
  },
  pick: {
    params: ["string"],
    required: 1,
    rest: "string",
    apply: (input, keys) => {
      if (!isPlainObject(input)) return undefined;
      // fromEntries defines own properties, so a "__proto__" key cannot change the prototype.
      return Object.fromEntries(
        keys
          .filter((k): k is string => typeof k === "string" && Object.hasOwn(input, k))
          .map((k) => [k, input[k]]),
      );
    },
  },
} as const satisfies Record<string, FilterSpec>;

export type FilterName = keyof typeof FILTERS;
export const FILTER_NAMES = Object.keys(FILTERS) as FilterName[];

export function isFilterName(name: string): name is FilterName {
  return Object.hasOwn(FILTERS, name);
}

export function getFilter(name: FilterName): FilterSpec {
  return FILTERS[name];
}
