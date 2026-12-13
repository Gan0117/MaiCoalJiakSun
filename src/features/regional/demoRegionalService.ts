import { simulate, type Plan } from './intervention';
import { CONTRIBUTION_FIELDS, projectContribution, type ConsentReceipt } from '../privacy/consent';
import { aggregateRegional, DEMO_PERIOD, type ConsentedRegionalRecord, type RegionalAggregate, type RegionalFilter } from './aggregate';
import { CANONICAL_REGIONAL_COHORT } from './canonicalRegionalCohort';

const ENTERPRISE_DEMO_ID = 'REG-01';

/** The demo adapter is the only consumer of the engine-only cohort. */
export function getDemoRegionalAggregate(filter: RegionalFilter, receipt: ConsentReceipt | null): RegionalAggregate {
  return aggregateRegional(consentedRecords(receipt), filter);
}

export function runPlan(filter: RegionalFilter, receipt: ConsentReceipt | null, plan: Plan) {
  return simulate(consentedRecords(receipt), filter, plan);
}

function consentedRecords(receipt: ConsentReceipt | null) {
  return CANONICAL_REGIONAL_COHORT.flatMap<ConsentedRegionalRecord>((row) => {
    // The signed-in demo business is private until the owner grants consent.
    const isEnterpriseDemo = row.id === ENTERPRISE_DEMO_ID;
    const fields = isEnterpriseDemo ? receipt?.fields : row.consented ? CONTRIBUTION_FIELDS : undefined;
    const contribution = projectContribution({
      zoneId: row.zoneId,
      period: DEMO_PERIOD,
      stage: row.stage,
      capacityKwp: row.capacityKwp,
      barrierCategory: row.barriers,
    }, fields);
    if (!contribution) return [];

    // The seed cohort already has synthetic segment consent. The enterprise
    // receipt has no segment field, so that business only enters unsegmented views.
    return [{ contribution, segment: isEnterpriseDemo ? undefined : row.segment }];
  });
}
