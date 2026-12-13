import { beforeEach, describe, expect, it } from 'vitest';
import type { Blocker, ScenarioResult } from '@/contracts/domain';
import { buildReportRecord } from '@/domain/adoption/reports';
import {
  createInitialWorkstreams,
  evaluateApprovalStaleness,
  resolveMilestones,
  transitionWorkstream,
} from '@/domain/adoption/workflow';
import { services } from '@/services';
import { emit } from '@/stores/events';
import { useP04Adoption } from '@/stores/p04Adoption';
import { useP04Monitoring } from '@/stores/p04Monitoring';
import { useP04Sharing } from '@/stores/p04Sharing';
import { resetDemo } from '@/stores/reset';

describe('TC-13: Immutable snapshots, draft approval invalidation & exact-version report reconciliation', () => {
  beforeEach(() => {
    resetDemo();
  });

  it('keeps the approved baseline snapshot SNAP-C-001 deep-frozen and immutable', () => {
    const baseline = useP04Monitoring.getState().baselineSnapshot;
    expect(baseline.id).toBe('SNAP-C-001');
    expect(baseline.status).toBe('APPROVED');
    expect(baseline.installedCapacityKwp).toBe(200);
    expect(Object.isFrozen(baseline)).toBe(true);
    expect(Object.isFrozen(baseline.result)).toBe(true);

    expect(() => {
      (baseline as { installedCapacityKwp: number }).installedCapacityKwp = 300;
    }).toThrow(TypeError);

    // Publishing a new policy version notifies monitoring without mutating SNAP-C-001
    emit({
      type: 'POLICY_VERSION_PUBLISHED',
      priorVersionId: 'ATAP-2026',
      successorVersionId: 'DEMO-POLICY-CHANGE',
    });
    const afterPolicy = useP04Monitoring.getState();
    expect(afterPolicy.baselineSnapshot.installedCapacityKwp).toBe(200);
    expect(afterPolicy.policyStaleNotice?.baselinePreserved).toBe(true);
  });

  it('marks internal approval stale when draft inputs, scenario revision, or policy versions change', async () => {
    await useP04Adoption.getState().loadProjectAdoption('PROJ-A');
    const approval = useP04Adoption.getState().recordInternalApproval('PROJ-A', {
      scenarioId: 'P-LOAN',
      scenarioRevision: 1,
      snapshotId: 'SNAP-A-001',
      calculationVersion: 'MAICOALJIAKSUN-FIXTURE-1.0.0',
      policyVersionIds: ['ATAP-2026', 'SELCO-2026'],
      decision: 'APPROVED_DEMO',
      reviewerRole: 'APPROVER',
      reviewerName: 'Demo Approver',
      reason: 'Approved rev 1 for RFQ preparation.',
      doNothingBaselineSummary: 'RM 600,000/yr grid bill with 0% on-site solar.',
      assumptionsSnapshot: ['1,350 kWh/kWp/yr yield', 'RM 0.45/kWh avoidable tariff'],
      remainingBlockers: ['BLK-CONSENT', 'BLK-FINANCE'],
    });

    expect(approval.isStale).toBe(false);

    // Pure staleness check when revision & capacity change
    const diff = evaluateApprovalStaleness(
      approval,
      {
        scenarioId: 'P-LOAN',
        revision: 2,
        calculationVersion: 'MAICOALJIAKSUN-FIXTURE-1.0.0',
        policyVersionIds: ['ATAP-2026', 'SELCO-2026'],
        capacityKwp: 250,
        upfrontRm: 150000,
        screening: 'CONDITIONAL',
      },
      { capacityKwp: 200, upfrontRm: 120000, screening: 'CONDITIONAL' },
    );
    expect(diff.isStale).toBe(true);
    expect(diff.requiresNewReview).toBe(true);
    expect(diff.changedFields.some((f) => f.field === 'Revision')).toBe(true);
    expect(diff.changedFields.some((f) => f.field === 'Capacity (kWp)')).toBe(true);

    // Store event: SCENARIO_EVALUATED at rev 2 invalidates rev 1 approval
    emit({
      type: 'SCENARIO_EVALUATED',
      projectId: 'PROJ-A',
      scenarioId: 'P-LOAN',
      revision: 2,
    });
    const afterEval = useP04Adoption.getState().byProject['PROJ-A'].approvals[0];
    expect(afterEval.isStale).toBe(true);
    expect(afterEval.supersededByRevision).toBe(2);

    // Fresh approval invalidated by ASSESSMENT_INPUT_CHANGED
    useP04Adoption.getState().recordInternalApproval('PROJ-A', {
      scenarioId: 'P-LOAN',
      scenarioRevision: 2,
      snapshotId: 'SNAP-A-002',
      calculationVersion: 'MAICOALJIAKSUN-FIXTURE-1.0.0',
      policyVersionIds: ['ATAP-2026'],
      decision: 'APPROVED_DEMO',
      reviewerRole: 'APPROVER',
      reviewerName: 'Demo Approver',
      reason: 'Re-approved rev 2.',
      doNothingBaselineSummary: 'Baseline RM 600,000/yr.',
      assumptionsSnapshot: ['200 kWp'],
      remainingBlockers: [],
    });
    emit({
      type: 'ASSESSMENT_INPUT_CHANGED',
      projectId: 'PROJ-A',
      field: 'ownership',
      revision: 3,
    });
    const afterInputEdit = useP04Adoption.getState().byProject['PROJ-A'];
    expect(afterInputEdit.approvals[0].isStale).toBe(true);
    expect(afterInputEdit.staleNotice).toContain('ownership');
    expect(afterInputEdit.landlordProposal?.invalidatedByChange).toBe(true);
  });

  it('reconciles report metrics and version metadata exactly to the evaluated ScenarioResult', async () => {
    const evalResp = await services.evaluateScenario({
      projectId: 'PROJ-A',
      scenarioId: 'P-LOAN',
      revision: 1,
      inputHash: 'FIXTURE',
    });
    const result = evalResp.result as ScenarioResult;
    expect(result).toBeTruthy();

    const report = buildReportRecord({
      templateId: 'BRIEF',
      projectId: 'PROJ-A',
      projectLabel: 'Kulai Precision Components (demo)',
      scenarioResult: result,
      scenarioStatus: 'APPROVED_DEMO',
      policyVersionIds: ['ATAP-2026', 'SELCO-2026'],
      recipientRole: 'APPROVER',
      purpose: 'Internal decision review',
      now: '2026-12-05T10:00:00Z',
    });

    expect(report.scenarioId).toBe(result.scenarioId);
    expect(report.scenarioRevision).toBe(result.revision);
    expect(report.calculationVersion).toBe(result.calculationVersion);
    expect(report.policyVersionIds).toEqual(['ATAP-2026', 'SELCO-2026']);

    const finSection = report.sections.find((s) => s.heading.includes('Financial Indicators'));
    expect(finSection).toBeDefined();
    const rowByLabel = (fragment: string) => finSection!.rows.find((r) => r.label.includes(fragment))?.value;
    expect(rowByLabel('Upfront equity')).toContain('120,000.00');
    expect(rowByLabel('Monthly debt service')).toContain('5,091.14');
    expect(rowByLabel('Gross avoided energy bill')).toContain('103,275.00');
    expect(rowByLabel('Net operating benefit before financing')).toContain('97,275.00');
    expect(rowByLabel('Annual equity cashflow')).toContain('36,181.26');
    expect(rowByLabel('25-year NPV')).toContain('611,626.00');
    expect(report.htmlPreview).toContain('P-LOAN rev 1');
    expect(report.htmlPreview).toContain(result.calculationVersion);
  });

  it('enforces human-only and external-proof gates on adoption workstream transitions', () => {
    const workstreams = createInitialWorkstreams('2026-12-05T09:00:00Z', false);
    const consentWs = workstreams.find((w) => w.id === 'PROPERTY_CONSENT')!;

    const aiAttempt = transitionWorkstream(consentWs, 'APPROVED_DEMO', {
      actor: 'AI',
      hasExternalProof: true,
    });
    expect(aiAttempt.ok).toBe(false);

    const noProofAttempt = transitionWorkstream(consentWs, 'APPROVED_DEMO', {
      actor: 'LANDLORD',
      hasExternalProof: false,
    });
    expect(noProofAttempt.ok).toBe(false);
    expect(noProofAttempt.error).toContain('external evidence');

    const withProof = transitionWorkstream(consentWs, 'APPROVED_DEMO', {
      actor: 'LANDLORD',
      hasExternalProof: true,
    });
    expect(withProof.ok).toBe(true);
    expect(withProof.workstream.status).toBe('APPROVED_DEMO');
  });
});

