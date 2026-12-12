/**
 * Deterministic solar, interval-energy and simplified tariff calculations.
 * Monetary and resource assumptions are supplied by the scenario; the module
 * does not fetch fixtures or make React/store dependencies.
 */

export const ENERGY_CALCULATION_VERSION = 'p02-energy-1.0.0' as const;

export type SolarMethod = 'SPECIFIC_YIELD' | 'PSH_PR';
export type ExportArrangement = 'ATAP' | 'SELCO' | 'NO_EXPORT';
export type EnergyStatus = 'COMPUTED' | 'INSUFFICIENT_EVIDENCE';

export interface SolarGenerationInput {
  capacityKwp: number | null;
  method: SolarMethod;
  /** Monthly kWh/kWp values. In PSH_PR mode these provide seasonal weights. */
  monthlySpecificYieldKwhPerKwp: number[] | null;
  annualSpecificYieldKwhPerKwp?: number | null;
  pshHoursPerDay?: number | null;
  performanceRatio?: number | null;
  weatherFactor?: number | null;
  degradationFraction?: number | null;
  /** One-based year in the model horizon. */
  yearIndex?: number;
  operatingPeriodYears?: number;
}

export interface SolarGenerationResult {
  status: EnergyStatus;
  method: SolarMethod;
  annualSpecificYieldKwhPerKwp: number | null;
  monthlySpecificYieldKwhPerKwp: (number | null)[];
  annualPotentialKwh: number | null;
  monthlyPotentialKwh: (number | null)[];
  unknownFields: string[];
  calculationVersion: typeof ENERGY_CALCULATION_VERSION;
  limitations: string[];
}

export interface EnergyBalanceInput {
  annualDemandKwh: number | null;
  /** `null` means no monthly profile was supplied; an annual demand is spread uniformly and labelled assumed. */
  monthlyDemandKwh: number[] | null;
  renewableTargetPct: number | null;
  inverterCapacityKwac: number | null;
  roofConstraints?: {
    usableRoofAreaM2: number | null;
    minimumAreaM2PerKwp: number | null;
  };
  generation: SolarGenerationInput;
  exportArrangement: ExportArrangement;
  yearIndex: number;
  /** The first modeled year is 2027 unless a project supplies a different calendar year. */
  calendarYear?: number;
  atapTermYears?: number;
}

export interface EnergyBlockBalance {
  loadKwh: [number, number, number, number];
  potentialPvKwh: [number, number, number, number];
  selfUseKwh: [number, number, number, number];
  gridImportKwh: [number, number, number, number];
}

export interface MonthlyEnergyBalance {
  month: number;
  label: string;
  days: number;
  demandKwh: number | null;
  potentialGenerationKwh: number | null;
  deliveredGenerationKwh: number | null;
  selfUseKwh: number | null;
  surplusKwh: number | null;
  exportKwh: number | null;
  curtailmentKwh: number | null;
  gridImportKwh: number | null;
  renewableSharePct: number | null;
  targetGapKwh: number | null;
  blocks: EnergyBlockBalance | null;
}

export interface EnergyBalanceResult {
  status: EnergyStatus;
  projectMode?: 'EXISTING' | 'FUTURE';
  yearIndex: number;
  exportArrangement: ExportArrangement;
  effectiveExportArrangement: ExportArrangement;
  annualDemandKwh: number | null;
  annualPotentialGenerationKwh: number | null;
  annualDeliveredGenerationKwh: number | null;
  annualSelfUseKwh: number | null;
  annualSurplusKwh: number | null;
  annualExportKwh: number | null;
  annualCurtailmentKwh: number | null;
  annualGridImportKwh: number | null;
  renewableSharePct: number | null;
  physicalOnsiteSharePct: number | null;
  targetGapKwh: number | null;
  loadProfileAssumed: boolean;
  months: MonthlyEnergyBalance[];
  unknownFields: string[];
  calculationVersion: typeof ENERGY_CALCULATION_VERSION;
  limitations: string[];
}

export interface EnergyInputIssue {
  field: string;
  message: string;
}

export interface EnergyInputValidation {
  valid: boolean;
  errors: EnergyInputIssue[];
  unknownFields: string[];
}

export type TariffCreditMode = 'BASE' | 'HYPOTHETICAL_SENSITIVITY';

