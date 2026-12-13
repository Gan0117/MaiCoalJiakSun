import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { RegionalAggregateDto, ReportTemplateId } from '@/contracts/p04';
import {
  buildReportRecord,
  escapeHtml,
  filterAccessibleReports,
  REPORT_TEMPLATES,
  resolveAccessiblePreviewReport,
} from '@/domain/adoption/reports';
import { services } from '@/services';
import { useP04Adoption } from '@/stores/p04Adoption';
import { useP04Copilot } from '@/stores/p04Copilot';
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

describe('TC-23 & TC-24: All 9 report templates, XSS escaping, redaction, REGIONAL suppression, localStorage & resetDemo()', () => {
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

  it('generates all 9 report templates with version metadata, disclaimers, and print HTML', async () => {
    expect(REPORT_TEMPLATES).toHaveLength(9);

    const evalResp = await services.evaluateScenario({
      projectId: 'PROJ-A',
      scenarioId: 'P-LOAN',
      revision: 1,
      inputHash: 'FIXTURE',
    });
    await useP04Adoption.getState().loadProjectAdoption('PROJ-A');
    const rfqDraft = useP04Adoption.getState().byProject['PROJ-A'].rfqDraft;
    const fin = await services.getFinanceApplication('PROJ-A');
    const landlord = await services.getLandlordProposal('PROJ-A');
    const observations = await services.getMonitoringObservations('PROJ-C');
    const aggregates = await services.getRegionalAggregates({ role: 'REGIONAL' });
    const allAgg = aggregates.find((a) => a.zoneId === 'ALL')!;

    const expectedIds: ReportTemplateId[] = [
      'BRIEF',
      'TECHNICAL',
      'LANDLORD',
      'RFQ',
      'FINANCE',
      'COMPLIANCE',
      'ESG',
      'MONITOR',
      'REGIONAL',
    ];

    for (const templateId of expectedIds) {
      const report = buildReportRecord({
        templateId,
        projectId: templateId === 'MONITOR' ? 'PROJ-C' : 'PROJ-A',
        projectLabel: 'Kulai Precision Components (demo)',
        scenarioResult: evalResp.result,
        scenarioStatus: templateId === 'MONITOR' ? 'INSTALLED_SIMULATED' : 'DRAFT',
        policyVersionIds: ['ATAP-2026', 'SELCO-2026'],
        recipientRole: templateId === 'REGIONAL' ? 'REGIONAL' : 'BUSINESS',
        purpose: `Verify ${templateId} export`,
        financeApplication: fin,
        landlordProposal: landlord,
        rfqDraft,
        observations,
        regionalAggregate: allAgg,
      });

      expect(report.templateId).toBe(templateId);
      expect(report.htmlPreview).toContain('<!DOCTYPE html>');
      expect(report.disclaimer.length).toBeGreaterThan(20);
      expect(report.sections.length).toBeGreaterThan(0);
    }
  });

  it('escapes untrusted HTML/XSS payloads in report previews (NFR-020)', async () => {
    const xss = '<script>alert("xss")</script><img src=x onerror=alert(1)>';
    expect(escapeHtml(xss)).toBe(
      '&lt;script&gt;alert(&quot;xss&quot;)&lt;/script&gt;&lt;img src=x onerror=alert(1)&gt;',
    );

    const evalResp = await services.evaluateScenario({
      projectId: 'PROJ-A',
      scenarioId: 'P-LOAN',
      revision: 1,
      inputHash: 'FIXTURE',
    });
    const report = buildReportRecord({
      templateId: 'BRIEF',
      projectId: 'PROJ-A',
      projectLabel: `Factory ${xss}`,
      scenarioResult: evalResp.result,
      scenarioStatus: 'DRAFT',
      policyVersionIds: ['ATAP-2026'],
      recipientRole: 'BUSINESS',
      purpose: xss,
    });

    expect(report.htmlPreview).not.toContain('<script>');
    expect(report.htmlPreview).not.toContain('<img ');
    expect(report.htmlPreview).toContain('&lt;script&gt;alert(&quot;xss&quot;)&lt;/script&gt;');
  });

  it('omits raw private fields from redacted exports and honours excludedFields', async () => {
    const evalResp = await services.evaluateScenario({
      projectId: 'PROJ-A',
      scenarioId: 'P-LOAN',
      revision: 1,
      inputHash: 'FIXTURE',
    });

    const redactedBrief = buildReportRecord({
      templateId: 'BRIEF',
      projectId: 'PROJ-A',
      projectLabel: 'Kulai Precision Components (demo)',
      scenarioResult: evalResp.result,
      scenarioStatus: 'DRAFT',
      policyVersionIds: ['ATAP-2026'],
      recipientRole: 'PROVIDER',
      purpose: 'Redacted summary without financials',
      excludedFields: ['financialIndicators', 'bankStatements', 'rawBills', 'availableCashRm'],
    });

    expect(redactedBrief.sections.some((s) => s.heading.includes('Financial Indicators'))).toBe(false);
    expect(redactedBrief.htmlPreview).not.toContain('611,626.00');
    expect(redactedBrief.htmlPreview).not.toContain('5,091.14');

    // LANDLORD default report includes capacity only — never tenant energy consumption/generation
    const landlordProposal = await services.getLandlordProposal('PROJ-A');
    const landlordReport = buildReportRecord({
      templateId: 'LANDLORD',
      projectId: 'PROJ-A',
      projectLabel: 'Kulai Precision Components (demo)',
      scenarioResult: evalResp.result,
      scenarioStatus: 'DRAFT',
      policyVersionIds: ['ATAP-2026'],
      recipientRole: 'LANDLORD',
      purpose: 'Roof consent review',
      landlordProposal,
    });
    expect(landlordReport.htmlPreview).toContain('200 kWp');
    expect(landlordReport.htmlPreview).not.toContain('On-site self-use');
    expect(landlordReport.htmlPreview).not.toContain('Remaining grid import');
    expect(landlordReport.blockers).toHaveLength(0);

    // Unknown groupCount (null) must suppress REGIONAL reports
    const nullGroupRegional = buildReportRecord({
      templateId: 'REGIONAL',
      projectId: 'REGIONAL-AGGREGATE',
      projectLabel: 'Regional',
      scenarioResult: null,
      scenarioStatus: 'DRAFT',
      policyVersionIds: [],
      recipientRole: 'REGIONAL',
      purpose: 'Null count check',
      regionalAggregate: {
        zoneId: 'UNKNOWN_COUNT',
        period: '2026-Q4',
        groupCount: null,
        suppressed: false,
        assessed: null,
        feasible: null,
        rfq: null,
        financingArranged: null,
        signed: null,
        implemented: null,
        potentialCapacityKwp: null,
        verifiedCapacityKwp: null,
        barrierCounts: {},
        synthetic: true,
      },
    });
    expect(nullGroupRegional.suppressed).toBe(true);
  });

  it('enforces aggregate-only REGIONAL report and suppresses groups with count < 5', async () => {
    const aggregates = await services.getRegionalAggregates({ role: 'REGIONAL' });
    const allAgg = aggregates.find((a) => a.zoneId === 'ALL')!;
    const smallAgg = aggregates.find((a) => a.zoneId === 'SMALL_TEST')!;

    const regionalFull = buildReportRecord({
      templateId: 'REGIONAL',
      projectId: 'PROJ-A',
      projectLabel: 'Kulai Precision Components (must not leak)',
      scenarioResult: null,
      scenarioStatus: 'DRAFT',
      policyVersionIds: ['ATAP-2026'],
      recipientRole: 'REGIONAL',
      purpose: 'IRDA regional overview brief',
      regionalAggregate: allAgg,
    });
    expect(regionalFull.suppressed).toBe(false);
    expect(regionalFull.projectId).toBe('REGIONAL-AGGREGATE');
    expect(regionalFull.htmlPreview).not.toContain('Kulai Precision Components');
    expect(regionalFull.htmlPreview).toContain('4,000 kWp');

    const regionalSmall = buildReportRecord({
      templateId: 'REGIONAL',
      projectId: 'PROJ-A',
      projectLabel: 'Should not appear',
      scenarioResult: null,
      scenarioStatus: 'DRAFT',
      policyVersionIds: ['ATAP-2026'],
      recipientRole: 'REGIONAL',
      purpose: 'Small cell test',
      regionalAggregate: smallAgg,
    });
    expect(regionalSmall.suppressed).toBe(true);
    expect(regionalSmall.suppressionReason).toContain('< 5');
    expect(regionalSmall.htmlPreview).toContain('SUPPRESSED');

    // Synthetic groupCount = 4 without suppressed flag is also suppressed
    const underFive: RegionalAggregateDto = { ...allAgg, zoneId: 'CUSTOM-4', groupCount: 4, suppressed: false };
    const suppressedFour = buildReportRecord({
      templateId: 'REGIONAL',
      projectId: 'PROJ-A',
      projectLabel: 'Hidden',
      scenarioResult: null,
      scenarioStatus: 'DRAFT',
      policyVersionIds: [],
      recipientRole: 'REGIONAL',
      purpose: 'Boundary < 5 check',
      regionalAggregate: underFive,
    });
    expect(suppressedFour.suppressed).toBe(true);
  });

  it('writes zero sensitive P4 data to localStorage and restores clean state on resetDemo()', async () => {
    await useP04Adoption.getState().loadProjectAdoption('PROJ-A');
    useP04Adoption.getState().confirmQuoteForDraft('PROJ-A', 'P-LOAN', 'QUOTE-A', 'BUSINESS');
    useP04Adoption.getState().respondToLandlordProposal('PROJ-A', 'GRANTED_DEMO', {
      actorRole: 'LANDLORD',
      actorName: 'Landlord',
      note: 'Demo consent granted',
    });
    useP04Sharing.getState().revokeShareGrant('SHARE-LAND-A', 'BUSINESS');
    useP04Monitoring.getState().reviewRevision('REV-C-002', {
      action: 'DECLINE',
      actorRole: 'APPROVER',
      actorName: 'Director',
      reason: 'Defer expansion',
    });
    await useP04Copilot.getState().sendMessage({
      prompt: 'Compare financing options',
      projectId: 'PROJ-A',
      scenarioId: 'P-LOAN',
      panel: 'finance',
      role: 'BUSINESS',
    });

    // NFR-022: Zero sensitive P4 data written to localStorage
    expect(globalThis.localStorage.length).toBe(0);

    // resetDemo() restores all 4 P4 stores cleanly
    resetDemo();

    expect(useP04Adoption.getState().byProject).toEqual({});
    expect(useP04Adoption.getState().auditLog).toEqual([]);
    expect(useP04Sharing.getState().getGrant('SHARE-LAND-A')?.status).toBe('ACTIVE_DEMO');
    expect(useP04Sharing.getState().auditLog).toEqual([]);
    expect(useP04Monitoring.getState().revisionReviews.find((r) => r.id === 'REV-C-002')?.status).toBe('IN_REVIEW');
    expect(useP04Monitoring.getState().revisionAuditLog).toEqual([]);
    expect(useP04Copilot.getState().threads).toEqual({});
    expect(useP04Copilot.getState().pendingAction).toBeNull();
  });

  it('enforces explicit field allowlist redaction for LANDLORD, MONITOR, and REGIONAL and isolates REGIONAL history/preview', async () => {
    const evalResp = await services.evaluateScenario({
      projectId: 'PROJ-A',
      scenarioId: 'P-LOAN',
      revision: 1,
      inputHash: 'FIXTURE',
    });
    const landlordProposal = await services.getLandlordProposal('PROJ-A');
    const observations = await services.getMonitoringObservations('PROJ-C');
    const aggregates = await services.getRegionalAggregates({ role: 'REGIONAL' });
    const allAgg = aggregates.find((a) => a.zoneId === 'ALL')!;

    // 1. LANDLORD with empty allowlist (all fields unchecked) must NOT expose tenant energy metrics or capacity
    const emptyLandlord = buildReportRecord({
      templateId: 'LANDLORD',
      projectId: 'PROJ-A',
      projectLabel: 'Kulai Precision Components (demo)',
      scenarioResult: evalResp.result,
      scenarioStatus: 'DRAFT',
      policyVersionIds: ['ATAP-2026'],
      recipientRole: 'LANDLORD',
      purpose: 'Empty allowlist check',
      includedFields: [],
      landlordProposal,
    });
    expect(emptyLandlord.sections).toHaveLength(0);
    expect(emptyLandlord.blockers).toHaveLength(0);
    expect(emptyLandlord.nextSteps).toHaveLength(0);
    expect(emptyLandlord.htmlPreview).not.toContain('On-site self-use');
    expect(emptyLandlord.htmlPreview).not.toContain('Annual generation');
    expect(emptyLandlord.htmlPreview).not.toContain('Remaining grid import');
    expect(emptyLandlord.htmlPreview).not.toContain('200 kWp');

    // 2. MONITOR with only baselineSummary must NOT expose actual, weather-adjusted, or deviation values
    const baselineOnlyMonitor = buildReportRecord({
      templateId: 'MONITOR',
      projectId: 'PROJ-C',
      projectLabel: 'Kulai Precision Components (installed)',
      scenarioResult: evalResp.result,
      scenarioStatus: 'INSTALLED_SIMULATED',
      policyVersionIds: ['ATAP-2026'],
      recipientRole: 'BUSINESS',
      purpose: 'Baseline-only monitor check',
      includedFields: ['baselineSummary'],
      observations,
    });
    expect(baselineOnlyMonitor.sections).toHaveLength(1);
    expect(baselineOnlyMonitor.sections[0].heading).toContain('Baseline Summary');
    expect(baselineOnlyMonitor.htmlPreview).not.toContain('OBS-RAIN');
    expect(baselineOnlyMonitor.htmlPreview).not.toContain('20,000');
    expect(baselineOnlyMonitor.htmlPreview).not.toContain('20,800');
    expect(baselineOnlyMonitor.htmlPreview).not.toContain('-3.85');

    // 3. REGIONAL excluding barrierCounts omits barrier distribution in both sections and HTML while keeping privacy notice
    const regionalNoBarriers = buildReportRecord({
      templateId: 'REGIONAL',
      projectId: 'REGIONAL-AGGREGATE',
      projectLabel: 'Regional Aggregate',
      scenarioResult: null,
      scenarioStatus: 'DRAFT',
      policyVersionIds: [],
      recipientRole: 'REGIONAL',
      purpose: 'Exclude barrierCounts check',
      includedFields: ['regionalAggregates', 'suppressionNotice'],
      excludedFields: ['barrierCounts'],
      regionalAggregate: allAgg,
    });
    expect(regionalNoBarriers.sections.some((s) => s.heading.includes('Regional Aggregate Summary'))).toBe(true);
    expect(regionalNoBarriers.sections.some((s) => s.heading.includes('Barrier Counts'))).toBe(false);
    expect(regionalNoBarriers.sections.some((s) => s.heading.includes('Privacy'))).toBe(true);
    expect(regionalNoBarriers.htmlPreview).not.toContain('Overlapping Barrier Counts');

    // 4. REGIONAL role isolation on report history & active viewingHistoryReport
    const enterpriseBrief = buildReportRecord({
      templateId: 'BRIEF',
      projectId: 'PROJ-A',
      projectLabel: 'Kulai Precision Components (demo)',
      scenarioResult: evalResp.result,
      scenarioStatus: 'DRAFT',
      policyVersionIds: ['ATAP-2026'],
      recipientRole: 'BUSINESS',
      purpose: 'Board brief',
    });
    const mixedHistory = [enterpriseBrief, regionalNoBarriers];
    expect(filterAccessibleReports(mixedHistory, 'REGIONAL').map((r) => r.templateId)).toEqual(['REGIONAL']);
    expect(filterAccessibleReports(mixedHistory, 'BUSINESS')).toHaveLength(2);
    expect(resolveAccessiblePreviewReport(enterpriseBrief, regionalNoBarriers, 'REGIONAL')?.templateId).toBe('REGIONAL');
    expect(resolveAccessiblePreviewReport(enterpriseBrief, regionalNoBarriers, 'BUSINESS')?.templateId).toBe('BRIEF');
    // During a role transition before templateId updates, non-REGIONAL liveReport must NOT leak to REGIONAL
    expect(resolveAccessiblePreviewReport(null, enterpriseBrief, 'REGIONAL')).toBeNull();
    expect(resolveAccessiblePreviewReport(enterpriseBrief, enterpriseBrief, 'REGIONAL')).toBeNull();
  });
});
