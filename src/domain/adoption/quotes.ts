/**
 * Pure domain module for Quotation Intelligence (§6.08, FR-073, FR-074).
 * - 10-year nominal CAPEX + O&M normalisation (no financing/warranty monetisation)
 * - Missing scope flagging (missing values remain null, never silently 0)
 * - PPA energy purchase obligation normalisation
 * - Capacity & scope mismatch detection
 * - Explicit user-triggered P-QUOTE-B assumed-1%-O&M sensitivity lookup
 */
import type { Quote, QuoteComparisonRow, QuoteSensitivityResult } from '@/contracts/p04';

export const QUOTE_NORMALISATION_HORIZON_YEARS = 10;

/** Compute 10-year nominal CAPEX + O&M for CAPEX quotes; returns null if CAPEX or O&M is missing. */
export function computeTenYearNominalCapexPlusOm(quote: Pick<Quote, 'modelType' | 'capexRm' | 'includedOmYears' | 'annualOmAfterIncludedRm'>): number | null {
  if (quote.modelType !== 'CAPEX') return null;
  if (quote.capexRm == null || quote.annualOmAfterIncludedRm == null) return null;
  if (quote.capexRm < 0 || quote.annualOmAfterIncludedRm < 0 || quote.includedOmYears < 0) return null;
  const billableOmYears = Math.max(0, QUOTE_NORMALISATION_HORIZON_YEARS - quote.includedOmYears);
  return Math.round((quote.capexRm + billableOmYears * quote.annualOmAfterIncludedRm) * 100) / 100;
}

/**
 * Normalise 10-year PPA energy purchase obligation so PPA quotes are never
 * ranked solely by headline RM/kWh rate (§6.08).
 */
export function computeTenYearPpaObligation(quote: Pick<Quote, 'modelType' | 'ppaRateRmPerKwh' | 'ppaEscalatorPct' | 'ppaMinimumPurchaseKwh' | 'estimatedYieldKwhPerYr' | 'contractDurationYears'>): number | null {
  if (quote.modelType !== 'PPA') return null;
  const rate = quote.ppaRateRmPerKwh;
  const annualKwh = quote.ppaMinimumPurchaseKwh ?? quote.estimatedYieldKwhPerYr;
  if (rate == null || annualKwh == null || rate < 0 || annualKwh <= 0) return null;
  const years = Math.min(QUOTE_NORMALISATION_HORIZON_YEARS, quote.contractDurationYears ?? QUOTE_NORMALISATION_HORIZON_YEARS);
  const escalator = (quote.ppaEscalatorPct ?? 0) / 100;
  let total = 0;
  for (let y = 0; y < years; y += 1) {
    total += annualKwh * rate * Math.pow(1 + escalator, y);
  }
  return Math.round(total * 100) / 100;
}

/** Identify missing scope fields that prevent apples-to-apples comparison. */
export function detectMissingScopeFields(quote: Quote): string[] {
  const missing: string[] = [];
  if (quote.modelType === 'CAPEX') {
    if (quote.capexRm == null) missing.push('CAPEX price');
    if (quote.annualOmAfterIncludedRm == null) missing.push('Annual O&M after included period');
  } else if (quote.modelType === 'PPA') {
    if (quote.ppaRateRmPerKwh == null) missing.push('PPA tariff rate');
    if (quote.contractDurationYears == null) missing.push('Contract duration');
    if (quote.ppaMinimumPurchaseKwh == null && quote.estimatedYieldKwhPerYr == null) {
      missing.push('Minimum purchase / expected energy volume');
    }
  }
  if (quote.taxesRm == null) missing.push('Tax treatment (SST/duties)');
  if (!quote.paymentSchedule) missing.push('Payment schedule');
  if (!quote.expiryDate) missing.push('Quote validity / expiry date');
  if (quote.performanceWarrantyYears == null) missing.push('Performance warranty');
  return missing;
}