export interface TariffInput {
  versionId: string;
  avoidableEnergyRateRmPerKwh: number | null;
  nonAvoidableMonthlyRm: number | null;
  inverterCapacityKwac: number | null;
  hypotheticalSmpRmPerKwh?: number | null;
  /** Base-case credit is applied only with explicit evidence and an evidenced rate. */
  verifiedExportRateRmPerKwh?: number | null;
  verifiedCreditEvidenceConfirmed?: boolean;
  creditMode: TariffCreditMode;
}

export interface MonthlyTariffSettlement {
  month: number;
  maqKwh: number | null;
  creditEligibleKwh: number | null;
  avoidedRetailRm: number | null;
  exportCreditRm: number | null;
  baselineBillRm: number | null;
  modelBillRm: number | null;
}

export interface TariffSettlementResult {
  status: EnergyStatus;
  tariffVersionId: string;
  creditMode: TariffCreditMode;
  annualBaselineBillRm: number | null;
  annualModelBillRm: number | null;
  annualAvoidedRetailRm: number | null;
  annualExportCreditRm: number | null;
  annualGrossEnergyBenefitRm: number | null;
  months: MonthlyTariffSettlement[];
  creditLimitations: string[];
  calculationVersion: typeof ENERGY_CALCULATION_VERSION;
}

export interface PhysicalEmissionsResult {
  avoidedLocationBasedTco2e: number | null;
  gridFactorKgPerKwh: number | null;
  basis: 'PHYSICAL_ONSITE_SELF_USE';
  limitation: string;
}

const MONTH_LABELS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'] as const;
const DEFAULT_DAYS = [31, 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31] as const;
const REFERENCE_MONTHLY_DEMAND_KWH = 100_000;
const ZERO_EXPORT_LIMITATION = 'The four-block load is a synthetic assumed profile, not measured interval demand.';

function isFiniteNonNegative(value: number): boolean {
  return Number.isFinite(value) && value >= 0;
}

function pushNumericIssue(errors: EnergyInputIssue[], field: string, value: number | null | undefined, label: string, allowNull = true) {
  if (value === null || value === undefined) {
    if (!allowNull) errors.push({ field, message: `${label} is required for this calculation.` });
  } else if (!isFiniteNonNegative(value)) {
    errors.push({ field, message: `${label} must be a finite number greater than or equal to zero.` });
  }
}

function validateGeneration(input: SolarGenerationInput, errors: EnergyInputIssue[], unknownFields: string[]) {
  pushNumericIssue(errors, 'generation.capacityKwp', input.capacityKwp, 'DC capacity');
  if (input.capacityKwp === null) unknownFields.push('generation.capacityKwp');

  const weather = input.weatherFactor ?? 1;
  pushNumericIssue(errors, 'generation.weatherFactor', weather, 'Weather factor', false);
  const degradation = input.degradationFraction ?? 0;
  if (!Number.isFinite(degradation) || degradation < 0 || degradation >= 1) {
    errors.push({ field: 'generation.degradationFraction', message: 'Degradation must be finite and within [0, 1).' });
  }
  const yearIndex = input.yearIndex ?? 1;
  if (!Number.isInteger(yearIndex) || yearIndex < 1) {
    errors.push({ field: 'generation.yearIndex', message: 'Operating year must be a positive whole number.' });
  }
  const operatingPeriodYears = input.operatingPeriodYears ?? 25;
  if (!Number.isInteger(operatingPeriodYears) || operatingPeriodYears < 1) {
    errors.push({ field: 'generation.operatingPeriodYears', message: 'Operating period must be a positive whole number of years.' });
  } else if (Number.isInteger(yearIndex) && yearIndex > operatingPeriodYears) {
    errors.push({ field: 'yearIndex', message: 'Operating year cannot exceed the configured operating period.' });
  }

  if (input.monthlySpecificYieldKwhPerKwp === null) unknownFields.push('generation.monthlySpecificYieldKwhPerKwp');
  if (input.monthlySpecificYieldKwhPerKwp !== null) {
    if (input.monthlySpecificYieldKwhPerKwp.length !== 12) {
      errors.push({ field: 'generation.monthlySpecificYieldKwhPerKwp', message: 'Monthly resource data must contain exactly 12 values.' });
    } else {
      input.monthlySpecificYieldKwhPerKwp.forEach((v, i) => pushNumericIssue(errors, `generation.monthlySpecificYieldKwhPerKwp.${i}`, v, `Month ${i + 1} specific yield`, false));
    }
  }

  if (input.method === 'SPECIFIC_YIELD') {
    pushNumericIssue(errors, 'generation.annualSpecificYieldKwhPerKwp', input.annualSpecificYieldKwhPerKwp, 'Annual specific yield');
    if (input.annualSpecificYieldKwhPerKwp === null || input.annualSpecificYieldKwhPerKwp === undefined) unknownFields.push('generation.annualSpecificYieldKwhPerKwp');
    if (input.monthlySpecificYieldKwhPerKwp && input.monthlySpecificYieldKwhPerKwp.length === 12 && input.annualSpecificYieldKwhPerKwp !== null && input.annualSpecificYieldKwhPerKwp !== undefined) {
      const sum = input.monthlySpecificYieldKwhPerKwp.reduce((a, b) => a + b, 0);
      if (Math.abs(sum - input.annualSpecificYieldKwhPerKwp) > 0.01) {
        errors.push({ field: 'generation.monthlySpecificYieldKwhPerKwp', message: 'Monthly resource values must sum to the configured annual specific yield.' });
      }
    }
  } else if (input.method === 'PSH_PR') {
    pushNumericIssue(errors, 'generation.pshHoursPerDay', input.pshHoursPerDay, 'Peak sun hours');
    if (input.pshHoursPerDay === null || input.pshHoursPerDay === undefined) unknownFields.push('generation.pshHoursPerDay');
    const ratio = input.performanceRatio;
    if (ratio === null || ratio === undefined) unknownFields.push('generation.performanceRatio');
    else if (!Number.isFinite(ratio) || ratio < 0 || ratio > 1) errors.push({ field: 'generation.performanceRatio', message: 'Performance ratio must be finite and within [0, 1].' });
  } else {
    errors.push({ field: 'generation.method', message: 'Solar method must be SPECIFIC_YIELD or PSH_PR.' });
  }
}

