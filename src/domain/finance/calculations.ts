import {
  calculateEnergyBalance,
  calculateTariffSettlement,
  type EnergyBalanceInput,
  type ExportArrangement,
} from '@/domain/energy/calculations';
import { deployableCapitalRm } from '@/domain/finance/deployable';

export type FinancingModel = 'CASH' | 'LOAN' | 'PPA' | 'PROCUREMENT' | 'MIXED';
export type FinanceStatus = 'COMPUTED' | 'INSUFFICIENT_EVIDENCE';

export interface FinanceAssumptions {
  capexRmPerKwp: number;
  annualOmFraction: number;
  annualDegradationFraction: number;
  discountRate: number;
  loanFraction: number;
  loanAnnualRate: number;
  loanMonths: number;
  replacementYear: number | null;
  replacementRmPerKwp: number;
  avoidableRateRmPerKwh: number | null;
  nonAvoidableMonthlyRm: number | null;
  hypotheticalSmpRmPerKwh: number | null;
  verifiedExportRateRmPerKwh?: number | null;
  verifiedCreditEvidenceConfirmed?: boolean;
  ppaRateRmPerKwh: number;
  ppaTermYears: number;
  procurementPremiumRmPerKwh: number;
  procurementAnnualKwh: number;
  procurementTermYears: number;
  procurementRenews: boolean;
  horizonYears: number;
  atapTermYears?: number;
  tariffVersionId?: string;
}

export interface FinanceInput {
  energy: EnergyBalanceInput;
  financingModel: FinancingModel;
  /** Omit to derive from capacity × capex/kWp; use null to preserve an unknown quotation. */
  systemCapexRm?: number | null;
  financingCashRm: number | null;
  operatingReserveRm: number | null;
  approvedEquityBudgetRm: number | null;
  assumptions: FinanceAssumptions;
  /** A hypothetical SMP case is separate from the base case and never implies approval. */
  includeHypotheticalCredits: boolean;
}

export interface FinanceYear {
  year: number;
  potentialGenerationKwh: number | null;
  deliveredGenerationKwh: number | null;
  selfUseKwh: number | null;
  exportKwh: number | null;
  curtailmentKwh: number | null;
  gridImportKwh: number | null;
  avoidedRm: number | null;
  exportCreditRm: number | null;
  baselineBillRm: number | null;
  modelBillRm: number | null;
  omRm: number | null;
  debtServiceRm: number | null;
  ppaPaymentRm: number | null;
  procurementPremiumRm: number;
  replacementRm: number | null;
  netBenefitRm: number | null;
  cumulativeRm: number | null;
  totalSiteCostRm: number | null;
  conditionalProcurementKwh: number;
}

export interface FinanceResult {
  status: FinanceStatus;
  financingModel: FinancingModel;
  systemCapexRm: number | null;
  loanPrincipalRm: number | null;
  upfrontRm: number | null;
  monthlyDebtRm: number | null;
  annualDebtServiceRm: number | null;
  deployableCapitalRm: number | null;
  fundingGapRm: number | null;
  budgetFeasible: boolean | null;
  yearOneNetBenefitRm: number | null;
  npvRm: number | null;
  paybackYears: number | null;
  paybackNotAvailableReason: string | null;
  irrPercent: number | null;
  irrNotAvailableReason: string | null;
  roi25Pct: number | null;
  projectOnlyDscrProxy: number | null;
  annualCashflows: (number | null)[];
  cumulativeCashflowRm: number | null;
  timeline: FinanceYear[];
  limitations: string[];
}

export type FinanceSensitivityLabel = 'CONSERVATIVE' | 'EXPECTED' | 'OPTIMISTIC';

export interface FinanceSensitivityCase {
  label: FinanceSensitivityLabel;
  weatherFactor: number;
  explanation: string;
  result: FinanceResult;
}

function finiteNonNegative(value: number | null | undefined): value is number {
  return value !== null && value !== undefined && Number.isFinite(value) && value >= 0;
}

function assertNonNegative(field: string, value: number | null | undefined): void {
  if (value !== null && value !== undefined && !finiteNonNegative(value)) {
    throw new RangeError(`${field} must be a finite number greater than or equal to zero.`);
  }
}

