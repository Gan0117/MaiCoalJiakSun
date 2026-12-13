import { beforeEach, describe, expect, it } from 'vitest';
import type { Quote } from '@/contracts/p04';
import {
  compareQuotes,
  computeTenYearPpaObligation,
  findLowestComparableQuote,
} from '@/domain/adoption/quotes';
import {
  LOAN_WORKFLOW_STATES,
  recordLoanDisbursement,
  transitionLoanState,
} from '@/domain/adoption/workflow';
import { services } from '@/services';
import { recentEvents } from '@/stores/events';
import { useP04Adoption } from '@/stores/p04Adoption';
import { resetDemo } from '@/stores/reset';

describe('TC-15: Quotation normalisation, missing scope, P-QUOTE-B sensitivity & draft-only updates', () => {
  beforeEach(() => {
    resetDemo();
  });

  it('normalises QUOTE-A (RM 660,000) and QUOTE-C (RM 661,500) and flags QUOTE-B as MISSING_SCOPE (never cheapest)', async () => {
    const quotes = await services.getQuotes('PROJ-A');
    expect(quotes).toHaveLength(3);

    const rows = compareQuotes(quotes, 200);
    const rowA = rows.find((r) => r.quote.id === 'QUOTE-A')!;
    const rowB = rows.find((r) => r.quote.id === 'QUOTE-B')!;
    const rowC = rows.find((r) => r.quote.id === 'QUOTE-C')!;

    expect(rowA.tenYearNominalCapexPlusOmRm).toBe(660000);
    expect(rowA.comparable).toBe(true);
    expect(rowA.canRankCheapest).toBe(true);

    expect(rowC.tenYearNominalCapexPlusOmRm).toBe(661500);
    expect(rowC.comparable).toBe(true);
    expect(rowC.canRankCheapest).toBe(true);

    // QUOTE-B has lower headline CAPEX (RM 550k) but missing O&M -> null 10-yr total, never ranked cheapest
    expect(rowB.quote.status).toBe('MISSING_SCOPE');
    expect(rowB.tenYearNominalCapexPlusOmRm).toBeNull();
    expect(rowB.comparable).toBe(false);
    expect(rowB.canRankCheapest).toBe(false);
    expect(rowB.missingScopeFields).toContain('Annual O&M after included period');

    const lowest = findLowestComparableQuote(rows);
    expect(lowest?.quote.id).toBe('QUOTE-A');
    expect(lowest?.quote.id).not.toBe('QUOTE-B');
  });

  it('flags capacity mismatch and normalises 10-year PPA energy purchase obligation', () => {
    const ppaQuote: Quote = {
      id: 'QUOTE-PPA-TEST',
      provider: 'Demo PPA Investor',
      isDemoProvider: true,
      capacityKwp: 250,
      equipment: '500 Wp modules',
      capexRm: 0,
      taxesRm: 0,
      includedOmYears: 10,
      annualOmAfterIncludedRm: 0,
      workmanshipYears: 10,
      performanceWarrantyYears: 25,
      paymentSchedule: 'Monthly metered billing',
      exclusions: [],
      estimatedYieldKwhPerYr: 229500,
      contractDurationYears: 10,
      expiryDate: '2027-01-31',
      modelType: 'PPA',
      ppaRateRmPerKwh: 0.35,
      ppaEscalatorPct: 0,
      ppaMinimumPurchaseKwh: 229500,
      status: 'INDICATIVE',
      tenYearNominalCapexPlusOmRm: null,
      excerpt: 'Illustrative PPA',
      evidence: { id: 'E-PPA', quality: 'ASSUMED', origin: 'DEMO', sourceLabel: 'Test' },
    };

    const tenYearPpa = computeTenYearPpaObligation(ppaQuote);
    expect(tenYearPpa).toBeCloseTo(229500 * 0.35 * 10, 2);

    const [row] = compareQuotes([ppaQuote], 200);
    expect(row.capacityMismatch).toBe(true);
    expect(row.capacityDeltaKwp).toBe(50);
    expect(row.comparable).toBe(false);
    expect(row.tenYearPpaObligationRm).toBeCloseTo(803250, 2);
  });

  it('computes P-QUOTE-B 1% O&M sensitivity matching canonical values', async () => {
    await useP04Adoption.getState().loadProjectAdoption('PROJ-A');
    const sens = await useP04Adoption.getState().runQuoteBSensitivity('PROJ-A');

    expect(sens).not.toBeNull();
    expect(sens!.scenarioId).toBe('P-QUOTE-B');
    expect(sens!.quoteId).toBe('QUOTE-B');
    expect(sens!.assumedAnnualOmPct).toBe(1);
    expect(sens!.assumedAnnualOmRm).toBe(5500);
    expect(sens!.upfrontRm).toBeCloseTo(110000, 2);
    expect(sens!.monthlyDebtRm).toBeCloseTo(4666.88, 2);
    expect(sens!.annualNetRm).toBeCloseTo(41772.41, 2);
    expect(sens!.npvRm).toBeCloseTo(665488.95, 2);
    expect(sens!.paybackYears).toBeCloseTo(2.65, 2);
    expect(sens!.irRPercent).toBeCloseTo(38.86, 2);
    expect(sens!.disclaimer).toContain('draft economics only');
  });

  it('updates draft economics only when confirming a quote without mutating approved snapshots', async () => {
    await useP04Adoption.getState().loadProjectAdoption('PROJ-A');
    const approvedBefore = useP04Adoption.getState().recordInternalApproval('PROJ-A', {
      scenarioId: 'P-LOAN',
      scenarioRevision: 1,
      snapshotId: 'SNAP-A-001',
      calculationVersion: 'MAICOALJIAKSUN-FIXTURE-1.0.0',
      policyVersionIds: ['ATAP-2026'],
      decision: 'APPROVED_DEMO',
      reviewerRole: 'APPROVER',
      reviewerName: 'Approver',
      reason: 'Approved baseline rev 1',
      doNothingBaselineSummary: 'Baseline RM 600k/yr',
      assumptionsSnapshot: ['200 kWp @ RM 3,000/kWp'],
      remainingBlockers: [],
    });

    useP04Adoption.getState().confirmQuoteForDraft('PROJ-A', 'P-LOAN', 'QUOTE-A', 'BUSINESS');

    const slice = useP04Adoption.getState().byProject['PROJ-A'];
    expect(slice.selectedQuoteId).toBe('QUOTE-A');
    expect(slice.quotes.find((q) => q.id === 'QUOTE-A')?.status).toBe('SELECTED_FOR_DRAFT');
    // Approved snapshot record itself is untouched
    expect(slice.approvals[0].snapshotId).toBe(approvedBefore.snapshotId);
    expect(slice.approvals[0].scenarioRevision).toBe(1);

    const quoteEvt = recentEvents().find((e) => e.event.type === 'QUOTE_CONFIRMED')?.event;
    expect(quoteEvt).toBeDefined();
    if (quoteEvt?.type === 'QUOTE_CONFIRMED') {
      expect(quoteEvt.snapshotId).toBe('DRAFT-QUOTE-A');
    }
  });
});

