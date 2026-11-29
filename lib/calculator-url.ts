/*
 * Shareable calculator URLs: the calculator's field values travel in
 * the query string, so a link reproduces the exact numbers on screen.
 * These helpers are pure — no router, no window — so Vitest can test
 * them directly. The page owns the reading and writing; this module
 * only decides which values are valid and how they are encoded.
 */

/** Field keys, in the order they appear in the URL. */
export const CALCULATOR_PARAM_KEYS = [
  'dailyActiveUsers',
  'requestsPerUserPerDay',
  'peakMultiplier',
  'avgPayloadKb',
  'readWriteRatio',
  'storagePerUserMb',
  'retentionDays',
  'serverCapacityRps',
] as const;

export type CalculatorParamKey = (typeof CALCULATOR_PARAM_KEYS)[number];

/**
 * Read field values from a query string. Only values that parse as
 * finite numbers are kept; anything else (a word, an empty value, a
 * missing key) is ignored so the caller keeps its default. The raw
 * string is kept, not the parsed number, so the input shows exactly
 * what the link carried — including a 0, which the page then flags
 * as an error on the fields that need a value above 0.
 */
export function parseCalculatorParams(
  search: URLSearchParams,
): Partial<Record<CalculatorParamKey, string>> {
  const values: Partial<Record<CalculatorParamKey, string>> = {};
  for (const key of CALCULATOR_PARAM_KEYS) {
    const raw = search.get(key);
    if (raw === null || raw.trim() === '') continue;
    if (!Number.isFinite(Number(raw))) continue;
    values[key] = raw;
  }
  return values;
}

/** Encode every field value into a query string, in key order. */
export function buildCalculatorSearch(
  values: Record<CalculatorParamKey, string>,
): string {
  const search = new URLSearchParams();
  for (const key of CALCULATOR_PARAM_KEYS) {
    search.set(key, values[key]);
  }
  return search.toString();
}
