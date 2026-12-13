/**
 * Pure monitoring revision & stress-test domain module:
 * - Prolonged low-weather stress case (canonical P-LOAN-WORST first, deterministic fallback)
 * - Demand growth & incremental expansion cases (canonical +25% / 1,500,000 kWh first, deterministic fallback)
 * - Mandatory 7 non-expansion alternatives (FR-088 — never default upsell)
 * - Human revision review state transitions (REV-C-002) guaranteeing SNAP-C-001
 *   immutability and keeping actualInstalledKwp = 200 until commissioning evidence (FR-082, FR-089, FR-090).
 */
import type { Role } from '@/contracts/domain';
import { FACTORIES, factoryForProject } from '@/domain/enterprise/factories';
import type {
  ExpansionCase,
  RevisionCandidateOption,
  RevisionDecision,
  RevisionProposal,
} from '@/contracts/p04';
import rawFixture from '@/fixtures/maicoaljiaksun.v1.json';

const SEASONAL_YIELD_VECTOR = [115, 110, 125, 118, 115, 105, 112, 118, 112, 112, 102, 106] as const;
const CANONICAL_BASE_DEMAND_KWH = 1_200_000;
const CANONICAL_GROWTH_DEMAND_KWH = 1_500_000;
const CANONICAL_INSTALLED_KWP = 200;
const AVOIDABLE_RATE_RM_PER_KWH = 0.45;
const CAPEX_RM_PER_KWP = 3_000;
const ANNUAL_OM_FRACTION = 0.01;
const ANNUAL_DEGRADATION = 0.005;
const REPLACEMENT_RM_PER_KWP_YR13 = 300;
const DISCOUNT_RATE = 0.06;
const LOAN_LEVERAGE = 0.8;
const LOAN_ANNUAL_RATE = 0.05;
const LOAN_MONTHS = 120;

interface FixtureFinancialResult {
  id: string;
  capacityKwp: number;
  acCapacityKw: number;
  weatherFactor: number;
  systemCapexRm: number;
  upfrontRm: number;
  monthlyDebtRm: number;
  annualNetRm: number;
  npvRm: number;
  paybackYears: number | null;
  irRPercent: number | null;
  annualCashflows: number[];
  timeline?: {
    year: number;
    potentialGenerationKwh: number;
    selfUseKwh: number;
    gridImportKwh: number;
    cumulativeRm: number;
  }[];
}

export interface LowWeatherStressResult {
  scenarioId: string;
  source: 'CANONICAL_PRECOMPUTED' | 'DETERMINISTIC_FALLBACK';
  capacityKwp: number;
  weatherFactor: number;
  persistentYieldDeltaPct: number;
  upfrontRm: number;
  monthlyDebtRm: number;
  annualNetRm: number;
  baselineAnnualNetRm: number;
  annualNetDeltaRm: number;
  npvRm: number;
  baselineNpvRm: number;
  npvDeltaRm: number;
  paybackYears: number | null;
  irRPercent: number | null;
  cumulativeYear25Rm: number;
  year1PotentialKwh: number;
  year1SelfUseKwh: number;
  year1GridImportKwh: number;
  preservesOriginalBaseline: true;
  disclaimer: string;
}

export interface ExpansionScenarioSet {
  source: 'CANONICAL_PRECOMPUTED' | 'DETERMINISTIC_FALLBACK';
  annualDemandKwh: number;
  demandGrowthPct: number;
  installedCapacityKwp: number;
  cases: ExpansionCase[];
  alternatives: RevisionCandidateOption[];
  automaticExpansionRecommended: false;
  limitations: string[];
}

export type RevisionReviewAction =
  | 'ACCEPT_FOR_INTERNAL_REVIEW'
  | 'MODIFY'
  | 'REQUEST_EVIDENCE'
  | 'SNOOZE'
  | 'DECLINE';

export interface RevisionTransitionInput {
  action: RevisionReviewAction;
  actorRole: Role;
  actorName: string;
  reason?: string;
  modifiedAdditionalKwp?: number;
  requestedEvidenceItems?: string[];
  snoozeUntil?: string;
  nowIso?: string;
}

export interface RevisionAuditEntry {
  id: string;
  at: string;
  actorRole: Role;
  actorName: string;
  action: RevisionReviewAction | 'RECORD_COMMISSIONING';
  fromStatus: RevisionProposal['status'];
  toStatus: RevisionProposal['status'];
  reason: string;
  proposedAdditionalKwp: number;
  actualInstalledKwp: number;
}