describe('TC-16: Finance readiness (FIN-A 3/7), 12-state loan FSM, AI block, disbursement separation & decline recovery', () => {
  beforeEach(() => {
    resetDemo();
  });

  it('loads FIN-A in MISSING_DOCUMENTS with 3/7 received and 4 missing documents', async () => {
    await useP04Adoption.getState().loadProjectAdoption('PROJ-A');
    const fin = useP04Adoption.getState().byProject['PROJ-A'].financeApplication;

    expect(fin).not.toBeNull();
    expect(fin!.id).toBe('FIN-A');
    expect(fin!.state).toBe('MISSING_DOCUMENTS');
    expect(fin!.requestedRm).toBe(480000);
    expect(fin!.equityRm).toBe(120000);
    expect(fin!.monthlyPaymentRm).toBeCloseTo(5091.14, 2);
    expect(fin!.approved).toBe(false);
    expect(fin!.disbursed).toBe(false);
    expect(fin!.disbursementStatus).toBe('NOT_DISBURSED');

    expect(fin!.documents).toHaveLength(7);
    const received = fin!.documents.filter((d) => d.state === 'RECEIVED_DEMO');
    const missing = fin!.documents.filter((d) => d.state === 'MISSING');
    expect(received).toHaveLength(3);
    expect(missing).toHaveLength(4);
  });

  it('enforces the 12-state loan FSM, blocks AI approval/disbursement, and separates acceptance from disbursement', async () => {
    expect(LOAN_WORKFLOW_STATES).toHaveLength(12);

    await useP04Adoption.getState().loadProjectAdoption('PROJ-A');

    // Cannot move to READY_FOR_SUBMISSION while 4 required documents are missing
    const blockedReady = useP04Adoption.getState().transitionLoan('PROJ-A', 'READY_FOR_SUBMISSION', {
      actor: 'BUSINESS',
      actorName: 'Owner',
    });
    expect(blockedReady.ok).toBe(false);
    expect(blockedReady.error).toContain('4 required document(s) still missing');

    // Mark the 4 missing docs received -> auto-advances to READY_FOR_SUBMISSION
    const missingDocs = useP04Adoption
      .getState()
      .byProject['PROJ-A'].financeApplication!.documents.filter((d) => d.state === 'MISSING');
    for (const doc of missingDocs) {
      useP04Adoption.getState().updateFinanceDocument('PROJ-A', doc.id, { state: 'RECEIVED_DEMO' });
    }
    expect(useP04Adoption.getState().byProject['PROJ-A'].financeApplication!.state).toBe('READY_FOR_SUBMISSION');

    // AI cannot submit or approve
    const aiSubmit = useP04Adoption.getState().transitionLoan('PROJ-A', 'SUBMITTED_DEMO', {
      actor: 'AI',
      actorName: 'Copilot',
    });
    expect(aiSubmit.ok).toBe(false);

    // Human progression: READY_FOR_SUBMISSION -> SUBMITTED_DEMO -> UNDER_REVIEW_DEMO -> INDICATIVE_OFFER_DEMO
    expect(
      useP04Adoption.getState().transitionLoan('PROJ-A', 'SUBMITTED_DEMO', { actor: 'BUSINESS', actorName: 'Owner' }).ok,
    ).toBe(true);
    expect(
      useP04Adoption.getState().transitionLoan('PROJ-A', 'UNDER_REVIEW_DEMO', { actor: 'FINANCE', actorName: 'Banker' }).ok,
    ).toBe(true);
    expect(
      useP04Adoption.getState().transitionLoan('PROJ-A', 'INDICATIVE_OFFER_DEMO', { actor: 'FINANCE', actorName: 'Banker' }).ok,
    ).toBe(true);

    // AI cannot approve even with external evidence
    const aiApprove = useP04Adoption.getState().transitionLoan('PROJ-A', 'APPROVED_DEMO', {
      actor: 'AI',
      actorName: 'Copilot',
      externalEvidence: {
        referenceId: 'EXT-001',
        label: 'Letter of offer',
        recordedBy: 'AI',
        recordedAt: '2026-12-06T00:00:00Z',
        isDemo: true,
      },
    });
    expect(aiApprove.ok).toBe(false);

    // Human APPROVED_DEMO without external evidence is rejected
    const noEvidenceApprove = useP04Adoption.getState().transitionLoan('PROJ-A', 'APPROVED_DEMO', {
      actor: 'FINANCE',
      actorName: 'Banker',
    });
    expect(noEvidenceApprove.ok).toBe(false);

    // Human APPROVED_DEMO with external evidence succeeds
    const approved = useP04Adoption.getState().transitionLoan('PROJ-A', 'APPROVED_DEMO', {
      actor: 'FINANCE',
      actorName: 'Banker',
      externalEvidence: {
        referenceId: 'LOO-DEMO-2026-01',
        label: 'Demo Bank A Letter of Offer',
        recordedBy: 'Banker',
        recordedAt: '2026-12-06T00:00:00Z',
        isDemo: true,
      },
    });
    expect(approved.ok).toBe(true);

    // Disbursement before ACCEPTED_DEMO is blocked
    const earlyDisburse = useP04Adoption.getState().recordDisbursement('PROJ-A', 'FINANCE');
    expect(earlyDisburse.ok).toBe(false);

    // Human ACCEPTED_DEMO keeps disbursed=false (separate from disbursement)
    const accepted = useP04Adoption.getState().transitionLoan('PROJ-A', 'ACCEPTED_DEMO', {
      actor: 'APPROVER',
      actorName: 'Director',
    });
    expect(accepted.ok).toBe(true);
    const afterAccept = useP04Adoption.getState().byProject['PROJ-A'].financeApplication!;
    expect(afterAccept.state).toBe('ACCEPTED_DEMO');
    expect(afterAccept.approved).toBe(true);
    expect(afterAccept.disbursed).toBe(false);
    expect(afterAccept.disbursementStatus).toBe('NOT_DISBURSED');

    // AI cannot disburse
    const aiDisburse = recordLoanDisbursement(afterAccept, 'AI');
    expect(aiDisburse.ok).toBe(false);

    // Explicit human disbursement step succeeds
    const disbursed = useP04Adoption.getState().recordDisbursement('PROJ-A', 'FINANCE');
    expect(disbursed.ok).toBe(true);
    const afterDisburse = useP04Adoption.getState().byProject['PROJ-A'].financeApplication!;
    expect(afterDisburse.disbursed).toBe(true);
    expect(afterDisburse.disbursementStatus).toBe('DISBURSED_DEMO');
  });

  it('exposes P-PPA alternative path when loan application is DECLINED_DEMO', async () => {
    await useP04Adoption.getState().loadProjectAdoption('PROJ-A');
    const fin = useP04Adoption.getState().byProject['PROJ-A'].financeApplication!;

    // Complete docs and move to UNDER_REVIEW_DEMO then DECLINED_DEMO
    const readyFin = {
      ...fin,
      state: 'UNDER_REVIEW_DEMO' as const,
      documents: fin.documents.map((d) => ({ ...d, state: 'RECEIVED_DEMO' as const })),
    };
    const declined = transitionLoanState(readyFin, {
      targetState: 'DECLINED_DEMO',
      actor: 'FINANCE',
      actorName: 'Demo Lender',
      declineReason: 'Insufficient collateral coverage in demo underwriting.',
    });

    expect(declined.ok).toBe(true);
    expect(declined.application.state).toBe('DECLINED_DEMO');
    expect(declined.application.approved).toBe(false);
    expect(declined.application.alternativePaths.some((p) => p.scenarioId === 'P-PPA')).toBe(true);
    const ppaAlt = declined.application.alternativePaths.find((p) => p.scenarioId === 'P-PPA')!;
    expect(ppaAlt.upfrontRm).toBe(0);
    expect(ppaAlt.annualNetRm).toBe(22950);
  });
});
