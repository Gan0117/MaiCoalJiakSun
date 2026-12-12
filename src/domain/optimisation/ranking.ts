import type { Screening } from '@/contracts/domain';

export type CandidateKind = 'BASELINE' | 'ON_SITE' | 'PPA' | 'PROCUREMENT' | 'HYBRID' | 'SENSITIVITY' | 'INCOMPLETE_QUOTE' | 'UNSUPPORTED';
export type RankingObjective = 'LIFECYCLE_VALUE' | 'LOW_UPFRONT' | 'TARGET' | 'LOW_RISK';
export type CandidateDimensionStatus = 'SUPPORTED' | 'CONDITIONAL' | 'INSUFFICIENT_EVIDENCE' | 'NOT_APPLICABLE';

export interface CandidateDimension {
  status: CandidateDimensionStatus;
  summary: string;
  evidenceIds: string[];
}

export interface CandidateDimensions {
  technology: CandidateDimension;
  regulation: CandidateDimension;
  funding: CandidateDimension;
  procurement: CandidateDimension;
  incentives: CandidateDimension;
}

export interface DecisionCandidate {
  scenarioId: string;
  label: string;
  kind: CandidateKind;
  dimensions: CandidateDimensions;
  screening: Screening;
  readyToCommit: boolean;
  upfrontRm: number | null;
  yearOneNetBenefitRm: number | null;
  npvRm: number | null;
  targetClaimPct: number | null;
  procurementPremiumRm: number | null;
  budgetFeasible: boolean | null;
  geometryValid: boolean | null;
  hardConstraintFailures: string[];
}

export type RankingLane = 'LIFECYCLE_VALUE' | 'LOW_UPFRONT' | 'TARGET_ORIENTED_PROCUREMENT';

export interface RankedPathway extends DecisionCandidate {
  rank: number;
  lane: RankingLane;
  reason: string;
}

export interface OtherPathway extends DecisionCandidate {
  status: 'BLOCKED' | 'NOT_SELECTED';
  explanation: string;
}

export interface PathwayRankingResult {
  objective: RankingObjective;
  recommendations: RankedPathway[];
  baseline: DecisionCandidate | null;
  otherOptions: OtherPathway[];
  unfilledLanes: RankingLane[];
  limitations: string[];
}

const LANES: RankingLane[] = ['LIFECYCLE_VALUE', 'LOW_UPFRONT', 'TARGET_ORIENTED_PROCUREMENT'];

function nullableAsc(a: number | null, b: number | null): number {
  if (a === null && b === null) return 0;
  if (a === null) return 1;
  if (b === null) return -1;
  return a - b;
}

function nullableDesc(a: number | null, b: number | null): number {
  return nullableAsc(b, a);
}

function idOrder(a: DecisionCandidate, b: DecisionCandidate): number {
  return a.scenarioId.localeCompare(b.scenarioId);
}

function exclusionReason(candidate: DecisionCandidate): string | null {
  if (candidate.kind === 'BASELINE') return 'Baseline is a comparison reference, not a recommendation.';
  if (candidate.kind === 'SENSITIVITY') return 'Sensitivity-only scenario is excluded from primary recommendations.';
  if (candidate.kind === 'INCOMPLETE_QUOTE') return 'Quote scope is incomplete; lifecycle economics are not comparable.';
  if (candidate.kind === 'UNSUPPORTED') return candidate.hardConstraintFailures[0] ?? 'Required resource, site or cost evidence is unavailable; no forecast is generated.';
  if (candidate.hardConstraintFailures.length) return `Confirmed hard constraint failure: ${candidate.hardConstraintFailures.join('; ')}.`;
  if (candidate.budgetFeasible === false) return 'Required upfront amount exceeds reserve-adjusted deployable capital or the approved budget.';
  if (candidate.geometryValid === false) return 'Current layout violates a confirmed geometry constraint.';
  if (candidate.screening === 'INELIGIBLE') return 'A confirmed policy failure excludes this pathway from recommendation.';
  return null;
}

function primaryCompare(a: DecisionCandidate, b: DecisionCandidate, objective: RankingObjective): number {
  if (objective === 'LOW_RISK') {
    const uncertainty = (candidate: DecisionCandidate) => Object.values(candidate.dimensions).filter(dimension => dimension.status === 'INSUFFICIENT_EVIDENCE' || dimension.status === 'CONDITIONAL').length;
    return Number(b.readyToCommit) - Number(a.readyToCommit) || uncertainty(a) - uncertainty(b) || nullableAsc(a.upfrontRm, b.upfrontRm) || idOrder(a, b);
  }
  if (objective === 'LOW_UPFRONT') return nullableAsc(a.upfrontRm, b.upfrontRm) || nullableDesc(a.yearOneNetBenefitRm, b.yearOneNetBenefitRm) || idOrder(a, b);
  if (objective === 'TARGET') return nullableDesc(a.targetClaimPct, b.targetClaimPct) || nullableDesc(a.npvRm, b.npvRm) || idOrder(a, b);
  return nullableDesc(a.npvRm, b.npvRm) || idOrder(a, b);
}

