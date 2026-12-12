/**
 * P03 editable assumptions (FR-060) and change explanation (FR-061).
 * Pure helpers: no React, no store. Values live in the P02 ScenarioDraftInput.
 */
import type { ScenarioResult } from '@/contracts/domain';
import type { ScenarioDraftInput } from '@/services/contracts/ServiceAdapter';

export type AssumptionKey =
  | 'capexRmPerKwp'
  | 'specificYield'
  | 'annualDegradationFraction'
  | 'annualOmFraction'
  | 'discountRate'
  | 'loanAnnualRate'
  | 'avoidableRateRmPerKwh'
  | 'ppaRateRmPerKwh';

export interface AssumptionDef {
  key: AssumptionKey;
  label: string;
  unit: string;
  /** Display multiplier: stored fraction × scale = shown value. */
  scale: number;
  min: number;
  max: number;
  step: number;
  source: string;
}

const FIXTURE = 'ASSUME-01 · synthetic demo assumption set (not a quote or tariff decision)';

export const ASSUMPTIONS: AssumptionDef[] = [
  { key: 'capexRmPerKwp', label: 'System cost', unit: 'RM/kWp', scale: 1, min: 500, max: 10000, step: 50, source: FIXTURE },
  { key: 'specificYield', label: 'Specific yield', unit: 'kWh/kWp/yr', scale: 1, min: 600, max: 2000, step: 10, source: `${FIXTURE}; includes losses, so PR is not applied again` },
  { key: 'annualDegradationFraction', label: 'Degradation', unit: '%/yr', scale: 100, min: 0, max: 3, step: 0.1, source: FIXTURE },
  { key: 'annualOmFraction', label: 'O&M', unit: '% of capex/yr', scale: 100, min: 0, max: 5, step: 0.1, source: FIXTURE },
  { key: 'discountRate', label: 'Discount rate', unit: '%', scale: 100, min: 0, max: 25, step: 0.25, source: `${FIXTURE}; nominal` },
  { key: 'loanAnnualRate', label: 'Loan rate', unit: '%/yr', scale: 100, min: 0, max: 20, step: 0.25, source: `${FIXTURE}; not a bank offer` },
  { key: 'avoidableRateRmPerKwh', label: 'Avoidable energy rate', unit: 'RM/kWh', scale: 1, min: 0, max: 2, step: 0.01, source: `${FIXTURE}; simplified tariff` },
  { key: 'ppaRateRmPerKwh', label: 'PPA rate', unit: 'RM/kWh', scale: 1, min: 0, max: 2, step: 0.01, source: `${FIXTURE}; indicative` },
];

export type AssumptionValues = Partial<Record<AssumptionKey, number | null>>;

/** Read the managed assumption values from a scenario input. */
export function readAssumptions(input: ScenarioDraftInput): AssumptionValues {
  const a = input.financeInput.assumptions;
  const g = input.financeInput.energy.generation;
  const yieldValue = g.annualSpecificYieldKwhPerKwp ?? (g.monthlySpecificYieldKwhPerKwp ? g.monthlySpecificYieldKwhPerKwp.reduce((x, y) => x + y, 0) : null);
  return {
    capexRmPerKwp: a.capexRmPerKwp,
    specificYield: yieldValue,
    annualDegradationFraction: a.annualDegradationFraction,
    annualOmFraction: a.annualOmFraction,
    discountRate: a.discountRate,
    loanAnnualRate: a.loanAnnualRate,
    avoidableRateRmPerKwh: a.avoidableRateRmPerKwh,
    ppaRateRmPerKwh: a.ppaRateRmPerKwh,
  };
}

/**
 * Write each managed assumption as override ?? base into the input (mutates).
 * Writing the base explicitly makes "reset" restore the default even when a
 * saved draft carried an earlier override.
 */