describe('TC-14: Landlord proposal, 5-year lease gap, restricted view, decline blocker & revocation', () => {
  beforeEach(() => {
    resetDemo();
  });

  it('loads LAND-A with the exact 5-year lease/PPA term gap (2031-12-31 vs 2036-12-31)', async () => {
    await useP04Adoption.getState().loadProjectAdoption('PROJ-A');
    const proposal = useP04Adoption.getState().byProject['PROJ-A'].landlordProposal;
    expect(proposal).not.toBeNull();
    expect(proposal!.id).toBe('LAND-A');
    expect(proposal!.leaseEnd).toBe('2031-12-31');
    expect(proposal!.ppaTermEnd).toBe('2036-12-31');
    expect(proposal!.termGapYears).toBe(5);
  });

  it('excludes bank statements, raw bills, and availableCashRm from landlord restricted view and report', async () => {
    await useP04Adoption.getState().loadProjectAdoption('PROJ-A');
    const proposal = useP04Adoption.getState().byProject['PROJ-A'].landlordProposal!;
    expect(proposal.excludeFields).toEqual(
      expect.arrayContaining(['bank statements', 'raw bills', 'availableCashRm']),
    );

    const grant = useP04Sharing.getState().getGrant('SHARE-LAND-A');
    expect(grant).toBeDefined();
    expect(grant!.recipientRole).toBe('LANDLORD');
    expect(grant!.excludedFields).toEqual(
      expect.arrayContaining(['bankStatements', 'rawBills', 'availableCashRm', 'accountNumber']),
    );

    const evalResp = await services.evaluateScenario({
      projectId: 'PROJ-A',
      scenarioId: 'P-PPA',
      revision: 1,
      inputHash: 'FIXTURE',
    });
    const report = buildReportRecord({
      templateId: 'LANDLORD',
      projectId: 'PROJ-A',
      projectLabel: 'Kulai Precision Components (demo)',
      scenarioResult: evalResp.result,
      scenarioStatus: 'DRAFT',
      policyVersionIds: ['SELCO-2026'],
      recipientRole: 'LANDLORD',
      purpose: 'Property consent review',
      landlordProposal: proposal,
    });

    expect(report.excludedFields).toEqual(
      expect.arrayContaining(['bankStatements', 'rawBills', 'availableCashRm', 'accountNumber']),
    );
    expect(report.sections.some((s) => s.heading.includes('Financial Indicators'))).toBe(false);
    expect(report.htmlPreview).toContain('2031-12-31');
    expect(report.htmlPreview).toContain('2036-12-31');
    expect(report.htmlPreview).toContain('5 years');
    expect(report.htmlPreview).not.toContain('220,000');
    expect(report.htmlPreview).not.toContain('BILL-A-12');
  });

  it('retains the consent blocker when landlord declines LAND-A', async () => {
    const consentBlocker: Blocker = {
      id: 'BLK-CONSENT-LAND-A',
      category: 'CONSENT',
      severity: 'BLOCKING',
      status: 'OPEN',
      ownerRole: 'LANDLORD',
      requiredEvidence: ['Signed landlord written consent covering 5-year lease gap'],
      nextActions: ['Negotiate lease extension or removal terms'],
      affectedScenarioIds: ['P-LOAN', 'P-PPA'],
    };

    await useP04Adoption.getState().loadProjectAdoption('PROJ-A', [consentBlocker]);
    useP04Adoption.getState().respondToLandlordProposal('PROJ-A', 'DECLINED_DEMO', {
      actorRole: 'LANDLORD',
      actorName: 'Demo Landlord',
      note: 'Declined due to 5-year lease/PPA term mismatch.',
    });

    const slice = useP04Adoption.getState().byProject['PROJ-A'];
    expect(slice.landlordProposal?.status).toBe('DECLINED_DEMO');
    const consentWs = slice.workstreams.find((w) => w.id === 'PROPERTY_CONSENT');
    expect(consentWs?.status).toBe('DECLINED_DEMO');
    expect(consentWs?.externalProofRecorded).toBe(false);

    // Recomputing milestones with the still-open consent blocker keeps consent declined and downstream blocked
    const resolved = resolveMilestones(slice.rawMilestones, slice.workstreams, [consentBlocker]);
    const mile3 = resolved.find((m) => m.id === 'MILE-03')!;
    const mile6 = resolved.find((m) => m.id === 'MILE-06')!;
    expect(mile3.status).toBe('DECLINED_DEMO');
    expect(mile3.blockedByBlockerIds).toContain('BLK-CONSENT-LAND-A');
    expect(mile6.status).toBe('BLOCKED');
  });

  it('closes the share grant and logs revocation when revoked', () => {
    const before = useP04Sharing.getState().getGrant('SHARE-LAND-A');
    expect(before?.status).toBe('ACTIVE_DEMO');

    useP04Sharing.getState().revokeShareGrant('SHARE-LAND-A', 'BUSINESS');

    const after = useP04Sharing.getState().getGrant('SHARE-LAND-A');
    expect(after?.status).toBe('REVOKED');
    expect(after?.revokedAt).toBeTruthy();
    expect(useP04Sharing.getState().auditLog[0]?.action).toBe('SHARE_GRANT_REVOKED');
    expect(useP04Sharing.getState().auditLog[0]?.targetId).toBe('SHARE-LAND-A');
  });
});