/** Validates both known numeric values and explicit unknowns without coercing null to zero. */
export function validateEnergyInput(input: EnergyBalanceInput): EnergyInputValidation {
  const errors: EnergyInputIssue[] = [];
  const unknownFields: string[] = [];
  pushNumericIssue(errors, 'annualDemandKwh', input.annualDemandKwh, 'Annual demand');
  if (input.annualDemandKwh === null && input.monthlyDemandKwh === null) unknownFields.push('annualDemandKwh');

  if (input.monthlyDemandKwh === null) {
    if (input.annualDemandKwh === null) unknownFields.push('monthlyDemandKwh');
  } else if (input.monthlyDemandKwh.length !== 12) {
    errors.push({ field: 'monthlyDemandKwh', message: 'Monthly demand must contain exactly 12 values.' });
  } else {
    input.monthlyDemandKwh.forEach((v, i) => pushNumericIssue(errors, `monthlyDemandKwh.${i}`, v, `Month ${i + 1} demand`, false));
    if (input.annualDemandKwh !== null) {
      const monthlyTotal = input.monthlyDemandKwh.reduce((a, b) => a + b, 0);
      if (Math.abs(monthlyTotal - input.annualDemandKwh) > 0.01) {
        errors.push({ field: 'monthlyDemandKwh', message: 'Monthly demand values must sum to annual demand.' });
      }
    }
  }

  pushNumericIssue(errors, 'renewableTargetPct', input.renewableTargetPct, 'Renewable target');
  if (input.renewableTargetPct !== null && input.renewableTargetPct > 100) {
    errors.push({ field: 'renewableTargetPct', message: 'Renewable target cannot exceed 100 percent.' });
  }
  if (input.renewableTargetPct === null) unknownFields.push('renewableTargetPct');

  if (!['ATAP', 'SELCO', 'NO_EXPORT'].includes(input.exportArrangement)) {
    errors.push({ field: 'exportArrangement', message: 'Export arrangement must be ATAP, SELCO or NO_EXPORT.' });
  }
  if (!Number.isInteger(input.yearIndex) || input.yearIndex < 1) errors.push({ field: 'yearIndex', message: 'Operating year must be a positive whole number.' });
  if (input.atapTermYears !== undefined && (!Number.isInteger(input.atapTermYears) || input.atapTermYears < 0)) {
    errors.push({ field: 'atapTermYears', message: 'ATAP term must be a non-negative whole number of years.' });
  }
  if (input.calendarYear !== undefined && (!Number.isInteger(input.calendarYear) || input.calendarYear < 1)) {
    errors.push({ field: 'calendarYear', message: 'Calendar year must be a positive whole number.' });
  }
  pushNumericIssue(errors, 'inverterCapacityKwac', input.inverterCapacityKwac, 'Inverter capacity');
  if (input.inverterCapacityKwac === null) unknownFields.push('inverterCapacityKwac');
  if (input.roofConstraints) {
    const { usableRoofAreaM2, minimumAreaM2PerKwp } = input.roofConstraints;
    pushNumericIssue(errors, 'roofConstraints.usableRoofAreaM2', usableRoofAreaM2, 'Usable roof area');
    if (usableRoofAreaM2 === null) unknownFields.push('roofConstraints.usableRoofAreaM2');
    if (minimumAreaM2PerKwp === null) unknownFields.push('roofConstraints.minimumAreaM2PerKwp');
    else if (!Number.isFinite(minimumAreaM2PerKwp) || minimumAreaM2PerKwp <= 0) {
      errors.push({ field: 'roofConstraints.minimumAreaM2PerKwp', message: 'Area per kWp must be a finite number greater than zero.' });
    }
    if (usableRoofAreaM2 !== null && minimumAreaM2PerKwp !== null && minimumAreaM2PerKwp > 0 && input.generation.capacityKwp !== null) {
      const roofLimitKwp = usableRoofAreaM2 / minimumAreaM2PerKwp;
      if (input.generation.capacityKwp > roofLimitKwp + 0.01) {
        errors.push({ field: 'generation.capacityKwp', message: `Requested capacity exceeds the assumed usable-roof limit of ${roofLimitKwp} kWp.` });
      }
    }
  }

  // The scenario year is the generation year unless the generation resource
  // explicitly pins a different year. This keeps degradation and operating
  // period checks aligned with the energy balance being evaluated.
  validateGeneration({ ...input.generation, yearIndex: input.generation.yearIndex ?? input.yearIndex }, errors, unknownFields);
  return { valid: errors.length === 0, errors, unknownFields: [...new Set(unknownFields)] };
}