export interface RevisionTransitionResult {
  ok: boolean;
  error?: string;
  proposal: RevisionProposal;
  auditEntry?: RevisionAuditEntry;
}

export interface CommissioningEvidenceInput {
  commissionedAt: string;
  verifiedTotalInstalledKwp: number;
  evidenceReference: string;
  recordedByRole: Role;
  recordedByName: string;
}

export interface StudioRevisionHandoff {
  draftId: string;
  parentSnapshotId: string;
  diagnosisEventId?: string;
  proposedAdditionalKwp: number;
  proposedTotalKwp: number;
  actualInstalledKwp: number;
  mutatesInstalledBaseline: false;
  targetRoute: string;
}

/* -------------------------------------------------------------------------- */
/* 1. Low-Weather Stress Case (FR-087 — P-LOAN-WORST first)                   */
/* -------------------------------------------------------------------------- */

function getFixtureFinancial(id: string): FixtureFinancialResult | undefined {
  const list = (rawFixture as unknown as { financialResults: FixtureFinancialResult[] }).financialResults;
  return list.find((f) => f.id === id);
}

function computeFourBlockAnnualBalance(effectiveKwp: number, annualDemandKwh: number, weatherFactor: number) {
  const s = annualDemandKwh / CANONICAL_BASE_DEMAND_KWH;
  let potential = 0;
  let selfUse = 0;

  for (const y of SEASONAL_YIELD_VECTOR) {
    const load0 = 20_000 * s;
    const load1 = 200 * y * 0.35 * s;
    const load2 = 20_000 * s;
    const pot = effectiveKwp * y * weatherFactor;
    const pv0 = pot * 0.25;
    const pv1 = pot * 0.5;
    const pv2 = pot * 0.25;

    potential += pot;
    selfUse += Math.min(load0, pv0) + Math.min(load1, pv1) + Math.min(load2, pv2);
  }

  return {
    potentialGenerationKwh: potential,
    selfUseKwh: selfUse,
    surplusKwh: Math.max(0, potential - selfUse),
    gridImportKwh: Math.max(0, annualDemandKwh - selfUse),
  };
}

function computeLoanMonthlyPayment(principal: number, annualRate: number, months: number): number {
  if (principal <= 0 || months <= 0) return 0;
  const r = annualRate / 12;
  if (r === 0) return principal / months;
  return (principal * r) / (1 - (1 + r) ** -months);
}

function computePaybackYears(cashflows: readonly number[]): number | null {
  if (cashflows.length === 0 || cashflows[0] >= 0) return null;
  let cumulative = cashflows[0];
  for (let year = 1; year < cashflows.length; year += 1) {
    const cf = cashflows[year];
    const nextCum = cumulative + cf;
    if (nextCum >= 0 && cf > 0) {
      return year - 1 + Math.abs(cumulative) / cf;
    }
    cumulative = nextCum;
  }
  return null;
}

/**
 * Resolves prolonged low-weather stress test.
 * Uses canonical precomputed `P-LOAN-WORST` (-20% persistent yield, 200 kWp)
 * first; falls back to the deterministic 4-block financial model for custom
 * weather factors or capacities.
 */
