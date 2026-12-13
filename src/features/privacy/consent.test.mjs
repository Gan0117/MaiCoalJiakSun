import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createConsentReceipt, projectContribution } from './consent.ts';

const source = {
  zoneId: 'ZONE-KULAI',
  period: '2026-12-DEMO',
  stage: 'ASSESSED',
  capacityKwp: 100.4,
  barrierCategory: ['LANDLORD'],
  bill: 'Unrelated field',
};
const at = '2026-12-05T01:00:00.000Z';

test('an absent or empty consent scope contributes no record', () => {
  assert.equal(projectContribution(source), null);
  assert.equal(projectContribution(source, []), null);
  assert.throws(() => createConsentReceipt([], at), /Select at least one/);
});

test('the projection omits unselected and unsupported fields', () => {
  const receipt = createConsentReceipt(['capacityKwp', 'bill', 'capacityKwp'], at);
  assert.deepEqual(receipt.fields, ['capacityKwp']);
  assert.deepEqual(projectContribution(source, receipt.fields), { capacityKwp: 100 });
});