/** Normalise and compare a list of quotes against the target scenario capacity. */
export function compareQuotes(quotes: Quote[], targetCapacityKwp: number): QuoteComparisonRow[] {
  return quotes.map((quote) => {
    const tenYearNominal = computeTenYearNominalCapexPlusOm(quote);
    const tenYearPpa = computeTenYearPpaObligation(quote);
    const missingScopeFields = detectMissingScopeFields(quote);
    const capacityDeltaKwp = Math.round((quote.capacityKwp - targetCapacityKwp) * 100) / 100;
    const capacityMismatch = Math.abs(capacityDeltaKwp) > 0.5;
    const normalisedCapexPerKwpRm =
      quote.capexRm != null && quote.capacityKwp > 0
        ? Math.round((quote.capexRm / quote.capacityKwp) * 100) / 100
        : null;

    const coreMissing =
      quote.modelType === 'CAPEX'
        ? quote.capexRm == null || quote.annualOmAfterIncludedRm == null
        : tenYearPpa == null;

    const comparable = !coreMissing && !capacityMismatch && quote.status !== 'MISSING_SCOPE';
    const canRankCheapest = comparable;

    const warnings: string[] = [];
    if (capacityMismatch) {
      warnings.push(
        `Capacity mismatch: quote is ${quote.capacityKwp} kWp vs scenario target ${targetCapacityKwp} kWp (${capacityDeltaKwp > 0 ? '+' : ''}${capacityDeltaKwp} kWp). Review before comparison.`,
      );
    }
    if (quote.modelType === 'CAPEX' && quote.annualOmAfterIncludedRm == null) {
      warnings.push('Missing O&M scope — cannot be ranked as cheapest total lifecycle option until O&M is clarified or an explicit sensitivity assumption is modelled.');
    }
    if (quote.exclusions.length > 0) {
      warnings.push(`Exclusions noted: ${quote.exclusions.join('; ')}`);
    }
    if (quote.modelType === 'PPA') {
      warnings.push('PPA ranked on 10-year normalised energy purchase obligation, not headline RM/kWh rate alone.');
    }

    return {
      quote: { ...quote, tenYearNominalCapexPlusOmRm: tenYearNominal },
      normalisedCapexPerKwpRm,
      tenYearNominalCapexPlusOmRm: tenYearNominal,
      tenYearPpaObligationRm: tenYearPpa,
      capacityMismatch,
      capacityDeltaKwp,
      missingScopeFields,
      comparable,
      canRankCheapest,
      warnings,
    };
  });
}

/** Return the lowest 10-year nominal CAPEX+O&M quote among comparable CAPEX quotes only. */
export function findLowestComparableQuote(rows: QuoteComparisonRow[]): QuoteComparisonRow | null {
  const comparable = rows.filter((r) => r.canRankCheapest && r.tenYearNominalCapexPlusOmRm != null);
  if (comparable.length === 0) return null;
  return comparable.reduce((best, curr) =>
    (curr.tenYearNominalCapexPlusOmRm ?? Infinity) < (best.tenYearNominalCapexPlusOmRm ?? Infinity) ? curr : best,
  );
}

/**
 * Explicit user-triggered sensitivity for QUOTE-B assuming 1% CAPEX/yr O&M.
 * Reads the canonical P-QUOTE-B financial result from fixture data; never
 * overwrites an approved scenario baseline (FR-074).
 */
export interface CanonicalFinancialRow {
  id: string;
  systemCapexRm: number;
  upfrontRm: number;
  monthlyDebtRm: number;
  annualNetRm: number;
  npvRm: number;
  paybackYears: number;
  irRPercent: number;
  annualCashflows: number[];
}

export function lookupQuoteBSensitivity(
  financialResults: CanonicalFinancialRow[],
  quote: Quote,
): QuoteSensitivityResult | null {
  const row = financialResults.find((r) => r.id === 'P-QUOTE-B');
  if (!row) return null;
  const assumedAnnualOmPct = 1;
  const assumedAnnualOmRm = Math.round(((quote.capexRm ?? row.systemCapexRm) * assumedAnnualOmPct) / 100);
  return {
    scenarioId: 'P-QUOTE-B',
    quoteId: quote.id,
    assumedAnnualOmPct,
    assumedAnnualOmRm,
    systemCapexRm: row.systemCapexRm,
    upfrontRm: row.upfrontRm,
    monthlyDebtRm: row.monthlyDebtRm,
    annualNetRm: row.annualNetRm,
    npvRm: row.npvRm,
    paybackYears: row.paybackYears,
    irRPercent: row.irRPercent,
    annualCashflows: [...row.annualCashflows],
    disclaimer:
      'Explicit user-triggered sensitivity (P-QUOTE-B) assuming 1% CAPEX/yr O&M (RM 5,500/yr) on QUOTE-B. Applies to draft economics only; approved baseline remains unchanged until confirmed.',
  };
}
