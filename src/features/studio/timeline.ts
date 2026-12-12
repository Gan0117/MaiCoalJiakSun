/**
 * P03 timelines (FR-055 daily energy flow, FR-056 lifecycle, FR-057 stages).
 * Pure functions over the P02 evaluation bundle. The daily profile is a
 * documented illustrative shape scaled to the engine's monthly totals; it is
 * never presented as sensor data.
 */
import type { ExportArrangement, MonthlyEnergyBalance } from '@/domain/energy/calculations';
import type { FinanceAssumptions, FinanceResult, FinancingModel } from '@/domain/finance/calculations';

export const INTERVALS = 48; // 00:00–23:30, 30-minute steps

/** Illustrative solar shape: half-sine between 07:00 and 19:00 (Johor, near-equatorial day length). */
export function solarShape(i: number): number {
  const t = i / 2 + 0.25; // interval midpoint in hours
  return t <= 7 || t >= 19 ? 0 : Math.sin((Math.PI * (t - 7)) / 12);
}

/** Illustrative single-shift factory load: 35% overnight base, full load 08:00–18:00 with one-hour ramps. */
export function demandShape(i: number): number {
  const t = i / 2 + 0.25;
  if (t < 7 || t > 19) return 0.35;
  if (t < 8) return 0.35 + 0.65 * (t - 7);
  if (t > 18) return 1 - 0.65 * (t - 18);
  return 1;
}

export interface Interval {
  index: number;
  time: string;
  solarKw: number;
  demandKw: number;
  selfUseKw: number;
  gridImportKw: number;
  exportKw: number;
  curtailKw: number;
}

const timeLabel = (i: number) => `${String(Math.floor(i / 2)).padStart(2, '0')}:${i % 2 ? '30' : '00'}`;

/**
 * Average-day profile for a month. Daily energy = monthly total / days; each
 * 30-minute interval's energy is split by shape, and kW = kWh / 0.5 h.
 * Balance per interval: self-use = min(L, G), import = max(0, L − G), surplus
 * exported only when the effective arrangement allows export, else curtailed.
 */
export function dailyProfile(month: Pick<MonthlyEnergyBalance, 'days' | 'demandKwh' | 'potentialGenerationKwh'>, arrangement: ExportArrangement): Interval[] {
  const days = month.days || 30;
  const solarDay = (month.potentialGenerationKwh ?? 0) / days;
  const demandDay = (month.demandKwh ?? 0) / days;
  const sSum = Array.from({ length: INTERVALS }, (_, i) => solarShape(i)).reduce((a, b) => a + b, 0);
  const dSum = Array.from({ length: INTERVALS }, (_, i) => demandShape(i)).reduce((a, b) => a + b, 0);
  return Array.from({ length: INTERVALS }, (_, i) => {
    const solarKw = (solarDay * solarShape(i)) / sSum / 0.5;
    const demandKw = (demandDay * demandShape(i)) / dSum / 0.5;
    const selfUseKw = Math.min(solarKw, demandKw);
    const surplus = Math.max(0, solarKw - demandKw);
    const canExport = arrangement !== 'NO_EXPORT';
    return { index: i, time: timeLabel(i), solarKw, demandKw, selfUseKw, gridImportKw: Math.max(0, demandKw - solarKw), exportKw: canExport ? surplus : 0, curtailKw: canExport ? 0 : surplus };
  });
}

/** Daily energy totals (kWh) from a profile; reconciles with the month average by construction. */
export function profileTotals(p: Interval[]) {
  const sum = (k: keyof Omit<Interval, 'index' | 'time'>) => p.reduce((a, x) => a + x[k] * 0.5, 0);
  return { solarKwh: sum('solarKw'), demandKwh: sum('demandKw'), selfUseKwh: sum('selfUseKw'), importKwh: sum('gridImportKw'), exportKwh: sum('exportKw'), curtailKwh: sum('curtailKw') };
}

export interface Milestone {
  year: number;
  label: string;
  kind: 'commissioning' | 'loan' | 'contract' | 'replacement' | 'horizon' | 'payback';
}

