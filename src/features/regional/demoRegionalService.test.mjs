import assert from 'node:assert/strict';
import { after, test } from 'node:test';
import { createServer } from 'vite';

const vite = await createServer({
  configFile: false,
  appType: 'custom',
  server: { middlewareMode: true, ws: false, watch: null },
});
after(() => vite.close());

const { aggregateRegional, regionalAggregateCsv, DEMO_PERIOD } = await vite.ssrLoadModule('/src/features/regional/aggregate.ts');
const { getDemoRegionalAggregate } = await vite.ssrLoadModule('/src/features/regional/demoRegionalService.ts');
const { CONTRIBUTION_FIELDS, createConsentReceipt } = await vite.ssrLoadModule('/src/features/privacy/consent.ts');
const all = { zoneId: 'ALL', segment: 'ALL' };
const receipt = (fields) => createConsentReceipt(fields, '2026-12-05T01:00:00.000Z');

test('consent and revocation match the canonical synthetic totals', () => {
  const optedIn = getDemoRegionalAggregate(all, receipt(CONTRIBUTION_FIELDS));
  assert.equal(optedIn.groupCount, 20);
  assert.deepEqual(optedIn.stages, { denominator: 20, feasible: 8, rfq: 6, financingArranged: 4, signed: 3, implemented: 2 });
  assert.equal(optedIn.potentialCapacityKwp, 4000);
  assert.deepEqual(optedIn.barriers.counts, { FINANCE: 5, LANDLORD: 4, POLICY: 4, TECHNICAL: 2 });

  const privateResult = getDemoRegionalAggregate(all, null);
  assert.equal(privateResult.groupCount, 19);
  assert.deepEqual(privateResult.stages, { denominator: 19, feasible: 7, rfq: 5, financingArranged: 3, signed: 2, implemented: 1 });
  assert.equal(privateResult.potentialCapacityKwp, 3900);
  assert.equal(privateResult.implementedCapacityKwp, 100);
});

test('withheld categories affect neither the relevant metric nor its denominator', () => {
  const selected = receipt(['period', 'capacityKwp']);
  const result = getDemoRegionalAggregate(all, selected);
  assert.equal(result.groupCount, 20);
  assert.equal(result.potentialCapacityKwp, 4000);
  assert.equal(result.stages.denominator, 19);
  assert.equal(result.barriers.denominator, 19);
  assert.equal(result.implementedCapacityKwp, 100);

  const kulai = getDemoRegionalAggregate({ ...all, zoneId: 'ZONE-KULAI' }, selected);
  assert.equal(kulai.groupCount, 9);
  assert.equal(kulai.potentialCapacityKwp, 1900);
  const withoutPeriod = getDemoRegionalAggregate(all, receipt(['capacityKwp']));
  assert.equal(withoutPeriod.groupCount, 19);
});

test('small groups expose only their public scope and have no CSV export', () => {
  const result = getDemoRegionalAggregate({ ...all, segment: 'SMALL_TEST' }, receipt(CONTRIBUTION_FIELDS));
  assert.deepEqual(result, { ...all, segment: 'SMALL_TEST', period: DEMO_PERIOD, synthetic: true, status: 'suppressed' });
  assert.equal(regionalAggregateCsv(result), null);
});

test('five contributors can be reported while an insufficient metric stays blank', () => {
  const records = Array.from({ length: 5 }, (_, index) => ({
    contribution: { period: DEMO_PERIOD, capacityKwp: index < 4 ? 100 : undefined, stage: 'ASSESSED' },
  }));
  const result = aggregateRegional(records, all);
  assert.equal(result.status, 'available');
  assert.equal(result.groupCount, 5);
  assert.equal(result.stages.feasible, 0);
  assert.equal(result.potentialCapacityKwp, null);
  const [header, row] = regionalAggregateCsv({ ...result, companyName: 'Private Company' }).trimEnd().split('\r\n');
  const columns = header.split(',');
  const values = row.split(',');
  assert.equal(values[columns.indexOf('potentialCapacityKwp')], '');
  assert.equal(values[columns.indexOf('feasible')], '0');
  assert.ok(!header.includes('companyName') && !row.includes('Private Company'));
});

const { runPlan } = await vite.ssrLoadModule('/src/features/regional/demoRegionalService.ts');
const { defaults, brief } = await vite.ssrLoadModule('/src/features/regional/intervention.ts');

test('all canonical intervention combinations count each eligible organisation once', async () => {
  const { readFile } = await import('node:fs/promises');
  const fixture = JSON.parse(await readFile(new URL('../../fixtures/maicoaljiaksun.v1.json', import.meta.url), 'utf8'));
  for (const row of fixture.interventionCases) {
    const plan = { ...defaults, budget: row.fundRm, mediation: row.landlordMediation ? 4 : 0, advisory: row.policyAdvisory ? 4 : 0 };
    const result = runPlan(all, receipt(CONTRIBUTION_FIELDS), plan);
    assert.equal(result.allocated, row.allocatedFundingRm);
    assert.equal(result.reached, row.uniqueBusinessesTouched);
    assert.equal(result.newlyReady, row.newlyFeasible);
    assert.equal(result.capacity, row.additionalFeasibleCapacityKwp);
    assert.equal(result.baseline + result.newlyReady, row.newFeasibleTotal);
    assert.deepEqual(result.remaining, row.remainingBarrierCounts);
  }
});

test('lab requires full metric consent, respects zones and withholds small exports', () => {
  assert.equal(runPlan(all, receipt(['period','stage']), defaults).total, 19);
  assert.equal(runPlan(all, receipt(CONTRIBUTION_FIELDS), defaults).total, 20);
  const funding = runPlan(all, null, defaults);
  assert.equal(funding.total, 19);
  assert.equal(funding.newlyReady, 3);
  assert.equal(funding.reached, 5);
  const combined = runPlan(all, null, { ...defaults, mediation: 4 });
  assert.equal(combined.newlyReady, 6);
  assert.equal(combined.capacity, 1050);
  assert.equal(runPlan({ ...all, zoneId: 'ZONE-KULAI' }, null, defaults).total, 9);
  const small = { ...all, segment: 'SMALL_TEST' };
  assert.equal(brief(small, defaults, runPlan(small, null, defaults)), null);
  assert.doesNotMatch(brief(all, defaults, { ...funding, company: 'Private' }), /Private|REG-0/);
  const full = runPlan(all, null, { ...defaults, mediation: 4, advisory: 8, effectiveness: 50, inspections: 2 });
  assert.equal(full.remaining.POLICY, 2);
  assert.equal(full.remaining.TECHNICAL, 0);
});