function validateInput(input: FinanceInput): void {
  const a = input.assumptions;
  for (const [field, value] of Object.entries({
    systemCapexRm: input.systemCapexRm,
    financingCashRm: input.financingCashRm,
    operatingReserveRm: input.operatingReserveRm,
    approvedEquityBudgetRm: input.approvedEquityBudgetRm,
    capexRmPerKwp: a.capexRmPerKwp,
    replacementRmPerKwp: a.replacementRmPerKwp,
    avoidableRateRmPerKwh: a.avoidableRateRmPerKwh,
    nonAvoidableMonthlyRm: a.nonAvoidableMonthlyRm,
    hypotheticalSmpRmPerKwh: a.hypotheticalSmpRmPerKwh,
    verifiedExportRateRmPerKwh: a.verifiedExportRateRmPerKwh,
    ppaRateRmPerKwh: a.ppaRateRmPerKwh,
    procurementPremiumRmPerKwh: a.procurementPremiumRmPerKwh,
    procurementAnnualKwh: a.procurementAnnualKwh,
  })) assertNonNegative(field, value);

  if (!['CASH', 'LOAN', 'PPA', 'PROCUREMENT', 'MIXED'].includes(input.financingModel)) {
    throw new RangeError('financingModel must be CASH, LOAN, PPA, PROCUREMENT or MIXED.');
  }
  if (!Number.isFinite(a.annualOmFraction) || a.annualOmFraction < 0 || a.annualOmFraction > 1) {
    throw new RangeError('annualOmFraction must be finite and within [0, 1].');
  }
  if (!Number.isFinite(a.annualDegradationFraction) || a.annualDegradationFraction < 0 || a.annualDegradationFraction >= 1) {
    throw new RangeError('annualDegradationFraction must be finite and within [0, 1).');
  }
  if (!Number.isFinite(a.discountRate) || a.discountRate < 0) throw new RangeError('discountRate must be finite and non-negative.');
  if (!Number.isFinite(a.loanFraction) || a.loanFraction < 0 || a.loanFraction > 1) {
    throw new RangeError('loanFraction must be finite and within [0, 1].');
  }
  assertNonNegative('loanAnnualRate', a.loanAnnualRate);
  if (!Number.isInteger(a.loanMonths) || a.loanMonths < 1) throw new RangeError('loanMonths must be a positive whole number.');
  if (a.replacementYear !== null && (!Number.isInteger(a.replacementYear) || a.replacementYear < 1)) {
    throw new RangeError('replacementYear must be null or a positive whole number.');
  }
  if (!Number.isInteger(a.ppaTermYears) || a.ppaTermYears < 0) throw new RangeError('ppaTermYears must be a non-negative whole number.');
  if (!Number.isInteger(a.procurementTermYears) || a.procurementTermYears < 0) {
    throw new RangeError('procurementTermYears must be a non-negative whole number.');
  }
  if (!Number.isInteger(a.horizonYears) || a.horizonYears < 1 || a.horizonYears > 100) {
    throw new RangeError('horizonYears must be a whole number from 1 to 100.');
  }
}

/** Validated level-payment loan amount; annualRate is a decimal (5% = 0.05). */
export function calculateLoanPayment(principalRm: number, annualRate: number, months: number): number {
  if (!finiteNonNegative(principalRm)) throw new RangeError('principalRm must be finite and non-negative.');
  if (!finiteNonNegative(annualRate)) throw new RangeError('annualRate must be finite and non-negative.');
  if (!Number.isInteger(months) || months < 1) throw new RangeError('months must be a positive whole number.');
  if (principalRm === 0) return 0;
  const monthlyRate = annualRate / 12;
  if (monthlyRate === 0) return principalRm / months;
  const factor = (1 + monthlyRate) ** months;
  return (principalRm * monthlyRate * factor) / (factor - 1);
}

function npv(cashflows: number[], discountRate: number): number {
  return cashflows.reduce((sum, flow, year) => sum + flow / (1 + discountRate) ** year, 0);
}