export function resolveLowWeatherStressCase(
  weatherFactor = 0.8,
  capacityKwp = CANONICAL_INSTALLED_KWP,
): LowWeatherStressResult {
  const baseline = getFixtureFinancial('P-LOAN');
  const baselineAnnualNetRm = baseline?.annualNetRm ?? 36181.26;
  const baselineNpvRm = baseline?.npvRm ?? 611626.0;

  const isCanonicalWorst =
    Math.abs(weatherFactor - 0.8) < 1e-6 && Math.abs(capacityKwp - CANONICAL_INSTALLED_KWP) < 1e-6;

  if (isCanonicalWorst) {
    const worst = getFixtureFinancial('P-LOAN-WORST');
    if (worst) {
      const y1 = worst.timeline?.[0];
      const y25 = worst.timeline?.[worst.timeline.length - 1];
      return {
        scenarioId: 'P-LOAN-WORST',
        source: 'CANONICAL_PRECOMPUTED',
        capacityKwp: worst.capacityKwp,
        weatherFactor: worst.weatherFactor,
        persistentYieldDeltaPct: -20,
        upfrontRm: worst.upfrontRm,
        monthlyDebtRm: worst.monthlyDebtRm,
        annualNetRm: worst.annualNetRm,
        baselineAnnualNetRm,
        annualNetDeltaRm: worst.annualNetRm - baselineAnnualNetRm,
        npvRm: worst.npvRm,
        baselineNpvRm,
        npvDeltaRm: worst.npvRm - baselineNpvRm,
        paybackYears: worst.paybackYears,
        irRPercent: worst.irRPercent,
        cumulativeYear25Rm: y25?.cumulativeRm ?? 1267006.87,
        year1PotentialKwh: y1?.potentialGenerationKwh ?? 216000,
        year1SelfUseKwh: y1?.selfUseKwh ?? 202500,
        year1GridImportKwh: y1?.gridImportKwh ?? 997500,
        preservesOriginalBaseline: true,
        disclaimer:
          'Conservative persistent -20% yield sensitivity (P-LOAN-WORST). Not a weather forecast; original baseline SNAP-C-001 remains unchanged.',
      };
    }
  }

  // Deterministic fallback for custom weatherFactor or capacityKwp.
  const safeWeather = Math.max(0.2, Math.min(1.5, Number.isFinite(weatherFactor) ? weatherFactor : 0.8));
  const safeCap = Math.max(10, Number.isFinite(capacityKwp) ? capacityKwp : CANONICAL_INSTALLED_KWP);

  const systemCapexRm = safeCap * CAPEX_RM_PER_KWP;
  const principal = systemCapexRm * LOAN_LEVERAGE;
  const upfrontRm = systemCapexRm - principal;
  const monthlyDebtRm = computeLoanMonthlyPayment(principal, LOAN_ANNUAL_RATE, LOAN_MONTHS);
  const annualDebtRm = monthlyDebtRm * 12;
  const annualOmRm = systemCapexRm * ANNUAL_OM_FRACTION;

  const cashflows: number[] = [-upfrontRm];
  let npvRm = -upfrontRm;
  let cumulativeRm = -upfrontRm;
  let y1Potential = 0;
  let y1SelfUse = 0;
  let y1GridImport = 0;

  for (let year = 1; year <= 25; year += 1) {
    const degradedKwp = safeCap * (1 - ANNUAL_DEGRADATION) ** (year - 1);
    const bal = computeFourBlockAnnualBalance(degradedKwp, CANONICAL_BASE_DEMAND_KWH, safeWeather);
    if (year === 1) {
      y1Potential = bal.potentialGenerationKwh;
      y1SelfUse = bal.selfUseKwh;
      y1GridImport = bal.gridImportKwh;
    }
    const avoided = bal.selfUseKwh * AVOIDABLE_RATE_RM_PER_KWH;
    const debt = year <= 10 ? annualDebtRm : 0;
    const replacement = year === 13 ? safeCap * REPLACEMENT_RM_PER_KWP_YR13 : 0;
    const net = avoided - annualOmRm - debt - replacement;
    cashflows.push(net);
    cumulativeRm += net;
    npvRm += net / (1 + DISCOUNT_RATE) ** year;
  }

  const annualNetRm = cashflows[1];
  const paybackYears = computePaybackYears(cashflows);

  return {
    scenarioId: `P-LOAN-WEATHER-${Math.round(safeWeather * 100)}`,
    source: 'DETERMINISTIC_FALLBACK',
    capacityKwp: safeCap,
    weatherFactor: safeWeather,
    persistentYieldDeltaPct: Math.round((safeWeather - 1) * 10000) / 100,
    upfrontRm,
    monthlyDebtRm,
    annualNetRm,
    baselineAnnualNetRm,
    annualNetDeltaRm: annualNetRm - baselineAnnualNetRm,
    npvRm,
    baselineNpvRm,
    npvDeltaRm: npvRm - baselineNpvRm,
    paybackYears,
    irRPercent: null,
    cumulativeYear25Rm: cumulativeRm,
    year1PotentialKwh: y1Potential,
    year1SelfUseKwh: y1SelfUse,
    year1GridImportKwh: y1GridImport,
    preservesOriginalBaseline: true,
    disclaimer:
      'Deterministic custom weather sensitivity using canonical 4-block energy model. Not a weather forecast; original baseline SNAP-C-001 remains unchanged.',
  };
}

/* -------------------------------------------------------------------------- */
/* 2. Demand Growth & Expansion Cases (FR-087, §10.1)                         */
/* -------------------------------------------------------------------------- */

