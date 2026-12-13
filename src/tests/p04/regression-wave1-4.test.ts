import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { userAnswer } from '@/domain/assessment/fields';
import { compareQuotes, findLowestComparableQuote } from '@/domain/adoption/quotes';
import { buildReportRecord } from '@/domain/adoption/reports';
import {
  canAccessBusinessWorkspace,
  canApproveInternal,
  canMutateProject,
} from '@/features/auth/permissions';
import { usePrivacy } from '@/features/privacy/privacyStore';
import { useSnapshots } from '@/features/studio/snapshots';
import { services } from '@/services';
import { useAssessment } from '@/stores/assessment';
import { useP02Drafts, saveScenarioDraft } from '@/stores/p02Drafts';
import { useP04Adoption } from '@/stores/p04Adoption';
import { useP04Monitoring } from '@/stores/p04Monitoring';
import { useP04Sharing } from '@/stores/p04Sharing';
import { resetDemo } from '@/stores/reset';

function createMemoryStorage(): Storage {
  const map = new Map<string, string>();
  return {
    get length() {
      return map.size;
    },
    clear() {
      map.clear();
    },
    getItem(key: string) {
      return map.has(key) ? map.get(key)! : null;
    },
    key(index: number) {
      return Array.from(map.keys())[index] ?? null;
    },
    removeItem(key: string) {
      map.delete(key);
    },
    setItem(key: string, value: string) {
      map.set(key, String(value));
    },
  };
}