function paybackYears(cashflows: number[], upfrontRm: number): number | null {
  if (upfrontRm <= 0) return null;
  let cumulative = cashflows[0];
  for (let i = 1; i < cashflows.length; i += 1) {
    const prior = cumulative;
    cumulative += cashflows[i];
    if (prior < 0 && cumulative >= 0 && cashflows[i] > 0) return (i - 1) + (-prior / cashflows[i]);
  }
  return null;
}

function internalRateOfReturn(cashflows: number[]): { value: number | null; reason: string | null } {
  if (cashflows[0] >= 0) return { value: null, reason: 'No upfront equity investment is present.' };
  const yearly = cashflows.slice(1);
  if (!yearly.some((flow) => flow > 0)) return { value: null, reason: 'Cashflows never produce a positive return.' };
  if (yearly.some((flow) => flow < 0)) return { value: null, reason: 'Annual cashflows are non-conventional; IRR is not reported.' };

  let low = -0.999999;
  let high = 10;
  if (npv(cashflows, low) < 0 || npv(cashflows, high) > 0) {
    return { value: null, reason: 'No unique conventional IRR solution was found in the supported range.' };
  }
  for (let iteration = 0; iteration < 180; iteration += 1) {
    const middle = (low + high) / 2;
    if (npv(cashflows, middle) > 0) low = middle;
    else high = middle;
  }
  return { value: ((low + high) / 2) * 100, reason: null };
}

function isLoanModel(model: FinancingModel): boolean {
  return model === 'LOAN' || model === 'MIXED';
}

function isOwnedSystemModel(model: FinancingModel): boolean {
  return model === 'CASH' || model === 'LOAN' || model === 'MIXED';
}

/**
 * Evaluates one common-horizon cashflow against the shared year-specific
 * energy calculation. Cashflows use equity basis: financed principal is not
 * deducted alongside the full system CAPEX.
 */