function getCanonicalExpansionCases(): ExpansionCase[] {
  const cases = (rawFixture as unknown as { expansionCases: ExpansionCase[] }).expansionCases;
  return structuredClone(cases);
}

/**
 * Resolves demand-growth expansion options (default +25% -> 1,500,000 kWh).
 * Resolves canonical precomputed `expansionCases` (0 / +50 / +100 kWp) first,
 * and computes deterministically via the §4.1 4-block model for custom demand
 * or custom capacity increments.
 */
export function resolveExpansionCases(params?: {
  annualDemandKwh?: number;
  installedCapacityKwp?: number;
  additionalKwpOptions?: readonly number[];
  existingAgeYears?: number;
}): ExpansionScenarioSet {
  const annualDemandKwh = params?.annualDemandKwh ?? CANONICAL_GROWTH_DEMAND_KWH;
  const installedCapacityKwp = params?.installedCapacityKwp ?? CANONICAL_INSTALLED_KWP;
  const additionalKwpOptions = params?.additionalKwpOptions ?? [0, 50, 100];
  const existingAgeYears = params?.existingAgeYears ?? 1;

  const demandGrowthPct =
    Math.round(((annualDemandKwh - CANONICAL_BASE_DEMAND_KWH) / CANONICAL_BASE_DEMAND_KWH) * 10000) / 100;

  const isCanonicalOptions =
    additionalKwpOptions.length === 3 &&
    additionalKwpOptions[0] === 0 &&
    additionalKwpOptions[1] === 50 &&
    additionalKwpOptions[2] === 100;

  const isCanonical =
    Math.abs(annualDemandKwh - CANONICAL_GROWTH_DEMAND_KWH) < 1e-6 &&
    Math.abs(installedCapacityKwp - CANONICAL_INSTALLED_KWP) < 1e-6 &&
    existingAgeYears === 1 &&
    isCanonicalOptions;

  let cases: ExpansionCase[];
  let source: 'CANONICAL_PRECOMPUTED' | 'DETERMINISTIC_FALLBACK';

  if (isCanonical) {
    cases = getCanonicalExpansionCases();
    source = 'CANONICAL_PRECOMPUTED';
  } else {
    source = 'DETERMINISTIC_FALLBACK';
    const effectiveExistingKwp = installedCapacityKwp * (1 - ANNUAL_DEGRADATION) ** existingAgeYears;
    const maintainBal = computeFourBlockAnnualBalance(effectiveExistingKwp, annualDemandKwh, 1);
    const maintainAvoidedRm = maintainBal.selfUseKwh * AVOIDABLE_RATE_RM_PER_KWH;

    cases = additionalKwpOptions.map((rawNewKwp) => {
      const newKwp = Math.max(0, rawNewKwp);
      const effectiveTotalKwp = effectiveExistingKwp + newKwp;
      const bal = computeFourBlockAnnualBalance(effectiveTotalKwp, annualDemandKwh, 1);
      const annualAvoidedRm = bal.selfUseKwh * AVOIDABLE_RATE_RM_PER_KWH;
      const incrementalCapexRm = newKwp * CAPEX_RM_PER_KWP;
      const incrementalOmRm = incrementalCapexRm * ANNUAL_OM_FRACTION;
      const incrementalAnnualNetRm = newKwp === 0 ? 0 : annualAvoidedRm - maintainAvoidedRm - incrementalOmRm;
      const simpleIncrementalPaybackYears =
        newKwp > 0 && incrementalAnnualNetRm > 0 ? incrementalCapexRm / incrementalAnnualNetRm : null;

      return {
        newKwp,
        nameplateKwp: installedCapacityKwp + newKwp,
        effectiveYieldEquivalentKwp: Math.round(effectiveTotalKwp * 1000) / 1000,
        annualDemandKwh,
        potentialGenerationKwh: Math.round(bal.potentialGenerationKwh * 100) / 100,
        selfUseKwh: Math.round(bal.selfUseKwh * 100) / 100,
        exportKwh: Math.round(bal.surplusKwh * 100) / 100,
        gridImportKwh: Math.round(bal.gridImportKwh * 100) / 100,
        renewableSharePct: Math.round((bal.selfUseKwh / annualDemandKwh) * 10000) / 100,
        annualAvoidedRm: Math.round(annualAvoidedRm * 100) / 100,
        incrementalCapexRm,
        incrementalOmRm,
        policyReviewRequired: newKwp > 0,
        installedCapacityKwp,
        incrementalAnnualNetRm: Math.round(incrementalAnnualNetRm * 100) / 100,
        simpleIncrementalPaybackYears,
      };
    });
  }

  return {
    source,
    annualDemandKwh,
    demandGrowthPct,
    installedCapacityKwp,
    cases,
    alternatives: buildNonExpansionAlternatives({
      demandGrowthPct,
      installedCapacityKwp,
    }),
    automaticExpansionRecommended: false,
    limitations: [
      'Current site maximum demand (MD) after demand growth is unknown; utility and technical checks are required.',
      'Existing Solar ATAP operating term does not restart automatically upon capacity expansion.',
      'Incremental payback excludes financing cost, unverified export credits, and tax incentives.',
    ],
  };
}