export function applyAssumptions(input: ScenarioDraftInput, base: AssumptionValues, overrides: AssumptionValues): void {
  const a = input.financeInput.assumptions;
  const pick = (k: AssumptionKey) => (overrides[k] !== undefined ? overrides[k] : base[k]);
  const capex = pick('capexRmPerKwp');
  if (typeof capex === 'number') {
    if (overrides.capexRmPerKwp !== undefined) input.financeInput.systemCapexRm = undefined;
    a.capexRmPerKwp = capex;
  }
  for (const k of ['annualDegradationFraction', 'annualOmFraction', 'discountRate', 'loanAnnualRate', 'ppaRateRmPerKwh'] as const) {
    const v = pick(k);
    if (typeof v === 'number') a[k] = v;
  }
  const rate = pick('avoidableRateRmPerKwh');
  if (rate !== undefined) a.avoidableRateRmPerKwh = rate;
  const y = pick('specificYield');
  const g = input.financeInput.energy.generation;
  if (typeof y === 'number' && overrides.specificYield !== undefined) {
    // Scale the monthly shape so seasonality is kept and the annual total matches.
    const monthly = g.monthlySpecificYieldKwhPerKwp;
    const total = monthly ? monthly.reduce((s, v) => s + v, 0) : null;
    if (monthly && total) g.monthlySpecificYieldKwhPerKwp = monthly.map((v) => (v * y) / total);
    if (g.annualSpecificYieldKwhPerKwp !== undefined && g.annualSpecificYieldKwhPerKwp !== null) g.annualSpecificYieldKwhPerKwp = y;
  }
  const d = pick('annualDegradationFraction');
  if (typeof d === 'number' && g.degradationFraction !== undefined) g.degradationFraction = d;
}

export interface MetricDelta {
  label: string;
  from: number | null;
  to: number | null;
  unit: 'kWp' | 'kWh' | 'RM' | '%' | 'years';
}

export interface ChangeExplanation {
  /** What the user changed, e.g. "Panels 400 → 300". */
  edit: string;
  revision: number;
  deltas: MetricDelta[];
  screening: { from: string; to: string } | null;
  blockersAdded: string[];
  blockersRemoved: string[];
  readiness: { from: boolean; to: boolean } | null;
  uncertainty: string[];
}

const METRICS: [string, (r: ScenarioResult) => number | null, MetricDelta['unit']][] = [
  ['DC capacity', (r) => r.capacityKwp.value, 'kWp'],
  ['Annual generation', (r) => r.annualGenerationKwh.value, 'kWh'],
  ['Self-used generation', (r) => r.selfUseKwh.value, 'kWh'],
  ['Grid import', (r) => r.gridImportKwh.value, 'kWh'],
  ['Upfront', (r) => r.upfrontRm.value, 'RM'],
  ['Annual net cash flow', (r) => r.annualNetRm.value, 'RM'],
  ['NPV', (r) => r.npvRm.value, 'RM'],
  ['Simple payback', (r) => r.paybackYears.value, 'years'],
  ['On-site renewable share', (r) => r.renewableSharePct.value, '%'],
];

/** Explain why results changed between two evaluated results (FR-061). */
export function explainChange(prev: ScenarioResult | null, next: ScenarioResult, edit: string): ChangeExplanation {
  const deltas: MetricDelta[] = [];
  if (prev) {
    for (const [label, get, unit] of METRICS) {
      const from = get(prev);
      const to = get(next);
      if (from === to) continue;
      if (from !== null && to !== null && Math.abs(to - from) < 1e-6 * Math.max(1, Math.abs(from))) continue;
      deltas.push({ label, from, to, unit });
    }
  }
  const before = new Set((prev?.blockers ?? []).map((b) => b.category));
  const after = new Set(next.blockers.map((b) => b.category));
  return {
    edit,
    revision: next.revision,
    deltas,
    screening: prev && prev.screening !== next.screening ? { from: prev.screening, to: next.screening } : null,
    blockersAdded: [...after].filter((c) => !before.has(c)),
    blockersRemoved: [...before].filter((c) => !after.has(c)),
    readiness: prev && prev.readyToCommit !== next.readyToCommit ? { from: prev.readyToCommit, to: next.readyToCommit } : null,
    uncertainty: next.limitations.slice(0, 2),
  };
}
