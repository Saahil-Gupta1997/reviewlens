import type { Filters } from "./types";

/** A rejected filter. Callers map it to their own error type (HTTP 400 on the server). */
export class FilterError extends Error {}

export function validDate(value: string) {
  return (
    /^\d{4}-\d{2}-\d{2}$/.test(value) &&
    Number.isFinite(Date.parse(value)) &&
    new Date(value).toISOString().slice(0, 10) === value
  );
}

/**
 * Validate untrusted filters. Shared by the Worker API and the static demo's browser
 * adapter so both accept and reject exactly the same input.
 */
export function parseFilters(value: unknown): Filters {
  if (
    value !== undefined &&
    (value === null || typeof value !== "object" || Array.isArray(value))
  )
    throw new FilterError("Filters must be an object.");
  const f = (value || {}) as Record<string, unknown>;
  const result: Record<string, string> = {};
  for (const k of [
    "product",
    "version",
    "region",
    "source",
    "rating",
    "from",
    "to",
    "search",
  ])
    if (typeof f[k] === "string" && f[k]) {
      if (f[k].length > 200) throw new FilterError("Filter is too long.");
      result[k] = f[k];
    }
  if (
    result.rating &&
    !/^(?:[1-5]|negative|positive|unrated)$/.test(result.rating)
  )
    throw new FilterError(
      "Rating filter must be 1–5, negative, positive, or unrated.",
    );
  if (result.from && !validDate(result.from))
    throw new FilterError("Start date must use a valid YYYY-MM-DD date.");
  if (result.to && !validDate(result.to))
    throw new FilterError("End date must use a valid YYYY-MM-DD date.");
  if (result.from && result.to && result.from > result.to)
    throw new FilterError("The start date must be before the end date.");
  return result;
}