function annualYieldFor(input: SolarGenerationInput): number | null {
  if (input.method === 'SPECIFIC_YIELD') return input.annualSpecificYieldKwhPerKwp ?? null;
  if (input.pshHoursPerDay == null || input.performanceRatio == null) return null;
  return input.pshHoursPerDay * input.performanceRatio * 365;
}

function monthlyYieldFor(input: SolarGenerationInput, annualYield: number | null): (number | null)[] {
  if (annualYield === null) return Array(12).fill(null);
  const weights = input.monthlySpecificYieldKwhPerKwp;
  if (weights === null) return Array(12).fill(annualYield / 12);
  if (input.method === 'SPECIFIC_YIELD') return [...weights];
  const weightTotal = weights.reduce((a, b) => a + b, 0);
  if (weightTotal === 0) return Array(12).fill(annualYield / 12);
  return weights.map((weight) => (annualYield * weight) / weightTotal);
}

/** Calculates solar potential with either a full specific yield or PSH × PR, never both. */
export function calculateSolarGeneration(input: SolarGenerationInput): SolarGenerationResult {
  const errors: EnergyInputIssue[] = [];
  const unknownFields: string[] = [];
  validateGeneration(input, errors, unknownFields);
  if (errors.length) throw new RangeError(errors.map((e) => `${e.field}: ${e.message}`).join(' '));

  const annualSpecificYieldKwhPerKwp = annualYieldFor(input);
  const monthlySpecificYieldKwhPerKwp = monthlyYieldFor(input, annualSpecificYieldKwhPerKwp);
  const capacity = input.capacityKwp;
  const factor = input.weatherFactor ?? 1;
  const degradation = input.degradationFraction ?? 0;
  const yearIndex = input.yearIndex ?? 1;
  const degradationFactor = (1 - degradation) ** (yearIndex - 1);
  const monthlyPotentialKwh = capacity === null
    ? Array(12).fill(null)
    : monthlySpecificYieldKwhPerKwp.map((yieldValue) => yieldValue === null ? null : capacity * yieldValue * factor * degradationFactor);
  const annualPotentialKwh = monthlyPotentialKwh.some((v) => v === null)
    ? null
    : (monthlyPotentialKwh as number[]).reduce((a, b) => a + b, 0);

  return {
    status: annualPotentialKwh === null ? 'INSUFFICIENT_EVIDENCE' : 'COMPUTED',
    method: input.method,
    annualSpecificYieldKwhPerKwp,
    monthlySpecificYieldKwhPerKwp,
    annualPotentialKwh,
    monthlyPotentialKwh,
    unknownFields: [...new Set(unknownFields)],
    calculationVersion: ENERGY_CALCULATION_VERSION,
    limitations: [
      input.method === 'SPECIFIC_YIELD'
        ? 'Specific yield already includes modeled system losses; do not apply performance ratio again.'
        : 'PSH × performance ratio is an illustrative resource model; no additional generic loss factor is applied.',
    ],
  };
}

