/**
 * Bill summaries for evidence review (FR-011, FR-021 input side).
 * Unknown values stay null; they are never converted to zero (NFR-015).
 */
export interface BillLike {
  id: string;
  period: string;
  importKwh: number | null;
  maximumDemandKw: number | null;
  totalRm: number | null;
}

export interface BillSummary {
  count: number;
  annualImportKwh: number | null;
  annualTotalRm: number | null;
  meanMaximumDemandKw: number | null;
  peakMaximumDemandKw: number | null;
  latest: BillLike | null;
  missingFields: string[];
}

function sumOrNull(values: (number | null)[]): number | null {
  if (values.some((v) => v === null)) return null;
  return values.reduce<number>((s, v) => s + (v as number), 0);
}

export function summariseBills(bills: readonly BillLike[]): BillSummary {
  if (bills.length === 0) {
    return {
      count: 0,
      annualImportKwh: null,
      annualTotalRm: null,
      meanMaximumDemandKw: null,
      peakMaximumDemandKw: null,
      latest: null,
      missingFields: [],
    };
  }
  const sorted = [...bills].sort((a, b) => a.period.localeCompare(b.period));
  const md = sorted.map((b) => b.maximumDemandKw);
  const knownMd = md.filter((v): v is number => v !== null);
  const missingFields: string[] = [];
  for (const b of sorted) {
    if (b.importKwh === null) missingFields.push(`${b.id}.importKwh`);
    if (b.maximumDemandKw === null) missingFields.push(`${b.id}.maximumDemandKw`);
    if (b.totalRm === null) missingFields.push(`${b.id}.totalRm`);
  }
  // Annual totals only for a complete 12-month set.
  const complete = sorted.length === 12;
  const mdSum = sumOrNull(md);
  return {
    count: sorted.length,
    annualImportKwh: complete ? sumOrNull(sorted.map((b) => b.importKwh)) : null,
    annualTotalRm: complete ? sumOrNull(sorted.map((b) => b.totalRm)) : null,
    meanMaximumDemandKw: mdSum === null ? null : mdSum / sorted.length,
    peakMaximumDemandKw: knownMd.length ? Math.max(...knownMd) : null,
    latest: sorted[sorted.length - 1],
    missingFields,
  };
}

/** Replace one bill's fields with user corrections, preserving the rest. */
export function applyBillCorrections<T extends BillLike>(bills: readonly T[], billId: string, corrections: Partial<BillLike>): T[] {
  return bills.map((b) => (b.id === billId ? { ...b, ...corrections } : b));
}
