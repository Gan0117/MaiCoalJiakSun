import { MIN_GROUP_SIZE } from '../privacy/consent';
import { DEMO_PERIOD, scopedContributions, type ConsentedRegionalRecord, type RegionalFilter } from './aggregate';

export const barriers = ['FINANCE', 'LANDLORD', 'POLICY', 'TECHNICAL'] as const;
export type Barrier = typeof barriers[number];
export const defaults = { budget: 125000, cap: 25000, mediation: 0, advisory: 0, effectiveness: 100, inspections: 0 };
export type Plan = typeof defaults;

// Work on one record per organisation in stable synthetic cohort order.
// A missing field never means zero blockers or zero capacity.
export function simulate(records: ConsentedRegionalRecord[], filter: RegionalFilter, plan: Plan) {
  const rows = scopedContributions(records, filter).flatMap(({ stage, barrierCategory, capacityKwp }) =>
    stage && barrierCategory && capacityKwp !== undefined ? [{ stage, barrierCategory, capacityKwp }] : []);
  if (rows.length < MIN_GROUP_SIZE) return null;
  const slots: Record<Barrier, number> = {
    FINANCE: plan.cap > 0 ? Math.floor(plan.budget / plan.cap) : 0,
    LANDLORD: plan.mediation,
    POLICY: Math.floor(Math.min(plan.advisory, rows.filter(r => r.barrierCategory.includes('POLICY')).length) * plan.effectiveness / 100),
    TECHNICAL: plan.inspections,
  };
  const before = { FINANCE: 0, LANDLORD: 0, POLICY: 0, TECHNICAL: 0 };
  const remaining = { ...before };
  let reached = 0, newlyReady = 0, capacity = 0, baseline = 0;
  for (const row of rows) {
    if (row.stage !== 'ASSESSED') { baseline++; continue; }
    const blockers = new Set(row.barrierCategory);
    let cleared = 0;
    for (const key of blockers) {
      before[key]++;
      if (slots[key] > 0) {
        slots[key]--;
        cleared++;
      } else remaining[key]++;
    }
    if (!cleared) continue;
    reached++;
    if (cleared === blockers.size) {
      newlyReady++;
      capacity += row.capacityKwp;
    }
  }
  return { total: rows.length, baseline, reached, newlyReady, capacity, before, remaining,
    allocated: (before.FINANCE - remaining.FINANCE) * plan.cap };
}

export function brief(filter: RegionalFilter, plan: Plan, result: ReturnType<typeof simulate>) {
  if (!result) return null;
  const { total, baseline, reached, newlyReady, capacity, allocated, before, remaining } = result;
  const { budget, cap, mediation, advisory, effectiveness, inspections } = plan;
  return JSON.stringify({
    scope: { zone: filter.zoneId, segment: filter.segment, period: DEMO_PERIOD },
    note: 'Synthetic scenario. Readiness only. Full grants in cohort order. Service costs excluded.',
    assumptions: { budgetRm: budget, grantRm: cap, mediation, advisory, effectivenessPct: effectiveness, inspections },
    total, baseline, reached, newlyReady, additionalKwp: capacity, allocatedRm: allocated,
    blockers: barriers.map(key => ({ key, before: before[key], remaining: remaining[key] })),
  }, null, 2);
}