function daysInMonth(year: number, monthIndex: number): number {
  return new Date(Date.UTC(year, monthIndex + 1, 0)).getUTCDate();
}

function monthlyLoadBlocks(demandKwh: number, yieldKwhPerKwp: number): [number, number, number, number] {
  const scale = demandKwh / REFERENCE_MONTHLY_DEMAND_KWH;
  const middayLoad = 200 * yieldKwhPerKwp * 0.35 * scale;
  return [20_000 * scale, middayLoad, 20_000 * scale, (60_000 - 200 * yieldKwhPerKwp * 0.35) * scale];
}

function sumNullable(values: (number | null)[]): number | null {
  return values.some((v) => v === null) ? null : (values as number[]).reduce((a, b) => a + b, 0);
}

/** Reconciles each month and four assumed blocks; no fixed self-consumption ratio is used. */
export function calculateEnergyBalance(input: EnergyBalanceInput): EnergyBalanceResult {
  const validation = validateEnergyInput(input);
  if (!validation.valid) throw new RangeError(validation.errors.map((e) => `${e.field}: ${e.message}`).join(' '));

  const generation = calculateSolarGeneration({ ...input.generation, yearIndex: input.generation.yearIndex ?? input.yearIndex });
  const annualDemandKwh = input.annualDemandKwh ?? (input.monthlyDemandKwh ? input.monthlyDemandKwh.reduce((a, b) => a + b, 0) : null);
  const monthlyDemandKwh = input.monthlyDemandKwh ?? (annualDemandKwh === null ? null : Array(12).fill(annualDemandKwh / 12));
  const loadProfileAssumed = input.monthlyDemandKwh === null && annualDemandKwh !== null;
  const days = DEFAULT_DAYS.map((_, i) => daysInMonth(input.calendarYear ?? 2027 + input.yearIndex - 1, i));
  const atapTermYears = input.atapTermYears ?? 10;
  const effectiveExportArrangement: ExportArrangement = input.exportArrangement === 'ATAP' && input.yearIndex > atapTermYears ? 'NO_EXPORT' : input.exportArrangement;

  const months: MonthlyEnergyBalance[] = MONTH_LABELS.map((label, i) => {
    const demand = monthlyDemandKwh?.[i] ?? null;
    const potential = generation.monthlyPotentialKwh[i] ?? null;
    const yieldValue = generation.monthlySpecificYieldKwhPerKwp[i] ?? null;
    const canBalance = demand !== null && potential !== null && yieldValue !== null;
    if (!canBalance) {
      return {
        month: i + 1, label, days: days[i], demandKwh: demand, potentialGenerationKwh: potential,
        deliveredGenerationKwh: potential, selfUseKwh: null, surplusKwh: null, exportKwh: null,
        curtailmentKwh: null, gridImportKwh: null, renewableSharePct: null, targetGapKwh: null, blocks: null,
      };
    }

    const loadKwh = monthlyLoadBlocks(demand, yieldValue);
    const potentialPvKwh = [potential * 0.25, potential * 0.5, potential * 0.25, 0] as [number, number, number, number];
    const selfUseKwh = loadKwh.map((load, block) => Math.min(load, potentialPvKwh[block])) as [number, number, number, number];
    const gridImportKwh = loadKwh.map((load, block) => Math.max(0, load - selfUseKwh[block])) as [number, number, number, number];
    const selfUse = selfUseKwh.reduce((a, b) => a + b, 0);
    const monthlySurplus = Math.max(0, potential - selfUse);
    const exportKwh = effectiveExportArrangement === 'ATAP' ? monthlySurplus : 0;
    const curtailmentKwh = effectiveExportArrangement === 'ATAP' ? 0 : monthlySurplus;
    const imported = gridImportKwh.reduce((a, b) => a + b, 0);
    const share = demand === 0 ? null : (selfUse / demand) * 100;
    const gap = input.renewableTargetPct === null ? null : Math.max(0, (demand * input.renewableTargetPct) / 100 - selfUse);
    const blocks: EnergyBlockBalance = { loadKwh, potentialPvKwh, selfUseKwh, gridImportKwh };

    return {
      month: i + 1, label, days: days[i], demandKwh: demand, potentialGenerationKwh: potential,
      deliveredGenerationKwh: potential - curtailmentKwh, selfUseKwh: selfUse, surplusKwh: monthlySurplus,
      exportKwh, curtailmentKwh, gridImportKwh: imported, renewableSharePct: share, targetGapKwh: gap, blocks,
    };
  });

  const annualPotentialGenerationKwh = generation.annualPotentialKwh;
  const annualSelfUseKwh = sumNullable(months.map((m) => m.selfUseKwh));
  const annualSurplusKwh = sumNullable(months.map((m) => m.surplusKwh));
  const annualExportKwh = sumNullable(months.map((m) => m.exportKwh));
  const annualCurtailmentKwh = sumNullable(months.map((m) => m.curtailmentKwh));
  const annualGridImportKwh = sumNullable(months.map((m) => m.gridImportKwh));
  const annualDeliveredGenerationKwh = annualPotentialGenerationKwh === null || annualCurtailmentKwh === null
    ? null
    : annualPotentialGenerationKwh - annualCurtailmentKwh;
  const renewableSharePct = annualDemandKwh === null || annualDemandKwh === 0 || annualSelfUseKwh === null
    ? null
    : (annualSelfUseKwh / annualDemandKwh) * 100;
  const targetGapKwh = annualDemandKwh === null || annualSelfUseKwh === null || input.renewableTargetPct === null
    ? null
    : Math.max(0, (annualDemandKwh * input.renewableTargetPct) / 100 - annualSelfUseKwh);

  const unknownFields = [...validation.unknownFields, ...generation.unknownFields];
  return {
    status: annualDemandKwh === null || annualPotentialGenerationKwh === null ? 'INSUFFICIENT_EVIDENCE' : 'COMPUTED',
    yearIndex: input.yearIndex,
    exportArrangement: input.exportArrangement,
    effectiveExportArrangement,
    annualDemandKwh,
    annualPotentialGenerationKwh,
    annualDeliveredGenerationKwh,
    annualSelfUseKwh,
    annualSurplusKwh,
    annualExportKwh,
    annualCurtailmentKwh,
    annualGridImportKwh,
    renewableSharePct,
    physicalOnsiteSharePct: renewableSharePct,
    targetGapKwh,
    loadProfileAssumed,
    months,
    unknownFields: [...new Set(unknownFields)],
    calculationVersion: ENERGY_CALCULATION_VERSION,
    limitations: [ZERO_EXPORT_LIMITATION, 'Demand charges, maximum-demand savings, batteries and unverified policy permissions are not modeled.'],
  };
}