/* -------------------------------------------------------------------------- */
/* 3. Mandatory Non-Expansion Alternatives (FR-088, §6.10)                    */
/* -------------------------------------------------------------------------- */

export interface AlternativeContext {
  demandGrowthPct?: number;
  installedCapacityKwp?: number;
  coverageInsufficient?: boolean;
  persistentAnomaly?: boolean;
  weatherExplained?: boolean;
}

/**
 * Always returns all 7 mandatory non-expansion alternatives alongside any
 * expansion review so the UI never defaults to upselling extra panels (FR-088).
 */
export function buildNonExpansionAlternatives(
  context: AlternativeContext = {},
): RevisionCandidateOption[] {
  const {
    installedCapacityKwp = CANONICAL_INSTALLED_KWP,
    coverageInsufficient = false,
    persistentAnomaly = false,
    weatherExplained = false,
  } = context;

  return [
    {
      id: 'ALT-MAINTAIN',
      kind: 'MAINTAIN',
      title: 'Maintain & observe',
      incrementalCapexRm: 0,
      incrementalAnnualNetRm: 0,
      incrementalPaybackYears: null,
      summary: `Retain current ${installedCapacityKwp} kWp installed baseline (SNAP-C-001) and monitor additional comparable periods before committing capital.`,
      policyReviewRequired: false,
      recommended: weatherExplained || (!persistentAnomaly && !coverageInsufficient),
    },
    {
      id: 'ALT-WAIT-DATA',
      kind: 'WAIT_FOR_DATA',
      title: 'Wait for data',
      incrementalCapexRm: 0,
      incrementalAnnualNetRm: null,
      incrementalPaybackYears: null,
      summary: 'Acquire complete meter, inverter, and on-site irradiance records (>= 90% coverage) before evaluating structural changes.',
      policyReviewRequired: false,
      recommended: coverageInsufficient,
    },
    {
      id: 'ALT-INSPECT-REPAIR',
      kind: 'INSPECT_REPAIR',
      title: 'Inspect, clean or repair',
      incrementalCapexRm: 0,
      incrementalAnnualNetRm: null,
      incrementalPaybackYears: null,
      summary: 'Conduct inverter diagnostics, string testing, shading check, and module cleaning to recover underperforming output without new CAPEX.',
      policyReviewRequired: false,
      recommended: persistentAnomaly,
    },
    {
      id: 'ALT-RESCHEDULE-LOAD',
      kind: 'RESCHEDULE_LOAD',
      title: 'Reschedule load',
      incrementalCapexRm: 0,
      incrementalAnnualNetRm: null,
      incrementalPaybackYears: null,
      summary: 'Shift controllable daytime manufacturing loads into the 10:00–14:00 solar surplus window to increase on-site self-consumption.',
      policyReviewRequired: false,
      recommended: false,
    },
    {
      id: 'ALT-STORAGE',
      kind: 'STORAGE',
      title: 'Battery storage (further study)',
      incrementalCapexRm: 0,
      incrementalAnnualNetRm: null,
      incrementalPaybackYears: null,
      summary: 'Evaluate behind-the-meter BESS for peak/surplus shifting; requires interval dispatch modelling and engineering study (no fabricated ROI).',
      policyReviewRequired: true,
      recommended: false,
    },
    {
      id: 'ALT-PROCUREMENT-GET',
      kind: 'PROCUREMENT',
      title: 'Green electricity procurement / GET',
      incrementalCapexRm: 0,
      incrementalAnnualNetRm: null,
      incrementalPaybackYears: null,
      summary: 'Address higher renewable targets contractually via TNB GET / mREC subscription without rooftop CAPEX (subject to quota and accounting rules).',
      policyReviewRequired: true,
      recommended: false,
    },
    {
      id: 'ALT-FINANCING',
      kind: 'FINANCING',
      title: 'Alternative financing (PPA / leasing / staged)',
      incrementalCapexRm: 0,
      incrementalAnnualNetRm: null,
      incrementalPaybackYears: null,
      summary: 'If expansion is later justified, compare zero-upfront PPA, leasing, or staged capital deployment rather than committing working capital.',
      policyReviewRequired: true,
      recommended: false,
    },
  ];
}