export function calculateFinance(input: FinanceInput): FinanceResult {
  validateInput(input);
  const a = input.assumptions;
  const initialCapacity = input.energy.generation.capacityKwp;
  const systemCapexRm = input.systemCapexRm === undefined
    ? initialCapacity === null ? null : initialCapacity * a.capexRmPerKwp
    : input.systemCapexRm;
  const loanPrincipalRm = isLoanModel(input.financingModel)
    ? systemCapexRm === null ? null : systemCapexRm * a.loanFraction
    : 0;
  const equityRm = input.financingModel === 'CASH'
    ? systemCapexRm
    : isLoanModel(input.financingModel)
      ? systemCapexRm === null || loanPrincipalRm === null ? null : systemCapexRm - loanPrincipalRm
      : 0;
  const upfrontRm = equityRm;
  const monthlyDebtRm = isLoanModel(input.financingModel) && loanPrincipalRm !== null
    ? calculateLoanPayment(loanPrincipalRm, a.loanAnnualRate, a.loanMonths)
    : isLoanModel(input.financingModel) ? null : 0;
  const annualDebtServiceRm = monthlyDebtRm === null ? null : monthlyDebtRm * 12;
  const deployable = deployableCapitalRm(input.financingCashRm, input.operatingReserveRm, input.approvedEquityBudgetRm);
  const fundingGapRm = deployable === null || upfrontRm === null ? null : Math.max(0, upfrontRm - deployable);
  const budgetFeasible = upfrontRm === null || deployable === null
    ? null
    : upfrontRm <= deployable;

  const annualCashflows: (number | null)[] = [upfrontRm === null ? null : -upfrontRm];
  const timeline: FinanceYear[] = [];
  let cumulative: number | null = annualCashflows[0];

  for (let year = 1; year <= a.horizonYears; year += 1) {
    const ppaActive = input.financingModel === 'PPA' && year <= a.ppaTermYears;
    const configuredCapacity = ppaActive || input.financingModel !== 'PPA' ? initialCapacity : 0;
    const exportArrangement: ExportArrangement = ppaActive ? 'SELCO' : input.energy.exportArrangement;
    const balance = calculateEnergyBalance({
      ...input.energy,
      yearIndex: year,
      atapTermYears: a.atapTermYears ?? input.energy.atapTermYears,
      exportArrangement,
      generation: {
        ...input.energy.generation,
        capacityKwp: configuredCapacity,
        degradationFraction: a.annualDegradationFraction,
        yearIndex: year,
      },
    });
    const settlement = calculateTariffSettlement(balance, {
      versionId: a.tariffVersionId ?? 'TARIFF-ASSUMPTION',
      avoidableEnergyRateRmPerKwh: a.avoidableRateRmPerKwh,
      nonAvoidableMonthlyRm: a.nonAvoidableMonthlyRm,
      inverterCapacityKwac: input.energy.inverterCapacityKwac,
      hypotheticalSmpRmPerKwh: a.hypotheticalSmpRmPerKwh,
      verifiedExportRateRmPerKwh: a.verifiedExportRateRmPerKwh,
      verifiedCreditEvidenceConfirmed: a.verifiedCreditEvidenceConfirmed,
      creditMode: input.includeHypotheticalCredits ? 'HYPOTHETICAL_SENSITIVITY' : 'BASE',
    });

    const avoidedRm = settlement.annualAvoidedRetailRm;
    const exportCreditRm = settlement.annualExportCreditRm;
    const omRm = ppaActive || !isOwnedSystemModel(input.financingModel)
      ? 0
      : systemCapexRm === null ? null : systemCapexRm * a.annualOmFraction;
    const loanMonthsInYear = Math.max(0, Math.min(12, a.loanMonths - (year - 1) * 12));
    const debtServiceRm = !isLoanModel(input.financingModel)
      ? 0
      : monthlyDebtRm === null ? null : monthlyDebtRm * loanMonthsInYear;
    const ppaPaymentRm = ppaActive
      ? balance.annualSelfUseKwh === null ? null : balance.annualSelfUseKwh * a.ppaRateRmPerKwh
      : 0;
    const procurementActive = (input.financingModel === 'PROCUREMENT' || input.financingModel === 'MIXED') &&
      (year <= a.procurementTermYears || a.procurementRenews);
    const procurementKwh = procurementActive ? a.procurementAnnualKwh : 0;
    const procurementPremiumRm = procurementKwh * a.procurementPremiumRmPerKwh;
    const replacementRm = isOwnedSystemModel(input.financingModel) && a.replacementYear === year
      ? initialCapacity === null ? null : initialCapacity * a.replacementRmPerKwp
      : 0;
    const netBenefitRm = avoidedRm === null || exportCreditRm === null || omRm === null || debtServiceRm === null || ppaPaymentRm === null || replacementRm === null
      ? null
      : avoidedRm + exportCreditRm - omRm - debtServiceRm - ppaPaymentRm - procurementPremiumRm - replacementRm;
    const totalSiteCostRm = settlement.annualModelBillRm === null || omRm === null || debtServiceRm === null || ppaPaymentRm === null || replacementRm === null
      ? null
      : settlement.annualModelBillRm + omRm + debtServiceRm + ppaPaymentRm + procurementPremiumRm + replacementRm;
    const annualCashflow = netBenefitRm;
    annualCashflows.push(annualCashflow);
    cumulative = cumulative === null || annualCashflow === null ? null : cumulative + annualCashflow;
    timeline.push({
      year,
      potentialGenerationKwh: balance.annualPotentialGenerationKwh,
      deliveredGenerationKwh: balance.annualDeliveredGenerationKwh,
      selfUseKwh: balance.annualSelfUseKwh,
      exportKwh: balance.annualExportKwh,
      curtailmentKwh: balance.annualCurtailmentKwh,
      gridImportKwh: balance.annualGridImportKwh,
      avoidedRm,
      exportCreditRm,
      baselineBillRm: settlement.annualBaselineBillRm,
      modelBillRm: settlement.annualModelBillRm,
      omRm,
      debtServiceRm,
      ppaPaymentRm,
      procurementPremiumRm,
      replacementRm,
      netBenefitRm,
      cumulativeRm: cumulative,
      totalSiteCostRm,
      conditionalProcurementKwh: procurementKwh,
    });
  }

  const completeCashflows = annualCashflows.every((flow): flow is number => flow !== null);
  const cashflows = completeCashflows ? annualCashflows as number[] : null;
  const netBenefits = timeline.map((year) => year.netBenefitRm);
  const yearOneNetBenefitRm = netBenefits[0] ?? null;
  const npvRm = cashflows ? npv(cashflows, a.discountRate) : null;
  const payback = cashflows && upfrontRm !== null
    ? paybackYears(cashflows, upfrontRm)
    : null;
  const irr = cashflows ? internalRateOfReturn(cashflows) : { value: null, reason: 'Required cashflow evidence is incomplete.' };
  const roi25Pct = a.horizonYears === 25 && cashflows && upfrontRm !== null && upfrontRm > 0
    ? (cashflows.reduce((sum, flow) => sum + flow, 0) / upfrontRm) * 100
    : null;
  const firstYear = timeline[0];
  const projectOnlyDscrProxy = firstYear && firstYear.debtServiceRm !== null && firstYear.debtServiceRm > 0 &&
    firstYear.avoidedRm !== null && firstYear.exportCreditRm !== null && firstYear.omRm !== null
    ? (firstYear.avoidedRm + firstYear.exportCreditRm - firstYear.omRm - firstYear.procurementPremiumRm) / firstYear.debtServiceRm
    : null;
  const cumulativeCashflowRm = cumulative;
  const status: FinanceStatus = npvRm === null || yearOneNetBenefitRm === null ? 'INSUFFICIENT_EVIDENCE' : 'COMPUTED';

  return {
    status,
    financingModel: input.financingModel,
    systemCapexRm,
    loanPrincipalRm,
    upfrontRm,
    monthlyDebtRm,
    annualDebtServiceRm,
    deployableCapitalRm: deployable,
    fundingGapRm,
    budgetFeasible,
    yearOneNetBenefitRm,
    npvRm,
    paybackYears: payback,
    paybackNotAvailableReason: payback === null ? upfrontRm === null
      ? 'The upfront equity amount is unknown.'
      : upfrontRm === 0
        ? 'There is no upfront equity investment to recover.'
        : 'Cumulative equity cashflow does not recover the upfront amount within the modeled horizon.' : null,
    irrPercent: irr.value,
    irrNotAvailableReason: irr.reason,
    roi25Pct,
    projectOnlyDscrProxy,
    annualCashflows,
    cumulativeCashflowRm,
    timeline,
    limitations: [
      'Illustrative project-only cashflow; it is not a bank quote, underwriting result, or full-enterprise cashflow.',
      'Tariff, demand and resource assumptions remain fixed apart from documented generation degradation and scenario inputs.',
      'Taxes, fees, grace periods, insurance, maximum-demand savings and tax incentives are excluded.',
      input.includeHypotheticalCredits ? 'Hypothetical export credits are a separate sensitivity, not a verified base-case entitlement.' : 'Unverified export credits and incentives are excluded from the base case.',
      input.financingModel === 'PPA' ? 'PPA term and price are illustrative; after term, modeled system generation and savings return to zero with no transfer or removal cost.' :
        input.financingModel === 'PROCUREMENT' || input.financingModel === 'MIXED'
          ? 'Procurement continuation reflects the configured renewal assumption; it does not establish certificate evidence or renewal certainty.'
          : 'Replacement cost and self-consumption-only treatment after the export term follow the configured demo assumptions.',
    ],
  };
}

/** Recomputes a labeled weather-yield sensitivity without mutating the draft. */
export function calculateFinanceSensitivities(
  input: FinanceInput,
  weatherFactors: Record<FinanceSensitivityLabel, number> = { CONSERVATIVE: 0.8, EXPECTED: 1, OPTIMISTIC: 1.1 },
): FinanceSensitivityCase[] {
  const labels: FinanceSensitivityLabel[] = ['CONSERVATIVE', 'EXPECTED', 'OPTIMISTIC'];
  return labels.map((label) => {
    const weatherFactor = weatherFactors[label];
    if (!finiteNonNegative(weatherFactor)) throw new RangeError(`${label} weather factor must be finite and non-negative.`);
    return {
      label,
      weatherFactor,
      explanation: `Recomputed with a ${weatherFactor} generation multiplier; demand, tariffs, finance terms and load shape remain fixed. This is a sensitivity, not a weather forecast.`,
      result: calculateFinance({
        ...input,
        energy: { ...input.energy, generation: { ...input.energy.generation, weatherFactor } },
      }),
    };
  });
}
