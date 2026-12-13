/**
 * Pure domain module for Version-Bound Reports & Redacted Exports (§6.12,
 * FR-080, FR-099, NFR-020, NFR-023, NFR-034).
 * - 9 templates: 7 canonical IDs (BRIEF, RFQ, LANDLORD, FINANCE, ESG, MONITOR,
 *   REGIONAL) + TECHNICAL + COMPLIANCE.
 * - Reconciles exact ScenarioResult metrics; distinguishes avoided bill, net
 *   operating benefit, and annual equity cashflow.
 * - Redaction filter removes excluded fields from both structured sections and
 *   escaped HTML preview.
 * - Aggregate-only REGIONAL guard suppresses groups < 5.
 */
import type { Role, ScenarioResult } from '@/contracts/domain';
import type {
  FinanceApplication,
  LandlordProposal,
  MonitoringObservation,
  QuoteComparisonRow,
  RegionalAggregateDto,
  ReportRecord,
  ReportSection,
  ReportTemplateId,
  ReportTemplateMeta,
  RfqDraft,
} from '@/contracts/p04';

const MYR = new Intl.NumberFormat('en-MY', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const NUM = new Intl.NumberFormat('en-MY', { maximumFractionDigits: 2 });

export function formatRm(value: number | null | undefined): string {
  if (value == null || Number.isNaN(value)) return 'N/A';
  return `RM ${MYR.format(value)}`;
}

export function formatNum(value: number | null | undefined, unit?: string): string {
  if (value == null || Number.isNaN(value)) return 'N/A';
  return unit ? `${NUM.format(value)} ${unit}` : NUM.format(value);
}

/** Escape untrusted text before inserting into HTML output (NFR-020). */
export function escapeHtml(raw: string): string {
  return raw
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export const REPORT_TEMPLATES: readonly ReportTemplateMeta[] = [
  {
    id: 'BRIEF',
    title: 'One-page decision brief',
    scope: 'BUSINESS',
    description: 'Baseline, recommended pathway, financial indicators, blockers and next action — formatted to fit one A4 page.',
    isCanonical: true,
    onePagePrintable: true,
    defaultIncludedFields: ['projectSummary', 'energyMetrics', 'financialIndicators', 'policyStatus', 'blockers', 'nextSteps'],
    defaultExcludedFields: ['rawBills', 'bankStatements', 'accountNumber'],
  },
  {
    id: 'TECHNICAL',
    title: 'Technical feasibility',
    scope: 'BUSINESS',
    description: 'Layout summary, proposed DC/AC capacity, generation model, load evidence and site limitations.',
    isCanonical: false,
    onePagePrintable: false,
    defaultIncludedFields: ['projectSummary', 'layoutSummary', 'energyMetrics', 'loadEvidence', 'limitations'],
    defaultExcludedFields: ['bankStatements', 'availableCashRm', 'accountNumber'],
  },
  {
    id: 'LANDLORD',
    title: 'Property consent proposal',
    scope: 'LANDLORD',
    description: 'Property-specific installation zones, responsibilities, 5-year lease/PPA gap and restoration terms only.',
    isCanonical: true,
    onePagePrintable: false,
    defaultIncludedFields: ['siteSchematic', 'capacity', 'proposalDates', 'responsibilities', 'leaseGapTerms'],
    defaultExcludedFields: ['bankStatements', 'rawBills', 'availableCashRm', 'accountNumber'],
  },
  {
    id: 'RFQ',
    title: 'Request for quotation',
    scope: 'PROVIDER',
    description: 'Comparable technical & commercial scope, capacity range, warranty requirements and selected attachments.',
    isCanonical: true,
    onePagePrintable: false,
    defaultIncludedFields: ['technicalScope', 'siteSummary', 'capacityRange', 'expectedGeneration', 'warrantyRequirements'],
    defaultExcludedFields: ['bankStatements', 'rawBills', 'availableCashRm', 'competingQuotes'],
  },
  {
    id: 'FINANCE',
    title: 'Financing readiness pack',
    scope: 'FINANCE',
    description: 'Project economics, funding gap, debt service, document checklist and sensitivity summary.',
    isCanonical: true,
    onePagePrintable: false,
    defaultIncludedFields: ['projectSummary', 'financialIndicators', 'financingChecklist', 'stressTestSummary', 'blockers'],
    defaultExcludedFields: ['rawBills', 'accountNumber'],
  },
  {
    id: 'COMPLIANCE',
    title: 'Compliance checklist',
    scope: 'BUSINESS',
    description: 'Programme rules, versioned clauses, applicability status, required evidence and external proof gates.',
    isCanonical: false,
    onePagePrintable: false,
    defaultIncludedFields: ['policyStatus', 'ruleChecks', 'requiredDocuments', 'blockers'],
    defaultExcludedFields: ['bankStatements', 'rawBills', 'availableCashRm'],
  },
  {
    id: 'ESG',
    title: 'Projected transition plan (not certified)',
    scope: 'BUSINESS',
    description: 'Projected on-site renewable share and physical emissions method (provisional Peninsular GEF) — not an emissions certificate.',
    isCanonical: true,
    onePagePrintable: false,
    defaultIncludedFields: ['projectSummary', 'energyMetrics', 'renewableShare', 'emissionsMethodology', 'limitations'],
    defaultExcludedFields: ['bankStatements', 'rawBills', 'availableCashRm'],
  },
  {
    id: 'MONITOR',
    title: 'Prediction vs actual and revision',
    scope: 'BUSINESS',
    description: 'Immutable approved baseline vs weather-adjusted expectation vs actual observations, deviations and revision status.',
    isCanonical: true,
    onePagePrintable: false,
    defaultIncludedFields: ['baselineSummary', 'monitoringObservations', 'deviationAnalysis', 'limitations'],
    defaultExcludedFields: ['bankStatements', 'availableCashRm'],
  },
  {
    id: 'REGIONAL',
    title: 'Aggregate-only regional brief',
    scope: 'REGIONAL',
    description: 'Consented aggregate funnel, barrier counts and suppression rules only — zero private enterprise fields.',
    isCanonical: true,
    onePagePrintable: true,
    defaultIncludedFields: ['regionalAggregates', 'barrierCounts', 'suppressionNotice'],
    defaultExcludedFields: ['companyName', 'rawBills', 'accountNumber', 'exactLocation', 'financials', 'contracts'],
  },
] as const;

export interface BuildReportInput {
  templateId: ReportTemplateId;
  projectId: string;
  projectLabel: string;
  scenarioResult: ScenarioResult | null;
  scenarioStatus: 'DRAFT' | 'APPROVED_DEMO' | 'INSTALLED_SIMULATED';
  policyVersionIds: string[];
  recipientRole: Role;
  purpose: string;
  includedFields?: string[];
  excludedFields?: string[];
  avoidedEnergyRateRmPerKwh?: number;
  annualOmRm?: number;
  financeApplication?: FinanceApplication | null;
  landlordProposal?: LandlordProposal | null;
  rfqDraft?: RfqDraft | null;
  quoteRows?: QuoteComparisonRow[];
  observations?: MonitoringObservation[];
  regionalAggregate?: RegionalAggregateDto | null;
  now?: string;
}

function isFieldAllowed(fieldKey: string, included: Set<string>, excluded: Set<string>): boolean {
  if (excluded.has(fieldKey)) return false;
  return included.has(fieldKey);
}

/**
 * Enforce role-based access on report history & active preview (FR-096, NFR-023):
 * REGIONAL users may only access aggregate-only REGIONAL reports.
 */
export function filterAccessibleReports(reports: readonly ReportRecord[], role: Role): ReportRecord[] {
  if (role === 'REGIONAL') {
    return reports.filter((r) => r.templateId === 'REGIONAL');
  }
  return [...reports];
}

export function resolveAccessiblePreviewReport(
  viewingHistoryReport: ReportRecord | null,
  liveReport: ReportRecord,
  role: Role,
): ReportRecord | null {
  if (role === 'REGIONAL') {
    if (viewingHistoryReport && viewingHistoryReport.templateId === 'REGIONAL') {
      return viewingHistoryReport;
    }
    return liveReport.templateId === 'REGIONAL' ? liveReport : null;
  }
  return viewingHistoryReport ?? liveReport;
}

/** Build a deterministic, version-bound, redacted report record with A4 print HTML. */
export function buildReportRecord(input: BuildReportInput): ReportRecord {
  const meta = REPORT_TEMPLATES.find((t) => t.id === input.templateId) ?? REPORT_TEMPLATES[0];
  const generatedAt = input.now ?? new Date().toISOString();
  const includedFields = input.includedFields ?? [...meta.defaultIncludedFields];
  const excludedFields = [...new Set([...meta.defaultExcludedFields, ...(input.excludedFields ?? [])])];
  const incSet = new Set(includedFields);
  const excSet = new Set(excludedFields);

  const res = input.scenarioResult;
  const scenarioId = res?.scenarioId ?? 'N/A';
  const scenarioRevision = res?.revision ?? 1;
  const calculationVersion = res?.calculationVersion ?? 'MAICOALJIAKSUN-FIXTURE-1.0.0';

  // Aggregate-only REGIONAL guard (FR-096, NFR-023)
  if (input.templateId === 'REGIONAL') {
    const agg = input.regionalAggregate;
    const isSuppressed =
      !agg ||
      agg.suppressed ||
      agg.groupCount === null ||
      agg.groupCount === undefined ||
      agg.groupCount < 5;
    const sections: ReportSection[] = [];
    if (isSuppressed) {
      sections.push({
        heading: 'Privacy Suppression Notice',
        rows: [
          { label: 'Zone', value: agg?.zoneId ?? 'Unspecified' },
          { label: 'Status', value: 'SUPPRESSED — insufficient group size (< 5)' },
        ],
        notes: ['All aggregate counts, capacities and barrier distributions are suppressed to prevent small-group identification.'],
      });
    } else {
      if (isFieldAllowed('regionalAggregates', incSet, excSet)) {
        sections.push({
          heading: `Regional Aggregate Summary (${agg.zoneId} · ${agg.period})`,
          rows: [
            { label: 'Consented group count (synthetic)', value: formatNum(agg.groupCount) },
            { label: 'Assessed', value: formatNum(agg.assessed) },
            { label: 'Feasible+', value: formatNum(agg.feasible) },
            { label: 'RFQ+', value: formatNum(agg.rfq) },
            { label: 'Financing arranged+', value: formatNum(agg.financingArranged) },
            { label: 'Signed+', value: formatNum(agg.signed) },
            { label: 'Implemented (demo)', value: formatNum(agg.implemented) },
            { label: 'Candidate capacity', value: formatNum(agg.potentialCapacityKwp, 'kWp') },
            { label: 'Demo installed capacity', value: formatNum(agg.verifiedCapacityKwp, 'kWp') },
          ],
        });
      }
      if (isFieldAllowed('barrierCounts', incSet, excSet)) {
        sections.push({
          heading: 'Overlapping Barrier Counts',
          rows: Object.entries(agg.barrierCounts).map(([k, v]) => ({
            label: k,
            value: formatNum(v),
          })),
        });
      }
      // Always preserve mandatory privacy/suppression notice when explicitly included or when data sections are redacted
      if (isFieldAllowed('suppressionNotice', incSet, excSet) || sections.length === 0) {
        sections.push({
          heading: 'Privacy & Suppression Policy Notice',
          rows: [
            { label: 'Minimum group threshold', value: '5 consented businesses (groups < 5 or unknown count are suppressed)' },
            { label: 'Enterprise field exclusion', value: 'Company names, raw bills, account numbers, exact locations and financials are strictly excluded.' },
          ],
        });
      }
    }

    const disclaimer =
      'Aggregate-only synthetic regional brief (MAICOALJIAKSUN-FIXTURE-1.0.0). Contains zero enterprise raw bills, company names, exact locations or financial records. Not official IRDA statistics.';

    const record: ReportRecord = {
      id: `RPT-REGIONAL-${Date.now()}`,
      templateId: 'REGIONAL',
      title: meta.title,
      projectId: 'REGIONAL-AGGREGATE',
      projectLabel: agg ? `Regional Zone: ${agg.zoneId}` : 'Regional Aggregate',
      scenarioId: 'AGGREGATE',
      scenarioRevision: 1,
      scenarioStatus: 'DRAFT',
      calculationVersion,
      policyVersionIds: input.policyVersionIds,
      generatedAt,
      recipientRole: 'REGIONAL',
      purpose: input.purpose,
      includedFields,
      excludedFields,
      suppressed: isSuppressed,
      suppressionReason: isSuppressed ? 'Group size below privacy threshold (< 5); metrics and export suppressed.' : undefined,
      sections,
      blockers: [],
      nextSteps: isSuppressed ? ['Broaden regional filter to a group of 5 or more consented businesses.'] : ['Review barrier distribution before designing pilot interventions.'],
      limitations: ['Synthetic 20-business regional cohort; not official IRDA survey results.', 'Static exported files cannot be recalled after download.'],
      disclaimer,
      htmlPreview: '',
    };
    record.htmlPreview = buildReportHtml(record, meta.onePagePrintable);
    return record;
  }

  const sections: ReportSection[] = [];
  const avoidedRate = input.avoidedEnergyRateRmPerKwh ?? 0.45;
  const annualOm = input.annualOmRm ?? (res?.capacityKwp.value != null ? res.capacityKwp.value * 30 : null);
  const grossAvoidedBillRm = res?.selfUseKwh.value != null ? res.selfUseKwh.value * avoidedRate : null;
  const netOperatingBenefitRm =
    grossAvoidedBillRm != null && annualOm != null ? grossAvoidedBillRm - annualOm : null;

  if (res && isFieldAllowed('projectSummary', incSet, excSet)) {
    sections.push({
      heading: 'Scenario & Version Summary',
      rows: [
        { label: 'Project', value: `${input.projectLabel} (${input.projectId})` },
        { label: 'Scenario & revision', value: `${res.scenarioId} · rev ${res.revision}` },
        { label: 'Scenario status', value: input.scenarioStatus },
        { label: 'Policy screening', value: res.screening, provenance: res.calculationVersion },
        { label: 'Ready to commit', value: res.readyToCommit ? 'Yes (demo checks passed)' : 'No — blockers open' },
        { label: 'Policy versions', value: input.policyVersionIds.join(', ') || 'None specified' },
      ],
    });
  }

  if (res && input.templateId === 'TECHNICAL' && isFieldAllowed('layoutSummary', incSet, excSet)) {
    sections.push({
      heading: 'Roof Geometry & Array Layout Summary',
      rows: [
        { label: 'Scenario pathway', value: res.scenarioId },
        { label: 'Proposed DC array capacity', value: formatNum(res.capacityKwp.value, 'kWp'), provenance: res.capacityKwp.evidence.quality },
        { label: 'Roof & setback geometry', value: 'GEOM-A roof polygon (parapet & plant clearances enforced)', provenance: 'ASSUMED' },
        { label: 'Export vs curtailment split', value: `${formatNum(res.exportKwh.value, 'kWh/yr')} export / ${formatNum(res.curtailmentKwh.value, 'kWh/yr')} curtailed` },
      ],
    });
  }

  if (res && input.templateId === 'TECHNICAL' && isFieldAllowed('loadEvidence', incSet, excSet)) {
    const estTotalLoad =
      res.selfUseKwh.value != null && res.gridImportKwh.value != null
        ? res.selfUseKwh.value + res.gridImportKwh.value
        : null;
    sections.push({
      heading: 'Electricity Demand & Load Evidence',
      rows: [
        { label: 'Estimated annual demand', value: formatNum(estTotalLoad, 'kWh/yr'), provenance: res.gridImportKwh.evidence.quality },
        { label: 'On-site solar self-use', value: formatNum(res.selfUseKwh.value, 'kWh/yr'), provenance: res.selfUseKwh.evidence.quality },
        { label: 'Remaining grid import', value: formatNum(res.gridImportKwh.value, 'kWh/yr'), provenance: res.gridImportKwh.evidence.quality },
        { label: 'Physical renewable share', value: formatNum(res.renewableSharePct.value, '%'), provenance: res.renewableSharePct.evidence.quality },
      ],
    });
  }

  if (res && isFieldAllowed('energyMetrics', incSet, excSet)) {
    sections.push({
      heading: 'Energy & Capacity Summary',
      rows: [
        { label: 'Proposed DC capacity', value: formatNum(res.capacityKwp.value, 'kWp'), provenance: res.capacityKwp.evidence.quality },
        { label: 'Annual generation', value: formatNum(res.annualGenerationKwh.value, 'kWh/yr'), provenance: res.annualGenerationKwh.evidence.quality },
        { label: 'On-site self-use', value: formatNum(res.selfUseKwh.value, 'kWh/yr'), provenance: res.selfUseKwh.evidence.quality },
        { label: 'Grid export', value: formatNum(res.exportKwh.value, 'kWh/yr'), provenance: res.exportKwh.evidence.quality },
        { label: 'Curtailment', value: formatNum(res.curtailmentKwh.value, 'kWh/yr'), provenance: res.curtailmentKwh.evidence.quality },
        { label: 'Remaining grid import', value: formatNum(res.gridImportKwh.value, 'kWh/yr'), provenance: res.gridImportKwh.evidence.quality },
        { label: 'Physical on-site renewable share', value: formatNum(res.renewableSharePct.value, '%'), provenance: res.renewableSharePct.evidence.quality },
      ],
    });
  } else if (res && isFieldAllowed('capacity', incSet, excSet)) {
    // Capacity-only scope (e.g. LANDLORD default): do NOT expose tenant energy consumption or generation data.
    sections.push({
      heading: 'Proposed System Capacity',
      rows: [
        { label: 'Proposed DC capacity', value: formatNum(res.capacityKwp.value, 'kWp'), provenance: res.capacityKwp.evidence.quality },
      ],
    });
  }

  // Reconcile financial metrics — explicitly separate avoided bill, net operating benefit, and equity cashflow
  if (
    res &&
    input.templateId !== 'LANDLORD' &&
    input.templateId !== 'RFQ' &&
    isFieldAllowed('financialIndicators', incSet, excSet)
  ) {
    sections.push({
      heading: 'Financial Indicators (Reconciled to ScenarioResult)',
      rows: [
        { label: 'Upfront equity / capital outlay', value: formatRm(res.upfrontRm.value), provenance: res.upfrontRm.evidence.quality },
        { label: 'Monthly debt service', value: formatRm(res.monthlyDebtRm.value), provenance: res.monthlyDebtRm.evidence.quality },
        { label: 'Gross avoided energy bill (Year 1 est.)', value: formatRm(grossAvoidedBillRm), provenance: 'ESTIMATED' },
        { label: 'Net operating benefit before financing (Year 1 est.)', value: formatRm(netOperatingBenefitRm), provenance: 'ESTIMATED' },
        { label: 'Annual equity cashflow (Year 1, after O&M & debt)', value: formatRm(res.annualNetRm.value), provenance: res.annualNetRm.evidence.quality },
        { label: '25-year NPV', value: formatRm(res.npvRm.value), provenance: res.npvRm.evidence.quality },
        { label: 'Simple payback', value: res.paybackYears.value != null ? `${NUM.format(res.paybackYears.value)} yrs` : 'Not reached', provenance: res.paybackYears.evidence.quality },
        { label: 'Equity IRR', value: res.irRPercent.value != null ? `${NUM.format(res.irRPercent.value)}%` : 'N/A', provenance: res.irRPercent.evidence.quality },
      ],
      notes: ['Avoided energy bill, net operating benefit (before debt service), and annual equity cashflow are reported separately to prevent double-counting.'],
    });
  }

  if (input.templateId === 'LANDLORD' && input.landlordProposal) {
    const lp = input.landlordProposal;
    const rows: ReportSection['rows'] = [];
    if (isFieldAllowed('capacity', incSet, excSet)) {
      rows.push({ label: 'Proposal ID & status', value: `${lp.id} · ${lp.status}` });
      rows.push({ label: 'Proposed equipment', value: lp.proposedEquipmentSummary });
    }
    if (isFieldAllowed('siteSchematic', incSet, excSet)) {
      rows.push({ label: 'Installation zones', value: lp.installationZones });
    }
    if (isFieldAllowed('proposalDates', incSet, excSet)) {
      rows.push({ label: 'Lease end date', value: lp.leaseEnd });
      rows.push({ label: 'Assumed PPA / term end', value: lp.ppaTermEnd });
    }
    if (isFieldAllowed('leaseGapTerms', incSet, excSet)) {
      rows.push({ label: 'Lease-to-term gap', value: `${lp.termGapYears} years (requires written extension or removal terms)` });
      rows.push({ label: 'End-of-lease restoration', value: lp.endOfLeaseRestoration });
    }
    if (isFieldAllowed('responsibilities', incSet, excSet)) {
      rows.push({ label: 'Roof access & disruptions', value: `${lp.roofAccessTerms} — ${lp.expectedDisruptions}` });
      rows.push({ label: 'Maintenance & insurance', value: lp.maintenanceAndInsurance });
    }
    if (rows.length > 0) {
      sections.push({
        heading: 'Property Consent & Lease Alignment (Limited Landlord Scope)',
        rows,
        notes: ['Excluded by default: bank statements, raw TNB bills, and tenant working capital.'],
      });
    }
  }

  if (input.templateId === 'RFQ' && input.rfqDraft) {
    const rfq = input.rfqDraft;
    const rows: ReportSection['rows'] = [];
    if (isFieldAllowed('technicalScope', incSet, excSet)) {
      rows.push({ label: 'RFQ ID & status', value: `${rfq.id} · ${rfq.status}` });
      rows.push({ label: 'Technical scope', value: rfq.technicalScope });
      rows.push({ label: 'Commercial model preference', value: rfq.commercialModelPreference });
      rows.push({ label: 'Quote submission deadline', value: rfq.quoteDeadline });
    }
    if (isFieldAllowed('siteSummary', incSet, excSet)) {
      rows.push({ label: 'Site summary', value: rfq.siteSummary });
    }
    if (isFieldAllowed('capacityRange', incSet, excSet)) {
      rows.push({ label: 'Capacity range', value: `${rfq.capacityRangeKwp[0]}–${rfq.capacityRangeKwp[1]} kWp DC` });
    }
    if (isFieldAllowed('expectedGeneration', incSet, excSet)) {
      rows.push({ label: 'Expected annual generation', value: formatNum(rfq.expectedAnnualGenerationKwh, 'kWh/yr') });
    }
    if (isFieldAllowed('warrantyRequirements', incSet, excSet)) {
      rows.push({ label: 'Required warranties', value: rfq.requiredWarranties });
    }
    if (rows.length > 0) {
      sections.push({
        heading: 'RFQ Technical & Commercial Scope',
        rows,
      });
    }
  }

  if (
    input.templateId === 'FINANCE' &&
    input.financeApplication &&
    isFieldAllowed('financingChecklist', incSet, excSet)
  ) {
    const fin = input.financeApplication;
    sections.push({
      heading: 'Financing Application & Document Readiness',
      rows: [
        { label: 'Application ID & workflow state', value: `${fin.id} · ${fin.state}` },
        { label: 'Lender (demo)', value: fin.lenderDisplay },
        { label: 'Requested loan principal', value: formatRm(fin.requestedRm) },
        { label: 'Equity contribution', value: formatRm(fin.equityRm) },
        { label: 'Operating reserve maintained', value: formatRm(fin.minOperatingReserveRm) },
        { label: 'External approval recorded', value: fin.approved ? 'Yes (DEMO)' : 'No' },
        { label: 'Funding disbursement', value: fin.disbursementStatus },
        ...fin.documents.map((d) => ({
          label: `Doc: ${d.name}`,
          value: `${d.state}${d.sharedWithLender ? ' (selected for sharing)' : ''}`,
        })),
      ],
    });
  }

  if (
    res &&
    input.templateId === 'FINANCE' &&
    isFieldAllowed('stressTestSummary', incSet, excSet)
  ) {
    const stressedYear1Net = res.annualNetRm.value != null ? res.annualNetRm.value * 0.8 : null;
    sections.push({
      heading: 'Downside Sensitivity & Debt Resilience Summary',
      rows: [
        { label: 'Stress scenario reference', value: 'Prolonged low-weather (-20% yield, P-LOAN-WORST benchmark)', provenance: 'ESTIMATED' },
        { label: 'Stressed Year 1 equity cashflow (est.)', value: formatRm(stressedYear1Net), provenance: 'ESTIMATED' },
        { label: 'Monthly debt service obligation', value: formatRm(res.monthlyDebtRm.value), provenance: res.monthlyDebtRm.evidence.quality },
        ...(input.financeApplication
          ? [{ label: 'Minimum operating reserve preserved', value: formatRm(input.financeApplication.minOperatingReserveRm), provenance: 'ASSUMED' as const }]
          : []),
      ],
    });
  }

  if (
    input.templateId === 'COMPLIANCE' &&
    res &&
    (isFieldAllowed('ruleChecks', incSet, excSet) || isFieldAllowed('policyStatus', incSet, excSet))
  ) {
    sections.push({
      heading: 'Versioned Policy & Rule Checks',
      rows: res.ruleChecks.map((rc) => ({
        label: `${rc.ruleId} (${rc.versionId})`,
        value: `${rc.status} — ${rc.explanation}`,
      })),
      notes: ['Policy screening is illustrative only; official eligibility requires SEDA / ST / TNB verification.'],
    });
  }

  if (
    input.templateId === 'COMPLIANCE' &&
    isFieldAllowed('requiredDocuments', incSet, excSet)
  ) {
    const openBlockers = (res?.blockers ?? []).filter((b) => b.status !== 'RESOLVED');
    sections.push({
      heading: 'Required External Approvals & Evidence Documents',
      rows: [
        { label: 'SEDA Malaysia (Solar ATAP)', value: 'Programme eligibility & quota confirmation required externally' },
        { label: 'Suruhanjaya Tenaga (ST)', value: 'SELCO licensing & Registered Electrical Engineer endorsement' },
        { label: 'Tenaga Nasional Berhad (TNB)', value: 'Bi-directional meter & technical connection study approval' },
        ...(openBlockers.length > 0
          ? openBlockers.map((b) => ({
              label: `Open blocker evidence (${b.id})`,
              value: b.nextActions[0] ?? b.category,
            }))
          : [{ label: 'Open project blockers', value: 'No open blockers remaining for this snapshot revision' }]),
      ],
    });
  }

  if (
    input.templateId === 'ESG' &&
    res &&
    (isFieldAllowed('renewableShare', incSet, excSet) || isFieldAllowed('emissionsMethodology', incSet, excSet))
  ) {
    const avoidedCo2Kg = res.selfUseKwh.value != null ? res.selfUseKwh.value * 0.74 : null;
    const rows: ReportSection['rows'] = [];
    if (isFieldAllowed('renewableShare', incSet, excSet)) {
      rows.push({ label: 'Physical on-site renewable share', value: formatNum(res.renewableSharePct.value, '%') });
      rows.push({ label: 'Contractual procurement claim (tracked separately)', value: formatNum(res.contractualClaimPct?.value ?? 0, '%') });
    }
    if (isFieldAllowed('emissionsMethodology', incSet, excSet)) {
      rows.push({ label: 'Provisional Peninsular GEF (2024)', value: '0.740 kg CO2e/kWh (ST provisional)' });
      rows.push({ label: 'Illustrative annual physical emissions avoided', value: avoidedCo2Kg != null ? `${NUM.format(avoidedCo2Kg / 1000)} tCO2e/yr` : 'N/A' });
    }
    if (rows.length > 0) {
      sections.push({
        heading: 'Projected Renewable Transition & Emissions Method (Not Certified)',
        rows,
        notes: ['This projection is NOT a verified GHG inventory or renewable energy certificate.'],
      });
    }
  }

  if (
    input.templateId === 'MONITOR' &&
    isFieldAllowed('baselineSummary', incSet, excSet)
  ) {
    sections.push({
      heading: 'Immutable Approved Baseline Summary',
      rows: [
        { label: 'Baseline scenario & revision', value: `${scenarioId} · rev ${scenarioRevision}` },
        { label: 'Approved capacity baseline', value: res ? formatNum(res.capacityKwp.value, 'kWp') : '200 kWp (SNAP-C-001)', provenance: res?.capacityKwp.evidence.quality ?? 'ASSUMED' },
        { label: 'Expected annual baseline generation', value: res ? formatNum(res.annualGenerationKwh.value, 'kWh/yr') : '270,000 kWh/yr', provenance: res?.annualGenerationKwh.evidence.quality ?? 'ESTIMATED' },
        { label: 'Baseline immutability rule', value: 'Locked SNAP-C-001 baseline is never mutated by monitoring observations or draft revisions.' },
      ],
    });
  }

  if (
    input.templateId === 'MONITOR' &&
    input.observations &&
    (isFieldAllowed('monitoringObservations', incSet, excSet) ||
      isFieldAllowed('deviationAnalysis', incSet, excSet))
  ) {
    const showObs = isFieldAllowed('monitoringObservations', incSet, excSet);
    const showDev = isFieldAllowed('deviationAnalysis', incSet, excSet);
    sections.push({
      heading: 'Observed Performance vs Immutable Approved Baseline',
      rows: input.observations.map((o) => {
        const parts: string[] = [];
        if (showObs) {
          parts.push(`Baseline ${formatNum(o.baselineKwh, 'kWh')}`, `Actual ${formatNum(o.actualKwh, 'kWh')}`, `Coverage ${o.coveragePct}%`);
        }
        if (showDev) {
          parts.push(
            `Weather-adj ${formatNum(o.weatherAdjustedKwh, 'kWh')}`,
            `Adj Dev ${o.adjustedDeviationPct != null ? `${NUM.format(o.adjustedDeviationPct)}%` : 'N/A'}`,
          );
        }
        return {
          label: `${o.id} (${o.periodStart.slice(0, 7)})`,
          value: parts.join(' | '),
        };
      }),
      notes: ['Approved baseline snapshot remains immutable. Weather-adjusted deviations are diagnostic hypotheses, not causal proof.'],
    });
  }

  const blockers = isFieldAllowed('blockers', incSet, excSet)
    ? (res?.blockers ?? []).map((b) => `[${b.severity}/${b.status}] ${b.id} (${b.category}, owner: ${b.ownerRole})`)
    : [];
  const nextSteps = isFieldAllowed('nextSteps', incSet, excSet)
    ? (res?.blockers ?? [])
        .filter((b) => b.status !== 'RESOLVED')
        .flatMap((b) => b.nextActions)
        .slice(0, 5)
    : [];
  if (nextSteps.length === 0 && isFieldAllowed('nextSteps', incSet, excSet)) {
    nextSteps.push('Confirm versioned assumptions and obtain authorised human sign-off before external commitment.');
  }

  const limitations = [
    ...(res?.limitations ?? []),
    'Prototype calculations use documented demo assumptions and do not constitute official tariff, legal, banking, or engineering advice.',
    'Static exported files cannot be recalled after download.',
  ];

  const disclaimer =
    'DEMO PROTOTYPE OUTPUT — Illustrative calculations only. No bank approval, official policy determination, legal signature, or live utility integration is implied.';

  const record: ReportRecord = {
    id: `RPT-${input.templateId}-${Date.now()}`,
    templateId: input.templateId,
    title: meta.title,
    projectId: input.projectId,
    projectLabel: input.projectLabel,
    scenarioId,
    scenarioRevision,
    scenarioStatus: input.scenarioStatus,
    calculationVersion,
    policyVersionIds: [...input.policyVersionIds],
    generatedAt,
    recipientRole: input.recipientRole,
    purpose: input.purpose,
    includedFields,
    excludedFields,
    suppressed: false,
    sections,
    blockers,
    nextSteps,
    limitations,
    disclaimer,
    htmlPreview: '',
  };
  record.htmlPreview = buildReportHtml(record, meta.onePagePrintable);
  return record;
}

/** Build an XSS-safe, A4 print-ready HTML document for preview or browser print/PDF export. */
export function buildReportHtml(report: ReportRecord, onePagePrintable: boolean): string {
  const sectionHtml = report.sections
    .map((sec) => {
      const rowsHtml = sec.rows
        .map(
          (r) =>
            `<tr><th>${escapeHtml(r.label)}</th><td>${escapeHtml(r.value)}${r.unit ? ` ${escapeHtml(r.unit)}` : ''}${r.provenance ? ` <span class="prov">[${escapeHtml(r.provenance)}]</span>` : ''}</td></tr>`,
        )
        .join('');
      const notesHtml = (sec.notes ?? []).map((n) => `<p class="note">${escapeHtml(n)}</p>`).join('');
      return `<section><h2>${escapeHtml(sec.heading)}</h2><table><tbody>${rowsHtml}</tbody></table>${notesHtml}</section>`;
    })
    .join('');

  const blockersHtml = report.blockers.length
    ? `<section><h2>Unresolved Blockers</h2><ul>${report.blockers.map((b) => `<li>${escapeHtml(b)}</li>`).join('')}</ul></section>`
    : '';

  const nextHtml = report.nextSteps.length
    ? `<section><h2>Next Steps</h2><ul>${report.nextSteps.map((s) => `<li>${escapeHtml(s)}</li>`).join('')}</ul></section>`
    : '';

  const limitsHtml = `<section><h2>Assumptions &amp; Limitations</h2><ul>${report.limitations.map((l) => `<li>${escapeHtml(l)}</li>`).join('')}</ul></section>`;

  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8" />
<title>${escapeHtml(report.title)} — ${escapeHtml(report.projectId)}</title>
<style>
  @page { size: A4; margin: ${onePagePrintable ? '10mm' : '14mm'}; }
  body { font-family: system-ui, -apple-system, Segoe UI, Roboto, sans-serif; color: #111827; font-size: ${onePagePrintable ? '10.5px' : '12px'}; line-height: 1.4; margin: 0; padding: 16px; }
  header { border-bottom: 2px solid #0f766e; padding-bottom: 8px; margin-bottom: 10px; }
  h1 { font-size: ${onePagePrintable ? '15px' : '18px'}; margin: 0 0 4px 0; }
  .meta { color: #4b5563; font-size: 10px; }
  .banner { background: #fef3c7; border: 1px solid #f59e0b; padding: 6px 8px; margin: 8px 0; font-size: 10px; }
  section { margin-bottom: ${onePagePrintable ? '8px' : '12px'}; break-inside: avoid; }
  h2 { font-size: ${onePagePrintable ? '11.5px' : '13px'}; margin: 0 0 4px 0; color: #0f766e; border-bottom: 1px solid #e5e7eb; padding-bottom: 2px; }
  table { width: 100%; border-collapse: collapse; }
  th, td { text-align: left; padding: 3px 6px; border-bottom: 1px solid #e5e7eb; vertical-align: top; }
  th { width: 38%; color: #374151; font-weight: 600; }
  .prov { color: #6b7280; font-size: 9px; }
  .note { color: #4b5563; font-size: 10px; margin: 4px 0 0 0; font-style: italic; }
  ul { margin: 4px 0; padding-left: 16px; }
  footer { margin-top: 10px; border-top: 1px solid #d1d5db; padding-top: 6px; font-size: 9.5px; color: #4b5563; }
</style>
</head>
<body>
  <header>
    <h1>${escapeHtml(report.title)}</h1>
    <div class="meta">Project: ${escapeHtml(report.projectLabel)} (${escapeHtml(report.projectId)}) · Scenario: ${escapeHtml(report.scenarioId)} rev ${report.scenarioRevision} (${escapeHtml(report.scenarioStatus)}) · Calc: ${escapeHtml(report.calculationVersion)} · Generated: ${escapeHtml(report.generatedAt)}</div>
    <div class="meta">Recipient scope: ${escapeHtml(report.recipientRole)} · Purpose: ${escapeHtml(report.purpose)} · Excluded fields: ${escapeHtml(report.excludedFields.join(', ') || 'None')}</div>
  </header>
  <div class="banner">${escapeHtml(report.disclaimer)}</div>
  ${sectionHtml}
  ${blockersHtml}
  ${nextHtml}
  ${limitsHtml}
  <footer>MaiCoalJiakSun Prototype Export · Report ID: ${escapeHtml(report.id)} · Static exported files cannot be recalled after download.</footer>
</body>
</html>`;
}
