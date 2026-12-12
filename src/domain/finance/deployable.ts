/**
 * Canonical §6 formula, used by the assessment finance step as an input
 * sanity check. P02 owns the finance engine; this pure function lives in the
 * shared domain so no page re-implements it.
 *   deployable = min(budget, max(0, cash - reserve))
 * Returns null when any input is unknown (never treats unknown as zero).
 */
export function deployableCapitalRm(cash: number | null, reserve: number | null, budget: number | null): number | null {
  if (cash === null || reserve === null || budget === null) return null;
  return Math.min(budget, Math.max(0, cash - reserve));
}
