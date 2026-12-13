import { MIN_GROUP_SIZE, type RegionalContribution } from '../privacy/consent';

export const DEMO_PERIOD = '2026-12-DEMO';
type Barrier = RegionalContribution['barrierCategory'][number];
type Stage = RegionalContribution['stage'];
type Segment = 'GENERAL' | 'SMALL_TEST';

export interface RegionalFilter {
  zoneId: 'ALL' | 'ZONE-KULAI' | 'ZONE-SEDENAK';
  segment: 'ALL' | Segment;
}

/** Internal input carrying only fields already permitted for regional processing. */
export interface ConsentedRegionalRecord {
  contribution: Partial<RegionalContribution>;
  segment?: Segment;
}

interface AggregateScope extends RegionalFilter {
  period: typeof DEMO_PERIOD;
  synthetic: true;
}

interface StageSummary {
  denominator: number;
  feasible: number;
  rfq: number;
  financingArranged: number;
  signed: number;
  implemented: number;
}

interface BarrierSummary {
  denominator: number;
  counts: Record<Barrier, number>;
  withMultipleBarriers: number;
}

export type RegionalAggregate = AggregateScope & (
  | { status: 'suppressed' }
  | {
    status: 'available';
    groupCount: number;
    stages: StageSummary | null;
    barriers: BarrierSummary | null;
    potentialCapacityKwp: number | null;
    implementedCapacityKwp: number | null;
  }
);

const STAGES: readonly Stage[] = ['ASSESSED', 'FEASIBLE', 'RFQ', 'FINANCED', 'SIGNED', 'IMPLEMENTED'];

export function scopedContributions(records: readonly ConsentedRegionalRecord[], scope: RegionalFilter) {
  return records.filter(({ contribution, segment }) => (
    contribution.period === DEMO_PERIOD
    && (scope.zoneId === 'ALL' || contribution.zoneId === scope.zoneId)
    && (scope.segment === 'ALL' || segment === scope.segment)
  )).map(({ contribution }) => contribution);
}

export function aggregateRegional(records: readonly ConsentedRegionalRecord[], filter: RegionalFilter): RegionalAggregate {
  const scope: AggregateScope = { zoneId: filter.zoneId, segment: filter.segment, period: DEMO_PERIOD, synthetic: true };
  const group = scopedContributions(records, scope);
  if (group.length < MIN_GROUP_SIZE) return { ...scope, status: 'suppressed' };

  const stages = group.flatMap(({ stage }) => (stage === undefined ? [] : [stage]));
  const barrierSets = group.flatMap(({ barrierCategory }) => (barrierCategory === undefined ? [] : [new Set(barrierCategory)]));
  const capacities = group.flatMap(({ capacityKwp }) => (capacityKwp === undefined ? [] : [capacityKwp]));
  const capacityWithStage = group.filter(({ capacityKwp, stage }) => capacityKwp !== undefined && stage !== undefined);
  const atLeast = (stage: Stage) => stages.filter((value) => STAGES.indexOf(value) >= STAGES.indexOf(stage)).length;

  return {
    ...scope,
    status: 'available',
    groupCount: group.length,
    stages: stages.length < MIN_GROUP_SIZE ? null : {
      denominator: stages.length,
      feasible: atLeast('FEASIBLE'),
      rfq: atLeast('RFQ'),
      financingArranged: atLeast('FINANCED'),
      signed: atLeast('SIGNED'),
      implemented: atLeast('IMPLEMENTED'),
    },
    barriers: barrierSets.length < MIN_GROUP_SIZE ? null : {
      denominator: barrierSets.length,
      counts: {
        FINANCE: barrierSets.filter((set) => set.has('FINANCE')).length,
        LANDLORD: barrierSets.filter((set) => set.has('LANDLORD')).length,
        POLICY: barrierSets.filter((set) => set.has('POLICY')).length,
        TECHNICAL: barrierSets.filter((set) => set.has('TECHNICAL')).length,
      },
      withMultipleBarriers: barrierSets.filter((set) => set.size > 1).length,
    },
    potentialCapacityKwp: capacities.length < MIN_GROUP_SIZE ? null : capacities.reduce((sum, value) => sum + value, 0),
    implementedCapacityKwp: capacityWithStage.length < MIN_GROUP_SIZE ? null : capacityWithStage.reduce(
      (sum, { capacityKwp, stage }) => sum + (stage === 'IMPLEMENTED' ? capacityKwp ?? 0 : 0), 0,
    ),
  };
}

export function regionalAggregateCsv(result: RegionalAggregate): string | null {
  if (result.status === 'suppressed') return null;
  const columns = {
    synthetic: result.synthetic,
    zoneId: result.zoneId,
    segment: result.segment,
    period: result.period,
    groupCount: result.groupCount,
    stageDenominator: result.stages?.denominator,
    feasible: result.stages?.feasible,
    rfq: result.stages?.rfq,
    financingArranged: result.stages?.financingArranged,
    signed: result.stages?.signed,
    implemented: result.stages?.implemented,
    potentialCapacityKwp: result.potentialCapacityKwp,
    implementedCapacityKwp: result.implementedCapacityKwp,
    barrierDenominator: result.barriers?.denominator,
    finance: result.barriers?.counts.FINANCE,
    landlord: result.barriers?.counts.LANDLORD,
    policy: result.barriers?.counts.POLICY,
    technical: result.barriers?.counts.TECHNICAL,
    withMultipleBarriers: result.barriers?.withMultipleBarriers,
  };
  return `${Object.keys(columns).join(',')}\r\n${Object.values(columns).join(',')}\r\n`;
}