/** Lifecycle markers from the scenario's finance model and assumptions. */
export function lifecycleMarkers(model: FinancingModel, a: Pick<FinanceAssumptions, 'loanMonths' | 'ppaTermYears' | 'replacementYear' | 'procurementTermYears' | 'horizonYears' | 'atapTermYears'>, finance: Pick<FinanceResult, 'paybackYears'> | null, hasPv: boolean): Milestone[] {
  const m: Milestone[] = [];
  if (hasPv) m.push({ year: 0, label: 'Installation and commissioning (projected)', kind: 'commissioning' });
  if (model === 'LOAN' && a.loanMonths > 0) m.push({ year: Math.ceil(a.loanMonths / 12), label: 'Loan fully repaid', kind: 'loan' });
  if (model === 'PPA') m.push({ year: a.ppaTermYears, label: 'PPA term ends (renewal not assumed)', kind: 'contract' });
  if (model === 'PROCUREMENT') m.push({ year: a.procurementTermYears, label: 'Green-electricity contract term ends', kind: 'contract' });
  if (hasPv && a.atapTermYears) m.push({ year: a.atapTermYears, label: 'ATAP export term ends', kind: 'contract' });
  if (hasPv && a.replacementYear) m.push({ year: a.replacementYear, label: 'Inverter replacement', kind: 'replacement' });
  if (finance?.paybackYears !== null && finance?.paybackYears !== undefined) m.push({ year: Math.ceil(finance.paybackYears), label: `Payback reached (~${finance.paybackYears.toFixed(1)} yrs)`, kind: 'payback' });
  m.push({ year: a.horizonYears, label: 'End of evaluation horizon', kind: 'horizon' });
  return m.filter((x) => x.year >= 0 && x.year <= a.horizonYears).sort((x, y) => x.year - y.year);
}

/** Asset status in a given lifecycle year. */
export function assetStatus(year: number, hasPv: boolean, markers: Milestone[], degradation: number): string {
  if (!hasPv) return 'No on-site equipment; contractual supply only.';
  if (year === 0) return 'Proposed: installation and commissioning year (no generation counted).';
  const rep = markers.find((m) => m.kind === 'replacement' && m.year === year);
  const health = Math.max(0, 1 - degradation * (year - 1)) * 100;
  return `Operating · modules at ~${health.toFixed(1)}% of year-1 output${rep ? ' · inverter replacement this year' : ''}.`;
}

// ---------------------------------------------------------------------------
// Planned stages (FR-057)

export interface Stage {
  id: string;
  label: string;
  /** User-entered date (YYYY-MM-DD) or empty when not yet planned. */
  date: string;
  /** From this stage on, the proposed PV is drawn. */
  showsPv: boolean;
}

export const DEFAULT_STAGES = (future: boolean): Stage[] => future
  ? [
      { id: 'S1', label: 'Site preparation', date: '', showsPv: false },
      { id: 'S2', label: 'Building shell', date: '', showsPv: false },
      { id: 'S3', label: 'Roof-ready PV installation', date: '', showsPv: true },
      { id: 'S4', label: 'Commissioning and operation', date: '', showsPv: true },
    ]
  : [
      { id: 'S1', label: 'Existing factory (today)', date: '', showsPv: false },
      { id: 'S2', label: 'Approvals and procurement', date: '', showsPv: false },
      { id: 'S3', label: 'PV installation', date: '', showsPv: true },
      { id: 'S4', label: 'Commissioning and operation', date: '', showsPv: true },
    ];

/** Stages must follow the user's dates: returns stages sorted by date (undated last, order kept) and any ordering problem. */
export function orderStages(stages: Stage[]): { stages: Stage[]; issue: string | null } {
  const dated = stages.filter((s) => s.date);
  const issue = dated.some((s, i) => i > 0 && s.date < dated[i - 1].date) ? 'Some stage dates are earlier than the stage before them. Stages are shown in date order.' : null;
  const sorted = [...stages].sort((a, b) => (a.date && b.date ? a.date.localeCompare(b.date) : 0));
  return { stages: issue ? sorted : stages, issue };
}