function creditRate(input: TariffInput): number | null {
  if (input.creditMode === 'HYPOTHETICAL_SENSITIVITY') return input.hypotheticalSmpRmPerKwh ?? null;
  if (input.verifiedCreditEvidenceConfirmed && input.verifiedExportRateRmPerKwh != null) return input.verifiedExportRateRmPerKwh;
  return null;
}

/** Models an illustrative energy-only bill and capped monthly export settlement. */
export function calculateTariffSettlement(balance: EnergyBalanceResult, input: TariffInput): TariffSettlementResult {
  const rate = input.avoidableEnergyRateRmPerKwh;
  const fixedMonthly = input.nonAvoidableMonthlyRm;
  const issues: string[] = [];
  for (const [field, value] of [['avoidableEnergyRateRmPerKwh', rate], ['nonAvoidableMonthlyRm', fixedMonthly]] as const) {
    if (value !== null && !isFiniteNonNegative(value)) issues.push(field);
  }
  if (input.inverterCapacityKwac !== null && !isFiniteNonNegative(input.inverterCapacityKwac)) issues.push('inverterCapacityKwac');
  if (issues.length) throw new RangeError(`Invalid tariff input: ${issues.join(', ')}`);

  const applicableCreditRate = creditRate(input);
  const monthly = balance.months.map((m): MonthlyTariffSettlement => {
    const known = m.demandKwh !== null && m.gridImportKwh !== null && m.selfUseKwh !== null && m.exportKwh !== null;
    const maqKwh = input.inverterCapacityKwac === null ? null : input.inverterCapacityKwac * 5 * m.days;
    const creditRulesApply = balance.effectiveExportArrangement === 'ATAP' && balance.yearIndex <= 10;
    const creditConfigured = input.creditMode === 'HYPOTHETICAL_SENSITIVITY' || input.verifiedCreditEvidenceConfirmed === true;
    const creditAttempted = creditRulesApply && creditConfigured;
    const canDetermineEligibleQuantity = known && creditAttempted && applicableCreditRate !== null && maqKwh !== null;
    const creditEligibleKwh = canDetermineEligibleQuantity
      ? Math.min(m.exportKwh!, maqKwh!, m.gridImportKwh!)
      : creditAttempted && known ? null : known ? 0 : null;
    const eligibleCharge = known && rate !== null ? m.gridImportKwh! * rate : null;
    const exportCreditRm = !creditAttempted
      ? known ? 0 : null
      : canDetermineEligibleQuantity && eligibleCharge !== null
        ? Math.min(creditEligibleKwh! * applicableCreditRate!, eligibleCharge)
        : null;
    const avoidedRetailRm = known && rate !== null ? m.selfUseKwh! * rate : null;
    const baselineBillRm = known && rate !== null && fixedMonthly !== null ? m.demandKwh! * rate + fixedMonthly : null;
    const modelBillRm = known && rate !== null && fixedMonthly !== null && exportCreditRm !== null
      ? m.gridImportKwh! * rate + fixedMonthly - exportCreditRm
      : null;
    return { month: m.month, maqKwh, creditEligibleKwh, avoidedRetailRm, exportCreditRm, baselineBillRm, modelBillRm };
  });

  const annualBaselineBillRm = sumNullable(monthly.map((m) => m.baselineBillRm));
  const annualModelBillRm = sumNullable(monthly.map((m) => m.modelBillRm));
  const annualAvoidedRetailRm = sumNullable(monthly.map((m) => m.avoidedRetailRm));
  const annualExportCreditRm = sumNullable(monthly.map((m) => m.exportCreditRm));
  const annualGrossEnergyBenefitRm = annualAvoidedRetailRm === null || annualExportCreditRm === null
    ? null
    : annualAvoidedRetailRm + annualExportCreditRm;
  const creditLimitations = input.creditMode === 'HYPOTHETICAL_SENSITIVITY'
    ? ['Hypothetical SMP sensitivity only; not a confirmed export tariff or approval.', 'Monthly quantity and eligible energy-charge caps apply; no carry-forward or cash payout is modeled.']
    : input.verifiedCreditEvidenceConfirmed
      ? ['Export credit uses the supplied evidenced rate and monthly caps; verify the applicable arrangement and term.']
      : ['Base case excludes export credit until a verified applicable arrangement and rate are supplied.'];

  return {
    status: balance.status === 'COMPUTED' && annualModelBillRm !== null ? 'COMPUTED' : 'INSUFFICIENT_EVIDENCE',
    tariffVersionId: input.versionId,
    creditMode: input.creditMode,
    annualBaselineBillRm,
    annualModelBillRm,
    annualAvoidedRetailRm,
    annualExportCreditRm,
    annualGrossEnergyBenefitRm,
    months: monthly,
    creditLimitations,
    calculationVersion: ENERGY_CALCULATION_VERSION,
  };
}

/** Location-based avoided emissions from physical on-site self-use only. */
export function calculatePhysicalEmissions(selfUseKwh: number | null, gridFactorKgPerKwh: number | null): PhysicalEmissionsResult {
  const validSelfUse = selfUseKwh !== null && isFiniteNonNegative(selfUseKwh);
  const validFactor = gridFactorKgPerKwh !== null && isFiniteNonNegative(gridFactorKgPerKwh);
  return {
    avoidedLocationBasedTco2e: validSelfUse && validFactor ? (selfUseKwh! * gridFactorKgPerKwh!) / 1000 : null,
    gridFactorKgPerKwh: validFactor ? gridFactorKgPerKwh : null,
    basis: 'PHYSICAL_ONSITE_SELF_USE',
    limitation: 'Estimated location-based emissions use physical self-consumed generation only; contractual procurement and exported energy are excluded.',
  };
}
