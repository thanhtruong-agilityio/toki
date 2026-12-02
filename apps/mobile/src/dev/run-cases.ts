// Runs the cases of intl-cases.ts and compares them with the expected results
// (TOKI-151, R7 to R11). It imports only @toki/shared, @toki/i18n and the case
// file, so the same code runs under Node (to write the expected file) and on
// Hermes (to compare with it).
import { formatNumber } from "@toki/i18n";
import {
  atLocalTime,
  formatDate,
  formatDateTime,
  formatDay,
  formatTime,
  isValidTimeZone,
  quickTimeChoices,
  utcOffsetMinutes,
  validateDateNotPast,
  validateDateTime,
  zonedParts,
} from "@toki/shared";
import { INTL_CASES, type CaseFunction, type IntlCase } from "./intl-cases";

/** A result as it is stored and compared. */
export type CaseResult =
  | { value: unknown }
  | { undefined: true }
  | { negativeZero: true }
  | { error: string };

type AnyFunction = (...args: never[]) => unknown;

const FUNCTIONS: Record<CaseFunction, AnyFunction> = {
  formatTime,
  formatDate,
  formatDay,
  formatDateTime,
  zonedParts,
  utcOffsetMinutes,
  atLocalTime,
  isValidTimeZone,
  validateDateTime,
  validateDateNotPast,
  quickTimeChoices,
  formatNumber,
  // The sign only: engines may differ in the size of a negative number.
  collatorCompare: ((a: string, b: string) =>
    Math.sign(
      new Intl.Collator("vi", { sensitivity: "accent" }).compare(a, b),
    )) as AnyFunction,
};

/** Runs one case and returns its tagged result. */
export function runCase(c: IntlCase): CaseResult {
  try {
    const result = (FUNCTIONS[c.fn] as (...args: unknown[]) => unknown)(
      ...c.args,
    );
    if (result === undefined) return { undefined: true };
    if (Object.is(result, -0)) return { negativeZero: true };
    return { value: result };
  } catch (error) {
    return {
      error: error instanceof Error ? error.message : String(error),
    };
  }
}

/** The result of every case, by id. */
export function runAllCases(): Record<string, CaseResult> {
  const results: Record<string, CaseResult> = {};
  for (const c of INTL_CASES) results[c.id] = runCase(c);
  return results;
}

/** Two results match when their JSON texts are equal. */
export function sameResult(a: CaseResult, b: CaseResult): boolean {
  return JSON.stringify(a) === JSON.stringify(b);
}

export interface Difference {
  id: string;
  expected: CaseResult | null;
  actual: CaseResult;
  recordOnly: boolean;
}

/**
 * Compares the actual results with the expected ones. A case id missing from
 * the expected file is a difference, never a match.
 */
export function compareCases(
  expected: Record<string, unknown>,
  actual: Record<string, CaseResult>,
): { total: number; differences: Difference[] } {
  const differences: Difference[] = [];
  for (const c of INTL_CASES) {
    const want = expected[c.id] as CaseResult | undefined;
    const got = actual[c.id] as CaseResult;
    if (want === undefined || !sameResult(want, got)) {
      differences.push({
        id: c.id,
        expected: want ?? null,
        actual: got,
        recordOnly: c.recordOnly === true,
      });
    }
  }
  return { total: INTL_CASES.length, differences };
}

/** The record-only cases (R6) and their results, apart from the rest. */
export function recordOnlyResults(
  actual: Record<string, CaseResult>,
): Record<string, CaseResult> {
  const out: Record<string, CaseResult> = {};
  for (const c of INTL_CASES) {
    if (c.recordOnly) out[c.id] = actual[c.id] as CaseResult;
  }
  return out;
}