/* -------------------------------------------------------------------------- */
/* 4. Revision Review State Transitions (FR-082, FR-089, FR-090 — REV-C-002)  */
/* -------------------------------------------------------------------------- */

/**
 * Applies a human review transition to a RevisionProposal (e.g. REV-C-002).
 * Invariants guaranteed on every transition:
 * 1. `parentSnapshotId` (SNAP-C-001) is never mutated.
 * 2. `actualInstalledKwp` stays unchanged (200 kWp) even after internal approval.
 * 3. `acceptChangesInstalledState` remains `false` and `declinePreservesOriginal` remains `true`.
 * 4. `SNOOZE` and `DECLINE` require a non-empty reason.
 */
export function transitionRevisionReview(
  current: RevisionProposal,
  input: RevisionTransitionInput,
): RevisionTransitionResult {
  const nowIso = input.nowIso ?? new Date().toISOString();
  const reason = (input.reason ?? '').trim();

  if ((input.action === 'SNOOZE' || input.action === 'DECLINE') && reason.length === 0) {
    return {
      ok: false,
      error: `${input.action === 'SNOOZE' ? 'Snooze' : 'Decline'} requires a documented reason.`,
      proposal: current,
    };
  }

  let nextStatus: RevisionProposal['status'] = current.status;
  let nextDecision: RevisionDecision = current.decision;
  let proposedAdditionalKwp = current.proposedAdditionalKwp;
  let incrementalCapexRm = current.incrementalCapexRm;
  let incrementalAnnualNetRm = current.incrementalAnnualNetRm;
  let incrementalPaybackYears = current.incrementalPaybackYears;
  let requiredApproval = [...current.requiredApproval];

  switch (input.action) {
    case 'ACCEPT_FOR_INTERNAL_REVIEW': {
      nextStatus = 'APPROVED_DEMO';
      nextDecision = 'APPROVED_INTERNAL_DEMO';
      break;
    }
    case 'MODIFY': {
      const modKwp = input.modifiedAdditionalKwp ?? current.proposedAdditionalKwp;
      if (!Number.isFinite(modKwp) || modKwp < 0 || modKwp > 300) {
        return {
          ok: false,
          error: 'Modified additional capacity must be between 0 and 300 kWp.',
          proposal: current,
        };
      }
      proposedAdditionalKwp = modKwp;
      const recalculated = resolveExpansionCases({
        installedCapacityKwp: current.actualInstalledKwp,
        additionalKwpOptions: [0, modKwp],
      });
      const matched = recalculated.cases.find((c) => c.newKwp === modKwp);
      if (matched) {
        incrementalCapexRm = matched.incrementalCapexRm;
        incrementalAnnualNetRm = matched.incrementalAnnualNetRm;
        incrementalPaybackYears = matched.simpleIncrementalPaybackYears;
      }
      nextStatus = 'IN_REVIEW';
      nextDecision = 'ACCEPTED_FOR_REVIEW';
      break;
    }
    case 'REQUEST_EVIDENCE': {
      nextStatus = 'IN_REVIEW';
      nextDecision = 'EVIDENCE_REQUESTED';
      if (input.requestedEvidenceItems && input.requestedEvidenceItems.length > 0) {
        for (const item of input.requestedEvidenceItems) {
          if (!requiredApproval.includes(item)) requiredApproval.push(item);
        }
      }
      break;
    }
    case 'SNOOZE': {
      nextStatus = 'SNOOZED';
      nextDecision = 'SNOOZED';
      break;
    }
    case 'DECLINE': {
      nextStatus = 'DECLINED';
      nextDecision = 'DECLINED';
      break;
    }
  }

  const nextProposal: RevisionProposal = {
    ...current,
    status: nextStatus,
    decision: nextDecision,
    proposedAdditionalKwp,
    // Invariant: actualInstalledKwp NEVER changes from internal review/approval!
    actualInstalledKwp: current.actualInstalledKwp,
    proposedTotalKwp: current.actualInstalledKwp + proposedAdditionalKwp,
    incrementalCapexRm,
    incrementalAnnualNetRm,
    incrementalPaybackYears,
    requiredApproval,
    acceptChangesInstalledState: false,
    declinePreservesOriginal: true,
    decisionReason: reason || current.decisionReason,
    decidedBy: `${input.actorName} (${input.actorRole})`,
    decidedAt: nowIso,
  };

  const auditEntry: RevisionAuditEntry = {
    id: `REV-AUD-${current.id}-${Date.now()}`,
    at: nowIso,
    actorRole: input.actorRole,
    actorName: input.actorName,
    action: input.action,
    fromStatus: current.status,
    toStatus: nextStatus,
    reason: reason || `Action ${input.action} recorded`,
    proposedAdditionalKwp: nextProposal.proposedAdditionalKwp,
    actualInstalledKwp: nextProposal.actualInstalledKwp,
  };

  return {
    ok: true,
    proposal: nextProposal,
    auditEntry,
  };
}