function laneReason(candidate: DecisionCandidate, lane: RankingLane, objective: RankingObjective): string {
  if (lane === 'LIFECYCLE_VALUE') {
    return objective === 'LOW_UPFRONT'
      ? `Lowest upfront cost among feasible on-site options for the ${objective.toLowerCase().replaceAll('_', ' ')} objective.`
      : objective === 'TARGET'
        ? `Highest target-oriented claim among feasible on-site options; physical and contractual claims remain separate.`
        : `Highest modeled lifecycle NPV among feasible on-site options (${candidate.npvRm === null ? 'NPV unavailable' : `RM ${candidate.npvRm.toFixed(2)}`}).`;
  }
  if (lane === 'LOW_UPFRONT') return `Lowest-upfront option with positive modeled year-one operating benefit (${candidate.upfrontRm === null ? 'upfront unknown' : `RM ${candidate.upfrontRm.toFixed(2)}`}); contract terms remain indicative.`;
  return `No-installation procurement route targeting ${candidate.targetClaimPct === null ? 'unknown' : Number(candidate.targetClaimPct.toFixed(1))}% conditional claim; certificate and compatibility evidence remain required.`;
}

/** Deterministic three-lane selection; no opaque score and no forced three-card result. */
export function rankPathways(candidates: DecisionCandidate[], objective: RankingObjective = 'LIFECYCLE_VALUE'): PathwayRankingResult {
  const baseline = candidates.find((candidate) => candidate.kind === 'BASELINE') ?? null;
  const unfilledLanes: RankingLane[] = [];
  const recommendations: RankedPathway[] = [];
  const selected = new Set<string>();
  const available = candidates.filter((candidate) => exclusionReason(candidate) === null);

  for (const lane of LANES) {
    let pool: DecisionCandidate[];
    if (lane === 'LIFECYCLE_VALUE') {
      pool = available.filter((candidate) => candidate.kind === 'ON_SITE' && !selected.has(candidate.scenarioId));
      pool.sort((a, b) => primaryCompare(a, b, objective));
    } else if (lane === 'LOW_UPFRONT') {
      pool = available.filter((candidate) => !selected.has(candidate.scenarioId) &&
        (candidate.kind === 'PPA' || candidate.upfrontRm === 0) &&
        candidate.yearOneNetBenefitRm !== null && candidate.yearOneNetBenefitRm > 0);
      pool.sort((a, b) => nullableAsc(a.upfrontRm, b.upfrontRm) || nullableDesc(a.yearOneNetBenefitRm, b.yearOneNetBenefitRm) || idOrder(a, b));
    } else {
      pool = available.filter((candidate) => !selected.has(candidate.scenarioId) && candidate.kind === 'PROCUREMENT' &&
        candidate.targetClaimPct !== null && candidate.targetClaimPct > 0);
      pool.sort((a, b) => nullableDesc(a.targetClaimPct, b.targetClaimPct) || nullableAsc(a.procurementPremiumRm, b.procurementPremiumRm) || idOrder(a, b));
    }
    const choice = pool[0];
    if (!choice) {
      unfilledLanes.push(lane);
      continue;
    }
    selected.add(choice.scenarioId);
    recommendations.push({ ...choice, rank: recommendations.length + 1, lane, reason: laneReason(choice, lane, objective) });
  }

  const otherOptions = candidates.filter((candidate) => !selected.has(candidate.scenarioId)).map((candidate): OtherPathway => {
    const blocked = exclusionReason(candidate);
    const notSelectedReason = candidate.kind === 'ON_SITE'
      ? 'An on-site option with a stronger lane result was selected; this remains available for comparison.'
      : candidate.kind === 'HYBRID'
        ? 'Hybrid is retained under Other options until scheme compatibility and procurement evidence are verified.'
        : 'No open diversity lane matched this option.';
    return { ...candidate, status: blocked ? 'BLOCKED' : 'NOT_SELECTED', explanation: blocked ?? notSelectedReason };
  });

  return {
    objective,
    recommendations,
    baseline,
    otherOptions,
    unfilledLanes,
    limitations: [
      'Lane selection is an explicit deterministic demo objective, not a trained optimiser or investment recommendation.',
      'Conditional and insufficient-evidence candidates may be shown for exploration, but readyToCommit remains independently evaluated.',
    ],
  };
}