describe('Wave 1–4 Regression Suite: Scope, FSM, Reports, Regional Consent, NFR-022 & Roles', () => {
  const originalLocalStorage = globalThis.localStorage;

  beforeEach(() => {
    Object.defineProperty(globalThis, 'localStorage', {
      value: createMemoryStorage(),
      configurable: true,
      writable: true,
    });
    resetDemo();
  });

  afterEach(() => {
    Object.defineProperty(globalThis, 'localStorage', {
      value: originalLocalStorage,
      configurable: true,
      writable: true,
    });
  });

  it('keeps blank O&M quote as null with MISSING_SCOPE (never coerces to 0)', async () => {
    await useP04Adoption.getState().loadProjectAdoption('PROJ-A');
    const trimmedOm = '   '.trim();
    const parsedOm = trimmedOm === '' ? null : Number(trimmedOm);

    useP04Adoption.getState().addQuote('PROJ-A', {
      id: 'QUOTE-BLANK-OM',
      provider: 'Solar Blank O&M Provider (fictional)',
      isDemoProvider: true,
      capacityKwp: 200,
      equipment: 'Indicative EPC',
      capexRm: 590_000,
      taxesRm: null,
      includedOmYears: 0,
      annualOmAfterIncludedRm: parsedOm,
      workmanshipYears: 5,
      performanceWarrantyYears: 25,
      paymentSchedule: 'Milestone',
      exclusions: [],
      estimatedYieldKwhPerYr: 270_000,
      contractDurationYears: 10,
      expiryDate: '2027-02-01',
      modelType: 'CAPEX',
      status: parsedOm === null ? 'MISSING_SCOPE' : 'INDICATIVE',
      tenYearNominalCapexPlusOmRm: parsedOm !== null ? 590_000 + parsedOm * 10 : null,
      excerpt: 'Blank O&M regression check',
      evidence: {
        id: 'EV-BLANK-OM',
        quality: 'ASSUMED',
        origin: 'DEMO',
        sourceLabel: 'Unit test',
      },
    });

    const saved = useP04Adoption.getState().byProject['PROJ-A'].quotes.find((q) => q.id === 'QUOTE-BLANK-OM')!;
    expect(saved).toBeDefined();
    expect(saved.annualOmAfterIncludedRm).toBeNull();
    expect(saved.status).toBe('MISSING_SCOPE');
    expect(saved.tenYearNominalCapexPlusOmRm).toBeNull();

    const rows = compareQuotes([saved, ...useP04Adoption.getState().byProject['PROJ-A'].quotes.filter((q) => q.id !== 'QUOTE-BLANK-OM')], 200);
    const blankRow = rows.find((r) => r.quote.id === 'QUOTE-BLANK-OM')!;
    expect(blankRow.comparable).toBe(false);
    expect(blankRow.canRankCheapest).toBe(false);
    expect(blankRow.tenYearNominalCapexPlusOmRm).toBeNull();
    expect(blankRow.missingScopeFields.length).toBeGreaterThan(0);
    expect(findLowestComparableQuote(rows)?.quote.id).not.toBe('QUOTE-BLANK-OM');
  });

  it('rejects invalid loan FSM transitions and preserves current state', async () => {
    await useP04Adoption.getState().loadProjectAdoption('PROJ-A');
    const beforeState = useP04Adoption.getState().byProject['PROJ-A'].financeApplication?.state;
    expect(beforeState).toBe('MISSING_DOCUMENTS');

    const res = useP04Adoption.getState().transitionLoan('PROJ-A', 'DECLINED_DEMO', {
      actor: 'FINANCE',
      actorName: 'Demo Lender',
      declineReason: 'Cannot decline before submission',
    });

    expect(res.ok).toBe(false);
    expect(res.error).toBeTruthy();
    expect(useP04Adoption.getState().byProject['PROJ-A'].financeApplication?.state).toBe('MISSING_DOCUMENTS');
  });

  it('renders and toggles all 5 newly wired report fields in both sections and htmlPreview', async () => {
    const evalResp = await services.evaluateScenario({
      projectId: 'PROJ-A',
      scenarioId: 'P-LOAN',
      revision: 1,
      inputHash: 'FIXTURE',
    });
    const fin = await services.getFinanceApplication('PROJ-A');
    const observations = await services.getMonitoringObservations('PROJ-C');

    // 1) TECHNICAL: layoutSummary & loadEvidence
    const techFull = buildReportRecord({
      templateId: 'TECHNICAL',
      projectId: 'PROJ-A',
      projectLabel: 'Kulai Precision Components',
      scenarioResult: evalResp.result,
      scenarioStatus: 'DRAFT',
      policyVersionIds: ['ATAP-2026'],
      recipientRole: 'BUSINESS',
      purpose: 'Technical verification',
    });
    expect(techFull.sections.some((s) => s.heading.includes('Layout Summary'))).toBe(true);
    expect(techFull.sections.some((s) => s.heading.includes('Load Evidence'))).toBe(true);
    expect(techFull.htmlPreview).toContain('Roof Geometry');
    expect(techFull.htmlPreview).toContain('Electricity Demand');

    const techExcluded = buildReportRecord({
      templateId: 'TECHNICAL',
      projectId: 'PROJ-A',
      projectLabel: 'Kulai Precision Components',
      scenarioResult: evalResp.result,
      scenarioStatus: 'DRAFT',
      policyVersionIds: ['ATAP-2026'],
      recipientRole: 'BUSINESS',
      purpose: 'Technical excluded check',
      excludedFields: ['layoutSummary', 'loadEvidence'],
    });
    expect(techExcluded.sections.some((s) => s.heading.includes('Layout Summary'))).toBe(false);
    expect(techExcluded.sections.some((s) => s.heading.includes('Load Evidence'))).toBe(false);
    expect(techExcluded.htmlPreview).not.toContain('Roof Geometry');
    expect(techExcluded.htmlPreview).not.toContain('Electricity Demand');

    // 2) FINANCE: stressTestSummary
    const finFull = buildReportRecord({
      templateId: 'FINANCE',
      projectId: 'PROJ-A',
      projectLabel: 'Kulai Precision Components',
      scenarioResult: evalResp.result,
      scenarioStatus: 'DRAFT',
      policyVersionIds: ['ATAP-2026'],
      recipientRole: 'FINANCE',
      purpose: 'Finance stress check',
      financeApplication: fin,
    });
    expect(finFull.sections.some((s) => s.heading.includes('Downside Sensitivity'))).toBe(true);
    expect(finFull.htmlPreview).toContain('P-LOAN-WORST');

    const finNoStress = buildReportRecord({
      templateId: 'FINANCE',
      projectId: 'PROJ-A',
      projectLabel: 'Kulai Precision Components',
      scenarioResult: evalResp.result,
      scenarioStatus: 'DRAFT',
      policyVersionIds: ['ATAP-2026'],
      recipientRole: 'FINANCE',
      purpose: 'Finance stress omitted',
      financeApplication: fin,
      excludedFields: ['stressTestSummary'],
    });
    expect(finNoStress.sections.some((s) => s.heading.includes('Downside Sensitivity'))).toBe(false);
    expect(finNoStress.htmlPreview).not.toContain('P-LOAN-WORST');

    // 3) COMPLIANCE: requiredDocuments
    const compFull = buildReportRecord({
      templateId: 'COMPLIANCE',
      projectId: 'PROJ-A',
      projectLabel: 'Kulai Precision Components',
      scenarioResult: evalResp.result,
      scenarioStatus: 'DRAFT',
      policyVersionIds: ['ATAP-2026'],
      recipientRole: 'BUSINESS',
      purpose: 'Compliance docs check',
    });
    expect(compFull.sections.some((s) => s.heading.includes('Required External Approvals'))).toBe(true);

    const compNoDocs = buildReportRecord({
      templateId: 'COMPLIANCE',
      projectId: 'PROJ-A',
      projectLabel: 'Kulai Precision Components',
      scenarioResult: evalResp.result,
      scenarioStatus: 'DRAFT',
      policyVersionIds: ['ATAP-2026'],
      recipientRole: 'BUSINESS',
      purpose: 'Compliance docs omitted',
      excludedFields: ['requiredDocuments'],
    });
    expect(compNoDocs.sections.some((s) => s.heading.includes('Required External Approvals'))).toBe(false);

    // 4) MONITOR: baselineSummary toggled independently
    const monFull = buildReportRecord({
      templateId: 'MONITOR',
      projectId: 'PROJ-C',
      projectLabel: 'Installed Reference',
      scenarioResult: evalResp.result,
      scenarioStatus: 'INSTALLED_SIMULATED',
      policyVersionIds: ['ATAP-2026'],
      recipientRole: 'BUSINESS',
      purpose: 'Baseline toggle check',
      observations,
    });
    expect(monFull.sections.some((s) => s.heading.includes('Immutable Approved Baseline Summary'))).toBe(true);

    const monNoBaseline = buildReportRecord({
      templateId: 'MONITOR',
      projectId: 'PROJ-C',
      projectLabel: 'Installed Reference',
      scenarioResult: evalResp.result,
      scenarioStatus: 'INSTALLED_SIMULATED',
      policyVersionIds: ['ATAP-2026'],
      recipientRole: 'BUSINESS',
      purpose: 'Baseline omitted check',
      observations,
      excludedFields: ['baselineSummary'],
    });
    expect(monNoBaseline.sections.some((s) => s.heading.includes('Immutable Approved Baseline Summary'))).toBe(false);
    expect(monNoBaseline.sections.some((s) => s.heading.includes('Observed Performance'))).toBe(true);
  });

  it('revokes REGIONAL ShareGrants and recomputes aggregates on REGIONAL_CONSENT_REVOKED', async () => {
    const grant = useP04Sharing.getState().createShareGrant({
      projectId: 'PROJ-A',
      scenarioId: 'P-LOAN',
      scenarioRevision: 1,
      templateId: 'REGIONAL',
      recipientRole: 'REGIONAL',
      recipientLabel: 'IRDA Analyst (demo)',
      purpose: 'Regional brief test',
      includedFields: ['regionalAggregates'],
      excludedFields: ['companyName', 'rawBills'],
      expiresInDays: 7,
      grantedByRole: 'BUSINESS',
      staticExportDisclaimerAccepted: true,
    });
    expect(useP04Sharing.getState().grants.find((g) => g.id === grant.id)?.status).toBe('ACTIVE_DEMO');

    usePrivacy.getState().grant(['zoneId', 'period', 'stage']);
    usePrivacy.getState().revoke();

    const updatedGrant = useP04Sharing.getState().grants.find((g) => g.id === grant.id);
    expect(updatedGrant?.status).toBe('REVOKED');

    const recomputed = await services.getRegionalAggregates({ role: 'REGIONAL' });
    const allZone = recomputed.find((a) => a.zoneId === 'ALL')!;
    expect(usePrivacy.getState().history.length).toBeGreaterThan(0);
    expect(allZone.groupCount).toBeLessThan(20);
  });

  it('enforces NFR-022: never writes raw bills, bank statements, or financial inputs to localStorage', async () => {
    await useP04Adoption.getState().loadProjectAdoption('PROJ-A');
    expect(useP04Monitoring.getState().observations.length).toBeGreaterThan(0);

    const evalResp = await services.evaluateScenario({
      projectId: 'PROJ-A',
      scenarioId: 'P-LOAN',
      revision: 1,
      inputHash: 'FIXTURE',
    });

    // Save scenario draft, monitoring observation, report record, and Studio snapshot in memory
    const seededInput = evalResp.evaluation?.scenarioInput;
    if (seededInput) {
      saveScenarioDraft('PROJ-A', 'P-LOAN', seededInput);
    }
    expect(Object.keys(useP02Drafts.getState().records).length).toBeGreaterThan(0);

    useP04Monitoring.getState().importObservations([
      {
        periodStart: '2027-07-01',
        periodEnd: '2027-07-31',
        actualKwh: 21_500,
        weatherAdjustedKwh: 22_500,
        baselineKwh: 24_000,
        gridImportKwh: 75_000,
        billRm: 42_123,
        coveragePct: 98,
        unit: 'kWh',
        timezone: 'Asia/Kuala_Lumpur',
        source: 'MANUAL_BILL',
      },
    ]);

    const rpt = buildReportRecord({
      templateId: 'BRIEF',
      projectId: 'PROJ-A',
      projectLabel: 'Kulai Precision Components',
      scenarioResult: evalResp.result,
      scenarioStatus: 'DRAFT',
      policyVersionIds: ['ATAP-2026'],
      recipientRole: 'BUSINESS',
      purpose: 'Memory-only report storage test',
    });
    useP04Adoption.getState().addReportRecord('PROJ-A', rpt);

    const scenarioRes = evalResp.result!;
    expect(scenarioRes).toBeTruthy();

    useSnapshots.getState().save({
      name: 'Memory Snapshot 1',
      projectId: 'PROJ-A',
      scenarioId: 'P-LOAN',
      pathway: null,
      revision: 1,
      edit: { layout: null, overrides: {}, tenure: 'RECORDED' },
      assumptions: {},
      horizonYears: 25,
      policyVersionIds: ['ATAP-2026'],
      tariffVersionId: 'TARIFF-2025',
      calculationVersion: scenarioRes.calculationVersion,
      result: scenarioRes,
    });

    // Update assessment answers & extraction with sensitive keys
    useAssessment.getState().initDraft('PROJ-A', 'EXISTING', {
      availableCashRm: userAnswer(undefined, 999_999, '2026-12-05T00:00:00Z'),
      reserveRm: userAnswer(undefined, 500_000, '2026-12-05T00:00:00Z'),
      monthlyBillRm: userAnswer(undefined, 45_000, '2026-12-05T00:00:00Z'),
    });
    useAssessment.getState().setExtraction(
      'PROJ-A',
      {
        documentId: 'DOC-1',
        label: 'bill.pdf',
        adapter: 'MOCK',
        confirmed: true,
        fields: [
          {
            key: 'accountNumber',
            label: 'Account',
            originalValue: '88001234',
            sourcePage: '1',
            status: 'CONFIRMED',
            confidence: 0.99,
          },
        ],
      },
      [
        {
          id: 'BILL-1',
          period: '2026-10',
          days: 31,
          importKwh: 100_000,
          maximumDemandKw: 300,
          energyComponentRm: 36_000,
          otherChargesFrozenRm: 9_000,
          totalRm: 45_000,
          accountNumber: '88001234',
          tariffLabel: 'E1',
          quality: 'VERIFIED',
        },
      ],
    );

    const serialized = Array.from({ length: globalThis.localStorage.length }, (_, idx) => {
      const k = globalThis.localStorage.key(idx)!;
      return `${k}:${globalThis.localStorage.getItem(k) ?? ''}`;
    }).join('\n');

    expect(serialized).not.toContain('availableCashRm');
    expect(serialized).not.toContain('reserveRm');
    expect(serialized).not.toContain('monthlyBillRm');
    expect(serialized).not.toContain('88001234');
    expect(serialized).not.toContain('QUOTE-A');
    expect(serialized).not.toContain('FIN-A');
    expect(serialized).not.toContain('42123');
    expect(serialized).not.toContain('Memory Snapshot 1');
  });

  it('recomputes downstream diagnosis persistentTriggerMet when earlier fault observation is excluded', () => {
    expect(
      useP04Monitoring.getState().diagnosisEvents.find((d) => d.id === 'DIAG-OBS-FAULT-2')?.persistentTriggerMet,
    ).toBe(true);

    useP04Monitoring.getState().excludeObservation('OBS-FAULT-1', 'Inverter maintenance window');

    expect(useP04Monitoring.getState().triggerSummary.persistentAlertActive).toBe(false);
    expect(
      useP04Monitoring.getState().diagnosisEvents.find((d) => d.id === 'DIAG-OBS-FAULT-2')?.persistentTriggerMet,
    ).toBe(false);
  });

  it('enforces §2 Role Permissions matrix helpers cleanly', () => {
    expect(canAccessBusinessWorkspace('BUSINESS')).toBe(true);
    expect(canAccessBusinessWorkspace('APPROVER')).toBe(true);
    expect(canAccessBusinessWorkspace('REGIONAL')).toBe(false);

    expect(canMutateProject('BUSINESS')).toBe(true);
    expect(canMutateProject('DEVELOPER')).toBe(true);
    expect(canMutateProject('APPROVER')).toBe(false);
    expect(canMutateProject('LANDLORD')).toBe(false);
    expect(canMutateProject('REGIONAL')).toBe(false);

    expect(canApproveInternal('APPROVER')).toBe(true);
    expect(canApproveInternal('BUSINESS')).toBe(true);
    expect(canApproveInternal('LANDLORD')).toBe(false);
    expect(canApproveInternal('REGIONAL')).toBe(false);
  });
});