/**
 * Only verified commissioning evidence may update `actualInstalledKwp` after
 * an internally approved revision is physically installed (FR-079, FR-090).
 */
export function recordCommissioningEvidence(
  current: RevisionProposal,
  evidence: CommissioningEvidenceInput,
): RevisionTransitionResult {
  if (current.status !== 'APPROVED_DEMO') {
    return {
      ok: false,
      error: 'Commissioning evidence can only be recorded after internal revision approval.',
      proposal: current,
    };
  }
  if (!evidence.evidenceReference.trim()) {
    return {
      ok: false,
      error: 'Commissioning evidence reference is required to update installed capacity.',
      proposal: current,
    };
  }
  if (!Number.isFinite(evidence.verifiedTotalInstalledKwp) || evidence.verifiedTotalInstalledKwp <= 0) {
    return {
      ok: false,
      error: 'Verified installed capacity must be a positive number.',
      proposal: current,
    };
  }

  const nextProposal: RevisionProposal = {
    ...current,
    actualInstalledKwp: evidence.verifiedTotalInstalledKwp,
    proposedTotalKwp: evidence.verifiedTotalInstalledKwp,
    decisionReason: `Commissioned (${evidence.commissionedAt}): ${evidence.evidenceReference.trim()}`,
    decidedBy: `${evidence.recordedByName} (${evidence.recordedByRole})`,
    decidedAt: evidence.commissionedAt,
  };

  const auditEntry: RevisionAuditEntry = {
    id: `REV-COMM-${current.id}-${Date.now()}`,
    at: evidence.commissionedAt,
    actorRole: evidence.recordedByRole,
    actorName: evidence.recordedByName,
    action: 'RECORD_COMMISSIONING',
    fromStatus: current.status,
    toStatus: nextProposal.status,
    reason: `Commissioning evidence recorded: ${evidence.evidenceReference.trim()}`,
    proposedAdditionalKwp: current.proposedAdditionalKwp,
    actualInstalledKwp: nextProposal.actualInstalledKwp,
  };

  return {
    ok: true,
    proposal: nextProposal,
    auditEntry,
  };
}

/**
 * Creates a non-mutating Studio handoff payload so Energy Studio opens the
 * proposed expansion draft without changing the installed baseline (FR-089).
 */
export function buildStudioRevisionHandoff(proposal: RevisionProposal): StudioRevisionHandoff {
  const studioProjectId = factoryForProject(FACTORIES, proposal.projectId)?.projectId ?? proposal.projectId;
  return {
    draftId: `DRAFT-${proposal.id}`,
    parentSnapshotId: proposal.parentSnapshotId,
    diagnosisEventId: proposal.diagnosisEventId,
    proposedAdditionalKwp: proposal.proposedAdditionalKwp,
    proposedTotalKwp: proposal.proposedTotalKwp,
    actualInstalledKwp: proposal.actualInstalledKwp,
    mutatesInstalledBaseline: false,
    targetRoute: `/app/projects/${studioProjectId}/studio?revisionEvent=${encodeURIComponent(proposal.id)}&additionalKwp=${proposal.proposedAdditionalKwp}&baseline=${encodeURIComponent(proposal.parentSnapshotId)}`,
  };
}
