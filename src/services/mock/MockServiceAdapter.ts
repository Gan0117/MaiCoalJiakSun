/**
 * Deterministic mock adapter over MAICOALJIAKSUN-FIXTURE-1.0.0 (canonical §12).
 * - Configurable latency, abort support and per-method fault injection.
 * - Never invents extraction results for arbitrary files.
 * - evaluateScenario returns frozen results for canonical inputs and a
 *   computed P02 bundle for typed editable drafts.
 */
import type { AcquisitionTask, ExtractedField, ProjectMode, ProjectSummary, Role, ScenarioResult } from '@/contracts/domain';
import type { CanonicalFixture, FixtureBill } from '@/contracts/fixture';
import type {
  CopilotMessage,
  DiagnosisEventRecord,
  ExpansionCase,
  FinanceApplication,
  FundingSourceRecord,
  LandlordProposal,
  MonitoringAlertSettings,
  MonitoringObservation,
  ProviderDirectoryEntry,
  Quote,
  QuoteSensitivityResult,
  RegionalAggregateDto,
  ReportRecord,
  RevisionProposal,
} from '@/contracts/p04';
import { lookupQuoteBSensitivity, type CanonicalFinancialRow } from '@/domain/adoption/quotes';
import { buildReportRecord, type BuildReportInput } from '@/domain/adoption/reports';
import { buildNonExpansionAlternatives } from '@/domain/monitoring/revisions';
import { generateCopilotResponse } from '@/domain/adoption/copilot';
import { usePrivacy } from '@/features/privacy/privacyStore';
import { getDemoRegionalAggregate } from '@/features/regional/demoRegionalService';
import { emit } from '@/stores/events';
import { getFixture } from '@/fixtures/loader';
import type {
  DemoDocument,
  EvaluateRequest,
  EvaluateResponse,
  ExtractionResult,
  MapDefaults,
  MonthlyEnergy,
  MapFeature,
  ObservationSummary,
  PathwayRef,
  PathwayEvaluationContext,
  RoleScope,
  ServiceAdapter,
  ScenarioDraftInput,
  SiteDetail,
  SiteGeometry,
} from '../contracts/ServiceAdapter';
import { nextRequestId, ServiceFailure } from '../errors';
import { buildMapFeatures } from './mapFeatures';
import { evaluateP02Scenario, projectCanonicalScenario, rankFixturePathways } from './p02Projection';
import { buildCanonicalPolicyRegistry, evaluatePolicy, type PolicyVersionRecord } from '@/domain/policy/evaluation';
import { createPolicyDraft, createPolicyRollbackDraft, publishPolicyDraft, recordPolicyTestOutcome, reviewPolicyDraft, submitPolicyDraftForReview, type PolicyDraft, type PolicyTestOutcome } from '@/domain/policy/versions';
import type { RankingObjective } from '@/domain/optimisation/ranking';
import { findPolicyAdminDraft, getPublishedPolicyAdminVersions, readPolicyAdminDrafts, useP02PolicyAdmin } from '@/stores/p02PolicyAdmin';

export type FaultableMethod =
  | 'listProjects'
  | 'getSite'
  | 'getMapFeatures'
  | 'extractDocument'
  | 'enrichAssessment'
  | 'evaluateScenario'
  | 'getQuotes'
  | 'getFinanceApplication'
  | 'getMonitoringObservations'
  | 'sendCopilotMessage'
  | 'generateReport';

export interface MockOptions {
  latencyMs?: number;
}

/** Marker used by callers when inputs equal the frozen fixture inputs. */
export const FIXTURE_INPUT_HASH = 'FIXTURE';

const BUSINESS_ROLES = new Set(['BUSINESS', 'APPROVER', 'DEVELOPER']);
const ACCEPTED_TYPES = ['application/pdf', 'image/png', 'image/jpeg', 'text/csv'];
export const MAX_UPLOAD_BYTES = 10 * 1024 * 1024;

function sleep(ms: number, signal?: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) return reject(new DOMException('Aborted', 'AbortError'));
    if (ms <= 0) return resolve();
    const t = setTimeout(resolve, ms);
    signal?.addEventListener('abort', () => {
      clearTimeout(t);
      reject(new DOMException('Aborted', 'AbortError'));
    });
  });
}

export class MockServiceAdapter implements ServiceAdapter {
  readonly kind = 'mock' as const;
  private fx: CanonicalFixture;
  private latencyMs: number;
  private faults = new Map<FaultableMethod, number>();

  constructor(opts: MockOptions = {}, fixture: CanonicalFixture = getFixture()) {
    this.fx = fixture;
    this.latencyMs = opts.latencyMs ?? 350;
  }

  setLatency(ms: number) {
    this.latencyMs = ms;
  }

  /** Make the next `times` calls of `method` fail (fault injection, NFR-014). */
  injectFault(method: FaultableMethod, times = 1) {
    this.faults.set(method, times);
  }

  clearFaults() {
    this.faults.clear();
  }

  private async gate(method: FaultableMethod | null, signal?: AbortSignal, factor = 1) {
    await sleep(this.latencyMs * factor, signal);
    if (method) {
      const n = this.faults.get(method) ?? 0;
      if (n > 0) {
        this.faults.set(method, n - 1);
        throw new ServiceFailure({ code: 'SERVICE_UNAVAILABLE', message: `Mock ${method} is unavailable (injected fault).`, retryable: true });
      }
    }
  }

  private requireBusiness(scope: RoleScope) {
    if (!BUSINESS_ROLES.has(scope.role)) {
      throw new ServiceFailure({ code: 'FORBIDDEN', message: 'This demo role cannot view enterprise project records.', retryable: false });
    }
  }

  async listProjects(scope: RoleScope): Promise<ProjectSummary[]> {
    await this.gate('listProjects');
    this.requireBusiness(scope);
    return this.fx.projects.map((p) => {
      const site = this.fx.sites.find((s) => s.id === p.siteId)!;
      const evidenceCount = Object.values(site).filter(
        (v) => v && typeof v === 'object' && 'evidence' in v && (v as { evidence: { quality: string } }).evidence.quality !== 'MISSING',
      ).length;
      const result = this.resolveResult(p.id, p.selectedScenarioId);
      return {
        id: p.id,
        siteId: p.siteId,
        mode: p.mode,
        selectedScenarioId: p.selectedScenarioId,
        status: p.status,
        name: site.name,
        siteLabel: p.siteId === 'SITE-B' ? this.fx.publicReferences.futurePark.name : this.fx.publicReferences.existingPark.name,
        owner: 'Demo business owner',
        lifecycleStage: p.status === 'SIMULATED_INSTALLED' ? 'Installed (simulated)' : p.mode === 'FUTURE' ? 'Planning' : 'Assessment',
        lastUpdated: this.fx.asOf,
        evidenceCount,
        blockerCount: result?.blockers.length ?? 0,
        isDemo: true,
      } satisfies ProjectSummary;
    });
  }

  async getSite(siteId: string, scope: RoleScope): Promise<SiteDetail> {
    await this.gate('getSite');
    this.requireBusiness(scope);
    const site = this.fx.sites.find((s) => s.id === siteId);
    if (!site) throw new ServiceFailure({ code: 'NOT_FOUND', message: `Site ${siteId} not found.`, retryable: false });
    const ref = this.fx.publicReferences;
    const isFuture = site.mode === 'FUTURE';
    const publicReferences = isFuture
      ? [
          {
            kind: 'park' as const,
            name: ref.futurePark.name,
            detail: `${ref.futurePark.flagship}; ${ref.futurePark.coordinateKind}`,
            source: ref.futurePark.source,
            disclaimer: 'Public developer context only. EcoWorld is not a partner; plot is simulated.',
          },
        ]
      : [
          {
            kind: 'park' as const,
            name: ref.existingPark.name,
            detail: `IRDA-listed industrial park; ${ref.existingPark.coordinateKind}`,
            source: ref.existingPark.source,
            disclaimer: 'Verified public context for the park, not for the synthetic tenant.',
          },
          {
            kind: 'company' as const,
            name: ref.company.name,
            detail: `${ref.company.industry}. ${ref.company.address}`,
            source: ref.company.source,
            disclaimer: 'Public industry reference only — not a participant. Bills, finance and ownership shown in MaiCoalJiakSun are synthetic and are NOT this company’s data.',
          },
        ];
    const missingEvidence = [
      ...(site.leaseEnd.evidence.quality === 'MISSING' && site.ownership.value === 'RENTED' ? ['Lease end date'] : []),
      'Engineering / land-use / flood approval (authorised GIS + professional review)',
      'Bank offer and investor quotation',
      'Tax / ESG certificate',
      ...(isFuture ? ['TNB account (none yet — future development)', 'Planning approval and land title'] : ['Confirm TNB account owner, tenancy and contracts']),
    ];
    return {
      site,
      context: this.fx.siteContext[siteId] ?? null,
      publicReferences,
      missingEvidence,
      relatedAuthority: isFuture
        ? 'IRDA regional planning context; Kulai–Sedenak — verify PBT at plot level'
        : 'IRDA / Kulai area — verify local authority at plot level',
    };
  }

  async getMapFeatures(scope: RoleScope): Promise<MapFeature[]> {
    await this.gate('getMapFeatures');
    const regional = scope.role === 'REGIONAL';
    const all = buildMapFeatures(this.fx, regional);
    // Regional role receives aggregate + context layers only — no enterprise sites (FR-096).
    if (regional) return all.filter((f) => !f.siteId);
    if (!BUSINESS_ROLES.has(scope.role)) return all.filter((f) => !f.siteId && f.layer !== 'regional-aggregate');
    return all;
  }

  async listDemoDocuments(projectId: string): Promise<DemoDocument[]> {
    await this.gate(null, undefined, 0.3);
    if (projectId !== 'PROJ-A' && projectId !== 'PROJ-C') return [];
    return [
      {
        id: 'DOC-BILL-A-12',
        name: 'Synthetic bill — November 2026 (BILL-A-12).pdf',
        kind: 'TNB_BILL',
        description: 'Single-month bill for OCR review (MD 310 kW)',
        watermark: 'SYNTHETIC DEMO BILL — NOT ISSUED BY TNB',
      },
      {
        id: 'DOC-BILLS-A-HISTORY',
        name: 'Synthetic 12-month bill history (Dec 2025 – Nov 2026).csv',
        kind: 'TNB_BILL',
        description: '12 monthly records used for annual totals',
        watermark: 'SYNTHETIC DEMO DATA — NOT ISSUED BY TNB',
      },
    ];
  }

  async extractDocument(
    req: { demoDocumentId: string } | { fileName: string; mimeType: string; sizeBytes: number },
    signal?: AbortSignal,
  ): Promise<ExtractionResult> {
    await this.gate('extractDocument', signal, 3);
    if ('fileName' in req) {
      if (!ACCEPTED_TYPES.includes(req.mimeType)) {
        throw new ServiceFailure({ code: 'UNSUPPORTED_TYPE', message: 'Only PDF, PNG, JPEG or CSV files are accepted.', retryable: false });
      }
      if (req.sizeBytes > MAX_UPLOAD_BYTES) {
        throw new ServiceFailure({ code: 'FILE_TOO_LARGE', message: 'File exceeds 10 MB.', retryable: false });
      }
      // No OCR inference exists in the prototype — never fabricate fields.
      return {
        documentId: nextRequestId('DOC'),
        adapter: 'MOCK',
        label: 'No extraction available — demo OCR only reads the bundled synthetic bills. Enter values manually.',
        status: 'NO_EXTRACTION',
        fields: [],
        bills: [],
      };
    }
    const bills = [...this.fx.bills];
    if (req.demoDocumentId === 'DOC-BILLS-A-HISTORY') {
      return {
        documentId: req.demoDocumentId,
        adapter: 'MOCK',
        label: 'Demo extraction — synthetic 12-month history, no OCR inference',
        status: 'REVIEW_REQUIRED',
        fields: [],
        bills,
      };
    }
    if (req.demoDocumentId !== this.fx.ocr.documentId) {
      throw new ServiceFailure({ code: 'NOT_FOUND', message: 'Demo document not found.', retryable: false });
    }
    const f = this.fx.ocr.fields;
    const page = 'p.1 (synthetic)';
    const field = (key: string, label: string, value: string | number | null, unit?: string): ExtractedField => ({
      key,
      label,
      originalValue: value,
      unit,
      sourcePage: page,
      status: value === null ? 'UNKNOWN' : 'REVIEW_REQUIRED',
      confidence: this.fx.ocr.confidence,
    });
    return {
      documentId: this.fx.ocr.documentId,
      adapter: 'MOCK',
      label: `Demo extraction — ${this.fx.ocr.sourceLabel}`,
      status: 'REVIEW_REQUIRED',
      fields: [
        field('accountNumber', 'Account reference (masked)', maskAccount(f.accountNumber)),
        field('period', 'Billing period', f.period),
        field('days', 'Billing days', f.days, 'days'),
        field('tariffLabel', 'Tariff label', f.tariffLabel),
        field('importKwh', 'Total import', f.importKwh, 'kWh'),
        field('maximumDemandKw', 'Maximum demand', f.maximumDemandKw, 'kW'),
        field('energyComponentRm', 'Energy charge (model)', f.energyComponentRm, 'RM'),
        field('otherChargesFrozenRm', 'Other charges (frozen model)', f.otherChargesFrozenRm, 'RM'),
        field('totalRm', 'Current charges', f.totalRm, 'RM'),
        field('exportKwh', 'Exported energy', null, 'kWh'),
        field('exportCreditRm', 'Export credit', null, 'RM'),
      ],
      bills,
    };
  }

  async getBills(projectId: string): Promise<FixtureBill[]> {
    await this.gate(null, undefined, 0.3);
    return projectId === 'PROJ-A' || projectId === 'PROJ-C' ? [...this.fx.bills] : [];
  }

  async enrichAssessment(projectId: string, mode: ProjectMode, signal?: AbortSignal): Promise<AcquisitionTask[]> {
    await this.gate('enrichAssessment', signal, 2);
    const date = this.fx.asOf;
    const isFuture = mode === 'FUTURE';
    const hasFixtureBills = projectId === 'PROJ-A' || projectId === 'PROJ-C';
    const site = this.fx.sites.find((s) => s.id === this.fx.projects.find((p) => p.id === projectId)?.siteId);
    return [
      {
        id: 'TASK-BILL',
        label: 'Bill extraction',
        status: isFuture ? 'NOT_AVAILABLE' : hasFixtureBills ? 'NEEDS_REVIEW' : 'NOT_AVAILABLE',
        source: isFuture ? 'Not applicable' : 'Synthetic demo bills',
        method: 'Mock extraction (no OCR inference)',
        date,
        quality: isFuture ? 'MISSING' : 'ASSUMED',
        detail: isFuture ? 'Future development — no existing TNB account or bill required.' : hasFixtureBills ? 'Confirm extracted fields in Documents.' : 'No bill supplied.',
      },
      {
        id: 'TASK-LOCATION',
        label: 'Location matching',
        status: site ? 'COMPLETE' : 'NEEDS_REVIEW',
        source: site?.location.evidence.sourceLabel ?? 'User-drawn site',
        method: 'Public map reference',
        date,
        quality: 'ESTIMATED',
        detail: 'Park-centre / reported marker — not an exact roof or cadastral coordinate.',
      },
      {
        id: 'TASK-FOOTPRINT',
        label: 'Building footprint',
        status: 'COMPLETE',
        source: 'Schematic geometry (GEOM-A / GEOM-B)',
        method: 'Synthetic rectangle',
        date,
        quality: 'ASSUMED',
        detail: 'Not satellite extraction. GIS area is not certified roof area.',
      },
      {
        id: 'TASK-SOLAR',
        label: 'Solar / weather data',
        status: 'FAILED',
        source: 'PVGIS / Global Solar Atlas',
        method: 'Location query',
        date,
        quality: 'MISSING',
        detail: 'PVGIS location call unsuccessful; no live readings. Use the assumed 1,350 kWh/kWp/yr or enter a manual estimate.',
      },
      {
        id: 'TASK-ZONE',
        label: 'Zoning / land-use layer',
        status: 'NOT_AVAILABLE',
        source: 'IRDA GeoSpatial / GeoJohor (authorisation required)',
        method: '—',
        date,
        quality: 'MISSING',
        detail: 'Authorised GIS not obtained. Zoning, flood and land-use remain unknown — not “safe”.',
      },
      {
        id: 'TASK-POLICY',
        label: 'Policy sources',
        status: 'COMPLETE',
        source: 'S-ATAP, S-SELCO, S-GET (partial extracts)',
        method: 'Versioned rule register (P02)',
        date,
        quality: 'VERIFIED',
        detail: 'Partial source-backed extracts; incomplete rules stay UNKNOWN. Screening only, never approval.',
      },
      {
        id: 'TASK-INDUSTRY',
        label: 'Industry assumption',
        status: 'COMPLETE',
        source: 'Demo profile',
        method: 'Four synthetic time blocks per month',
        date,
        quality: 'ASSUMED',
        detail: 'Assumed load profile — not measured interval data; no MD coincidence assumed.',
      },
    ];
  }

  async retryAcquisitionTask(_projectId: string, taskId: string): Promise<AcquisitionTask> {
    await this.gate(null, undefined, 2);
    if (taskId !== 'TASK-SOLAR') {
      throw new ServiceFailure({ code: 'NOT_RETRYABLE', message: 'Task does not support retry.', retryable: false });
    }
    // Truthful: the resource service remains unavailable in this offline prototype.
    return {
      id: 'TASK-SOLAR',
      label: 'Solar / weather data',
      status: 'NOT_AVAILABLE',
      source: 'PVGIS / Global Solar Atlas',
      method: 'Location query (retried)',
      date: this.fx.asOf,
      quality: 'MISSING',
      detail: 'Still unavailable offline. Apply a manual estimate with a reason, or keep the documented 1,350 kWh/kWp/yr assumption.',
    };
  }

  async getFutureDemandCases(projectId: string) {
    await this.gate(null, undefined, 0.3);
    return projectId === 'PROJ-B' ? [...this.fx.futureDemandCases] : [];
  }

  private resolveResult(projectId: string, scenarioId: string): ScenarioResult | null {
    const flat = this.fx.scenarioResults.find((r) => r.scenarioId === scenarioId && r.projectId === projectId);
    if (flat) return flat;
    // Installed project resolves through its snapshot (canonical-data analysis finding).
    const snaps = (this.fx.scenarioSnapshots as { input: { projectId: string }; result: ScenarioResult }[]) ?? [];
    return snaps.find((s) => s.input.projectId === projectId && s.result.scenarioId === scenarioId)?.result ?? null;
  }

  async evaluateScenario(inputRequest: EvaluateRequest, signal?: AbortSignal): Promise<EvaluateResponse> {
    const req = structuredClone(inputRequest);
    await this.gate('evaluateScenario', signal, 2);
    if (req.scenarioInput) {
      if (req.scenarioInput.identity && (req.scenarioInput.identity.projectId !== req.projectId || req.scenarioInput.identity.scenarioId !== req.scenarioId)) throw new RangeError('Scenario input identity does not match the evaluation request.');
      const evaluation = evaluateP02Scenario(this.fx, req.projectId, req.scenarioId, req.revision, req.inputHash, req.scenarioInput, getPublishedPolicyAdminVersions());
      return {
        projectId: req.projectId,
        scenarioId: req.scenarioId,
        revision: req.revision,
        inputHash: req.inputHash,
        source: 'COMPUTED',
        result: evaluation.result,
        evaluation,
        note: 'Computed from the typed P02 scenario draft; figures are illustrative and policy screening is not official approval.',
      };
    }
    if (req.inputHash !== FIXTURE_INPUT_HASH) {
      return {
        projectId: req.projectId,
        scenarioId: req.scenarioId,
        revision: req.revision,
        inputHash: req.inputHash,
        source: 'UNSUPPORTED',
        result: null,
        note: 'A changed hash alone is not an evaluable input. Supply a supported typed scenario draft; previous fixture results are not recalculated.',
      };
    }
    const result = this.resolveResult(req.projectId, req.scenarioId);
    if (!result) {
      return { projectId: req.projectId, scenarioId: req.scenarioId, revision: req.revision, inputHash: req.inputHash, source: 'UNSUPPORTED', result: null, note: 'No canonical result for this project/scenario.' };
    }
    const scenarioInput = projectCanonicalScenario(this.fx, req.projectId, req.scenarioId);
    const evaluation = scenarioInput ? evaluateP02Scenario(this.fx, req.projectId, req.scenarioId, req.revision, req.inputHash, scenarioInput, getPublishedPolicyAdminVersions()) : undefined;
    if (evaluation) evaluation.result.evaluatedAt = result.evaluatedAt;
    return { projectId: req.projectId, scenarioId: req.scenarioId, revision: req.revision, inputHash: req.inputHash, source: 'FIXTURE', result: evaluation?.result ?? result, evaluation, note: 'Canonical fixture result (MAICOALJIAKSUN-FIXTURE-1.0.0); shared P02 detail bundle is computed from its typed inputs.' };
  }

  async getScenarioDraft(projectId: string, scenarioId: string): Promise<ScenarioDraftInput | null> {
    await this.gate(null, undefined, 0.2);
    const input = projectCanonicalScenario(this.fx, projectId, scenarioId);
    return input ? structuredClone(input) : null;
  }

  async getPolicyImpact(versionId: string, scope: RoleScope) {
    await this.gate(null, undefined, 0.2);
    this.requirePolicyAdmin(scope);
    const input = this.fx as unknown as { scenarioInputs: { projectId: string; scenarioId: string; policyVersionIds: string[] }[]; scenarioSnapshots: { id: string; input: { projectId: string; scenarioId: string; policyVersionIds: string[] }; result: { revision: number } }[] };
    return [
      ...input.scenarioInputs.filter(item => item.policyVersionIds.includes(versionId)).map(item => ({ projectId: item.projectId, scenarioId: item.scenarioId, revision: this.resolveResult(item.projectId, item.scenarioId)?.revision ?? 1, snapshotId: null as string | null })),
      ...input.scenarioSnapshots.filter(item => item.input.policyVersionIds.includes(versionId)).map(item => ({ projectId: item.input.projectId, scenarioId: item.input.scenarioId, revision: item.result.revision, snapshotId: item.id })),
    ];
  }

  async listPolicyVersions(): Promise<PolicyVersionRecord[]> {
    await this.gate(null, undefined, 0.2);
    return [...buildCanonicalPolicyRegistry(this.fx.policyVersions, this.fx.sources), ...getPublishedPolicyAdminVersions()].map((item) => ({ ...item, ruleSummaries: [...item.ruleSummaries] }));
  }

  private requirePolicyAdmin(scope: RoleScope): void {
    if (scope.role !== 'POLICY_ADMIN') throw new ServiceFailure({ code: 'FORBIDDEN', message: 'Policy administration requires the POLICY_ADMIN demo role.', retryable: false });
  }

  private requirePolicyDraft(draftId: string): PolicyDraft {
    const draft = findPolicyAdminDraft(draftId);
    if (!draft) throw new ServiceFailure({ code: 'NOT_FOUND', message: `Policy draft ${draftId} was not found.`, retryable: false });
    return draft;
  }

  async listPolicyAdminDrafts(scope: RoleScope): Promise<PolicyDraft[]> {
    await this.gate(null, undefined, 0.2);
    this.requirePolicyAdmin(scope);
    return readPolicyAdminDrafts();
  }

  async createPolicyAdminDraft(args: { baseVersionId: string; versionId: string; authorId: string; ruleSummaries?: string[] }, scope: RoleScope): Promise<PolicyDraft> {
    await this.gate(null, undefined, 0.2);
    this.requirePolicyAdmin(scope);
    const versions = [...buildCanonicalPolicyRegistry(this.fx.policyVersions, this.fx.sources), ...getPublishedPolicyAdminVersions()];
    if (versions.some(item => item.id === args.versionId) || readPolicyAdminDrafts().some(item => item.version.id === args.versionId)) throw new RangeError('Policy version ID already exists.');
    const base = versions.find((item) => item.id === args.baseVersionId) ?? readPolicyAdminDrafts().find((draft) => draft.version.id === args.baseVersionId)?.version;
    if (!base) throw new ServiceFailure({ code: 'NOT_FOUND', message: `Policy version ${args.baseVersionId} was not found.`, retryable: false });
    const draft = createPolicyDraft(base, args.versionId, args.authorId, ['SOURCE_REFERENCE', 'RULE_REGRESSION', 'DETERMINISM'], args.ruleSummaries ? { ruleSummaries: args.ruleSummaries } : {});
    useP02PolicyAdmin.getState().addDraft(draft);
    return draft;
  }

  async runPolicyAdminTests(draftId: string, testerId: string, scope: RoleScope): Promise<PolicyTestOutcome[]> {
    await this.gate(null, undefined, 0.3);
    this.requirePolicyAdmin(scope);
    let draft = this.requirePolicyDraft(draftId);
    const sample = projectCanonicalScenario(this.fx, 'PROJ-A', 'P-LOAN');
    if (!sample) throw new ServiceFailure({ code: 'SERVICE_UNAVAILABLE', message: 'Canonical policy regression input is unavailable.', retryable: false });
    const registry = [...buildCanonicalPolicyRegistry(this.fx.policyVersions, this.fx.sources), ...getPublishedPolicyAdminVersions()];
    const baseVersion = registry.find((item) => item.id === draft.baseVersionId);
    if (!baseVersion) throw new ServiceFailure({ code: 'NOT_FOUND', message: `Base policy ${draft.baseVersionId} was not found.`, retryable: false });
    const referencePass = Boolean(draft.version.sourceUrl && draft.version.authority && draft.version.programme && draft.version.ruleSummaries.length);
    const first = evaluatePolicy(sample.policyInput, draft.version);
    const regressionPass = first.ruleTrace.length > 0 && first.ruleTrace.every((rule) => rule.versionId === draft.version.id);
    const second = evaluatePolicy(sample.policyInput, draft.version);
    const repeatable = JSON.stringify(first) === JSON.stringify(second);
    const details: [string, boolean, string][] = [
      ['SOURCE_REFERENCE', referencePass, referencePass ? 'A source URL, authority, programme and clause summaries are recorded; this is a reference check, not legal verification.' : 'Provide source, authority, programme and clause summary before review.'],
      ['RULE_REGRESSION', regressionPass, regressionPass ? `Deterministic rule evaluation returned ${first.ruleTrace.length} trace item(s) for the canonical sample.` : 'The draft did not produce a policy trace for the canonical sample.'],
      ['DETERMINISM', repeatable, repeatable ? 'Two evaluations of the same input returned identical rule traces.' : 'Repeated evaluations differed for identical inputs.'],
    ];
    const outcomes: PolicyTestOutcome[] = [];
    for (const [testId, passed, detail] of details) {
      draft = recordPolicyTestOutcome(draft, testId, passed, detail, testerId, new Date().toISOString());
      outcomes.push(draft.testOutcomes.find((item) => item.testId === testId)!);
    }
    useP02PolicyAdmin.getState().updateDraft(draft);
    return outcomes;
  }

  async submitPolicyAdminDraft(draftId: string, actorId: string, scope: RoleScope): Promise<PolicyDraft> {
    await this.gate(null, undefined, 0.2);
    this.requirePolicyAdmin(scope);
    const draft = submitPolicyDraftForReview(this.requirePolicyDraft(draftId), actorId, new Date().toISOString());
    useP02PolicyAdmin.getState().updateDraft(draft);
    return draft;
  }

  async reviewPolicyAdminDraft(draftId: string, decision: 'ACCEPT' | 'REJECT', reviewerId: string, notes: string, scope: RoleScope): Promise<PolicyDraft> {
    await this.gate(null, undefined, 0.2);
    this.requirePolicyAdmin(scope);
    const draft = reviewPolicyDraft(this.requirePolicyDraft(draftId), { decision, reviewerId, notes, at: new Date().toISOString() });
    useP02PolicyAdmin.getState().updateDraft(draft);
    return draft;
  }

  async publishPolicyAdminDraft(draftId: string, actorId: string, scope: RoleScope): Promise<PolicyDraft> {
    await this.gate(null, undefined, 0.2);
    this.requirePolicyAdmin(scope);
    const draft = publishPolicyDraft(this.requirePolicyDraft(draftId), actorId, new Date().toISOString());
    useP02PolicyAdmin.getState().updateDraft(draft);
    emit({ type: 'POLICY_VERSION_PUBLISHED', priorVersionId: draft.baseVersionId, successorVersionId: draft.version.id });
    return draft;
  }

  async rollbackPolicyAdminVersion(currentVersionId: string, historicalVersionId: string, successorVersionId: string, authorId: string, scope: RoleScope): Promise<PolicyDraft> {
    await this.gate(null, undefined, 0.2);
    this.requirePolicyAdmin(scope);
    const versions = [...buildCanonicalPolicyRegistry(this.fx.policyVersions, this.fx.sources), ...getPublishedPolicyAdminVersions()];
    const current = versions.find((item) => item.id === currentVersionId);
    const historical = versions.find((item) => item.id === historicalVersionId);
    if (!current || !historical) throw new ServiceFailure({ code: 'NOT_FOUND', message: 'Current or historical policy version was not found.', retryable: false });
    if (versions.some(item => item.id === successorVersionId) || readPolicyAdminDrafts().some(item => item.version.id === successorVersionId)) throw new RangeError('Policy version ID already exists.');
    const draft = createPolicyRollbackDraft(current, historical, successorVersionId, authorId, ['SOURCE_REFERENCE', 'RULE_REGRESSION', 'DETERMINISM']);
    useP02PolicyAdmin.getState().addDraft(draft);
    return draft;
  }

  async enumeratePathways(projectId: string, objective: RankingObjective = 'LIFECYCLE_VALUE', context?: PathwayEvaluationContext) {
    await this.gate(null, undefined, 0.5);
    const { ranking, candidates, evaluations } = rankFixturePathways(this.fx, projectId, objective, context, getPublishedPolicyAdminVersions());
    return { ...ranking, candidates, evaluations };
  }

  async getPathways(projectId: string): Promise<PathwayRef[]> {
    await this.gate(null, undefined, 0.5);
    return projectId === 'PROJ-A' ? this.fx.top3.map((t) => ({ ...t })) : [];
  }

  async getRoadmap(projectId: string) {
    await this.gate(null, undefined, 0.3);
    return projectId === 'PROJ-A' ? this.fx.roadmap.map((r) => ({ ...r })) : [];
  }

  async getObservationSummary(projectId: string): Promise<ObservationSummary[]> {
    await this.gate(null, undefined, 0.3);
    if (projectId !== 'PROJ-C') return [];
    const rows = (this.fx.monitoring as { id: string; periodStart: string; baselineKwh: number | null; weatherAdjustedKwh: number | null; actualKwh: number | null; coveragePct: number }[]) ?? [];
    return rows.map((m) => ({
      id: m.id,
      period: m.periodStart.slice(0, 7),
      baselineKwh: m.baselineKwh,
      weatherAdjustedKwh: m.weatherAdjustedKwh,
      actualKwh: m.actualKwh,
      coveragePct: m.coveragePct,
    }));
  }

  async listSources() {
    await this.gate(null, undefined, 0.2);
    return this.fx.sources.map((s) => ({ ...s }));
  }

  async getMapDefaults(): Promise<MapDefaults> {
    await this.gate(null, undefined, 0.1);
    const d = this.fx.mapDefaults;
    return { center: [d.centerLonLat[0], d.centerLonLat[1]], zoom: d.zoom, siteAZoom: d.siteAZoom, siteBZoom: d.siteBZoom, offlineFallback: d.offlineFallback };
  }

  /** Synthetic building geometry; panel count derived from the selected scenario (capacity ÷ module W). */
  async getMonthlyEnergy(scenarioId: string): Promise<MonthlyEnergy[]> {
    await this.gate(null, undefined, 0.2);
    const all = (this.fx as unknown as { monthlyByScenario?: Record<string, MonthlyEnergy[]> }).monthlyByScenario ?? {};
    return (all[scenarioId] ?? []).map(({ month, label, demandKwh, generationKwh, baselineBillRm, modelBillRm }) => ({ month, label, demandKwh, generationKwh, baselineBillRm, modelBillRm }));
  }

  async getSiteGeometry(siteId: string): Promise<SiteGeometry> {
    await this.gate(null, undefined, 0.3);
    const site = this.fx.sites.find((s) => s.id === siteId);
    const loc = site?.location.value;
    if (!site || !loc) throw new ServiceFailure({ code: 'NOT_FOUND', message: `No geometry for ${siteId}.`, retryable: false });
    const moduleW = Number((this.fx as unknown as { assumptions: { moduleW: number } }).assumptions.moduleW);
    const project = this.fx.projects.find((p) => p.siteId === siteId);
    const result = this.fx.scenarioResults.find((r) => r.projectId === project?.id && r.scenarioId === project?.selectedScenarioId);
    const kwp = result?.capacityKwp.value ?? null;
    const a = (this.fx as unknown as { assumptions: { annualSpecificYield: number; monthlySpecificYield: number[] } }).assumptions;
    const resource = {
      annualSpecificYield: Number(a.annualSpecificYield),
      monthlySpecificYield: a.monthlySpecificYield.map(Number),
      annualDemandKwh: Number(site.annualDemandKwh?.value ?? 0),
      latitude: loc[1],
      label: 'Assumed uniform specific yield and synthetic annual demand (canonical fixture); not measured irradiance or metered load.',
    };
    if (site.mode === 'FUTURE') {
      const g = this.fx.geometryFuture;
      return { siteId, kind: 'FUTURE', anchor: [loc[0], loc[1]], geometry: g, proposedPanelCount: g.scenarioPanelCount, moduleW, obstacleLabel: 'Proposed neighbour block (shading)', resource };
    }
    const g = this.fx.geometry;
    const panels = kwp == null ? 0 : Math.min(g.maxPanels, Math.round((kwp * 1000) / moduleW));
    return { siteId, kind: 'EXISTING', anchor: [loc[0], loc[1]], geometry: g, proposedPanelCount: panels, moduleW, obstacleLabel: 'Rooftop plant / obstacle', resource };
  }

  /* ------------------------------------------------------------------------ */
  /* Package 04 typed mock methods (backed by MAICOALJIAKSUN-FIXTURE-1.0.0)         */
  /* ------------------------------------------------------------------------ */

  async getQuotes(projectId: string, signal?: AbortSignal): Promise<Quote[]> {
    await this.gate('getQuotes', signal, 0.4);
    if (projectId !== 'PROJ-A' && projectId !== 'PROJ-C') return [];
    const raw = (this.fx.quotes as {
      id: string;
      provider: string;
      capacityKwp: number;
      capexRm: number;
      annualOmAfterIncludedRm: number | null;
      includedOmYears: number;
      workmanshipYears: number;
      status: Quote['status'];
      tenYearNominalCapexPlusOmRm: number | null;
    }[]) ?? [];

    return raw.map((q) => ({
      id: q.id,
      provider: q.provider,
      isDemoProvider: true,
      capacityKwp: q.capacityKwp,
      equipment: q.id === 'QUOTE-C' ? 'Tier-1 500 Wp mono-PERC + string inverter + monitoring' : '500 Wp solar PV modules + grid-tied inverter (illustrative)',
      capexRm: q.capexRm,
      taxesRm: q.id === 'QUOTE-B' ? null : 0,
      includedOmYears: q.includedOmYears,
      annualOmAfterIncludedRm: q.annualOmAfterIncludedRm,
      workmanshipYears: q.workmanshipYears,
      performanceWarrantyYears: q.id === 'QUOTE-B' ? null : 25,
      paymentSchedule: q.id === 'QUOTE-B' ? null : '20% deposit / 50% delivery / 30% commissioning (demo)',
      exclusions:
        q.id === 'QUOTE-B'
          ? ['Annual O&M excluded / unspecified', 'Roof structural reinforcement excluded']
          : ['Roof structural reinforcement & utility upgrade fees excluded'],
      estimatedYieldKwhPerYr: 270000,
      contractDurationYears: 10,
      expiryDate: '2027-01-31',
      modelType: 'CAPEX',
      status: q.status,
      tenYearNominalCapexPlusOmRm: q.tenYearNominalCapexPlusOmRm,
      excerpt: `${q.provider}: ${q.capacityKwp} kWp DC turnkey CAPEX RM ${q.capexRm.toLocaleString('en-MY')}; ${q.includedOmYears} yr O&M included; workmanship ${q.workmanshipYears} yrs.`,
      evidence: {
        id: `E-${q.id}`,
        quality: q.status === 'MISSING_SCOPE' ? 'MISSING' : 'ASSUMED',
        origin: 'DEMO',
        sourceLabel: `Fictional quotation fixture (${q.id})`,
        observedAt: this.fx.asOf,
      },
    }));
  }

  async getQuoteBSensitivity(projectId: string, signal?: AbortSignal): Promise<QuoteSensitivityResult | null> {
    await this.gate(null, signal, 0.2);
    if (projectId !== 'PROJ-A' && projectId !== 'PROJ-C') return null;
    const quotes = await this.getQuotes(projectId, signal);
    const quoteB = quotes.find((q) => q.id === 'QUOTE-B');
    if (!quoteB) return null;
    const financials = (this.fx.financialResults as CanonicalFinancialRow[]) ?? [];
    return lookupQuoteBSensitivity(financials, quoteB);
  }

  async getFinanceApplication(projectId: string, signal?: AbortSignal): Promise<FinanceApplication | null> {
    await this.gate('getFinanceApplication', signal, 0.3);
    if (projectId !== 'PROJ-A' && projectId !== 'PROJ-C') return null;
    const raw = this.fx.financeApplication as {
      id: string;
      scenarioId: string;
      state: FinanceApplication['state'];
      requestedRm: number;
      equityRm: number;
      monthlyPaymentRm: number;
      minOperatingReserveRm: number;
      liquidityAfterEquityRm: number;
      cashPurchaseFundingGapRm: number;
      lenderDisplay: string;
      approved: boolean;
      documents: { name: string; state: 'MISSING' | 'RECEIVED_DEMO' }[];
      workflow: FinanceApplication['state'][];
    };
    if (!raw) return null;
    return {
      id: raw.id,
      projectId,
      scenarioId: raw.scenarioId,
      state: raw.state,
      requestedRm: raw.requestedRm,
      equityRm: raw.equityRm,
      monthlyPaymentRm: raw.monthlyPaymentRm,
      minOperatingReserveRm: raw.minOperatingReserveRm,
      liquidityAfterEquityRm: raw.liquidityAfterEquityRm,
      cashPurchaseFundingGapRm: raw.cashPurchaseFundingGapRm,
      lenderDisplay: raw.lenderDisplay,
      isDemoLender: true,
      approved: raw.approved,
      disbursed: false,
      disbursementStatus: 'NOT_DISBURSED',
      documents: raw.documents.map((d, i) => ({
        id: `FDOC-${String(i + 1).padStart(2, '0')}`,
        name: d.name,
        state: d.state,
        ownerRole: d.name.toLowerCase().includes('board') ? 'APPROVER' : d.name.toLowerCase().includes('site') ? 'PROVIDER' : 'BUSINESS',
        required: true,
        sharedWithLender: false,
        nextAction: d.state === 'MISSING' ? `Upload or record ${d.name.toLowerCase()} before submission.` : 'Received in demo; select explicitly before sharing.',
      })),
      workflow: [...raw.workflow],
      alternativePaths: [],
      updatedAt: this.fx.asOf,
    };
  }

  async listFundingSources(): Promise<FundingSourceRecord[]> {
    await this.gate(null, undefined, 0.2);
    return [
      {
        id: 'FUND-DEMO-BANK-A',
        name: 'SME Solar Equipment Loan (Illustrative)',
        institution: 'Demo Bank A (fictional)',
        category: 'LOAN',
        isDemo: true,
        sourceLabel: 'MAICOALJIAKSUN-FIXTURE-1.0.0 — fictional lender',
        updatedAt: this.fx.asOf,
        summary: 'Illustrative 80% financing, 5% p.a., 10-year tenure. Not a real bank product or offer.',
        disclaimer: 'Fictional demo institution — no bank partnership or pre-approval implied.',
      },
      {
        id: 'FUND-DEMO-PPA-A',
        name: 'Zero-Upfront Rooftop Solar PPA (Illustrative)',
        institution: 'Demo Solar Investor A (fictional)',
        category: 'PPA',
        isDemo: true,
        sourceLabel: 'MAICOALJIAKSUN-FIXTURE-1.0.0 — fictional PPA',
        updatedAt: this.fx.asOf,
        summary: 'Illustrative RM 0.35/kWh rate, 10-year term, RM 0 upfront. Subject to landlord consent & lease term.',
        disclaimer: 'Fictional demo PPA — terms illustrative only.',
      },
      {
        id: 'FUND-REF-GITA',
        name: 'Green Investment Tax Allowance (GITA Asset) — Reference',
        institution: 'MGTC (Public Reference)',
        category: 'TAX_INCENTIVE',
        isDemo: false,
        sourceLabel: 'MGTC public programme page (S-GITA)',
        sourceUrl: 'https://www.mgtc.gov.my/what-we-do/green-investment-tax-allowance-gita-asset-2024/',
        updatedAt: this.fx.asOf,
        summary: 'Excluded from base-case cashflows until eligibility and taxable income are verified by a tax advisor.',
        disclaimer: 'Public reference only — no tax eligibility or endorsement implied.',
      },
    ];
  }

  async getLandlordProposal(projectId: string, signal?: AbortSignal): Promise<LandlordProposal | null> {
    await this.gate(null, signal, 0.3);
    if (projectId !== 'PROJ-A') return null;
    const raw = this.fx.landlordProposal as {
      id: string;
      projectId: string;
      scenarioId: string;
      status: LandlordProposal['status'];
      leaseEnd: string;
      ppaTermEnd: string;
      leaseYearsFrom2027: number;
      ppaYears: number;
      termGapYears: number;
      required: string[];
      shareFields: string[];
      excludeFields: string[];
    };
    if (!raw) return null;
    return {
      ...raw,
      scenarioRevision: 1,
      proposedEquipmentSummary: '200 kWp DC rooftop PV array (400 × 500 Wp modules) + 180 kWac string inverter on main factory roof.',
      installationZones: 'Usable roof zone [2,2,62,32] m (1,800 m²), clear of existing rooftop plant obstacle.',
      expectedDisruptions: 'Estimated 3–4 weeks daytime roof works; scheduled 4-hour electrical tie-in shutdown.',
      roofAccessTerms: 'Supervised contractor access during business hours; roof waterproofing warranty protocol required.',
      maintenanceAndInsurance: 'Tenant/EPC maintains PV array and carries public liability & all-risks cover; landlord notified of works.',
      endOfLeaseRestoration: '5-year gap between lease end (2031-12-31) and 10-year PPA end (2036-12-31) requires written renewal, buyout, or removal terms.',
      tenantBenefitSummary: 'Projected on-site renewable electricity generation (detailed financials withheld unless tenant opts in).',
      risks: [
        '5-year gap between current lease expiry (2031-12-31) and assumed 10-year PPA term (2036-12-31).',
        'Structural roof load capacity not yet verified by a professional engineer.',
        'Layout or capacity changes after consent may invalidate prior landlord approval.',
      ],
      directTnbAccount: true,
      multiTenant: false,
    };
  }

  async listProviderDirectory(): Promise<ProviderDirectoryEntry[]> {
    await this.gate(null, undefined, 0.2);
    return [
      {
        id: 'PROV-SEDA-DIR',
        name: 'SEDA Registered PV Service Provider (RPVSP) Directory',
        kind: 'VERIFIED_DIRECTORY',
        directorySource: 'SEDA Malaysia Official Directory (S-SEDA)',
        sourceUrl: 'https://www.seda.gov.my/',
        sourceDate: this.fx.asOf,
        scope: 'Public reference directory for verifying registered solar installers in Malaysia.',
        disclaimer: 'External public directory link only — MaiCoalJiakSun does not endorse or connect directly to listed providers.',
      },
      {
        id: 'PROV-DEMO-A',
        name: 'Demo Installer A (fictional)',
        kind: 'FICTIONAL_DEMO',
        directorySource: 'MAICOALJIAKSUN-FIXTURE-1.0.0',
        sourceDate: this.fx.asOf,
        scope: '200 kWp turnkey EPC (QUOTE-A: RM 600,000 CAPEX, RM 6,000/yr O&M).',
        disclaimer: 'Fictional demo provider — not a real company or partner.',
      },
      {
        id: 'PROV-DEMO-B',
        name: 'Demo Installer B (fictional)',
        kind: 'FICTIONAL_DEMO',
        directorySource: 'MAICOALJIAKSUN-FIXTURE-1.0.0',
        sourceDate: this.fx.asOf,
        scope: '200 kWp turnkey EPC (QUOTE-B: RM 550,000 CAPEX, O&M missing).',
        disclaimer: 'Fictional demo provider — not a real company or partner.',
      },
      {
        id: 'PROV-DEMO-C',
        name: 'Demo Installer C (fictional)',
        kind: 'FICTIONAL_DEMO',
        directorySource: 'MAICOALJIAKSUN-FIXTURE-1.0.0',
        sourceDate: this.fx.asOf,
        scope: '200 kWp turnkey EPC (QUOTE-C: RM 630,000 CAPEX, 5 yrs O&M included).',
        disclaimer: 'Fictional demo provider — not a real company or partner.',
      },
    ];
  }

  async getMonitoringObservations(projectId: string, signal?: AbortSignal): Promise<MonitoringObservation[]> {
    await this.gate('getMonitoringObservations', signal, 0.3);
    if (projectId !== 'PROJ-C') return [];
    const rows = (this.fx.monitoring as {
      id: string;
      siteId: string;
      periodStart: string;
      periodEnd: string;
      baselineKwh: number | null;
      weatherAdjustedKwh: number | null;
      actualKwh: number | null;
      coveragePct: number;
      baselineDeviationPct: number | null;
      adjustedDeviationPct: number | null;
      status: MonitoringObservation['status'];
      decision: string;
      weatherEvidence?: string;
    }[]) ?? [];

    return rows.map((r) => ({
      ...r,
      gridImportKwh: null,
      demandKwh: null,
      billRm: null,
      source: 'DEMO_FIXTURE',
      sourceLabel: 'Synthetic future monitoring observation (MAICOALJIAKSUN-FIXTURE-1.0.0)',
      cadence: 'MONTHLY',
      isSimulated: true,
    }));
  }

  async getDiagnosisEvents(projectId: string, signal?: AbortSignal): Promise<DiagnosisEventRecord[]> {
    await this.gate(null, signal, 0.3);
    if (projectId !== 'PROJ-C') return [];
    const obsList = await this.getMonitoringObservations(projectId, signal);
    const obsById = new Map(obsList.map((o) => [o.id, o]));
    const raw = (this.fx.diagnosisEvents as {
      id: string;
      siteId: string;
      baselineSnapshotId: string;
      observationIds: string[];
      baselineKwh: number | null;
      adjustedKwh: number | null;
      actualKwh: number | null;
      candidateCauses: { label: string; evidenceIds: string[]; limitations: string[] }[];
      status: DiagnosisEventRecord['status'];
    }[]) ?? [];

    return raw.map((d) => {
      const obs = obsById.get(d.observationIds[0]);
      const isRain = d.id === 'DIAG-OBS-RAIN';
      const isMissing = d.id === 'DIAG-OBS-MISSING';
      const isPersistent = d.id === 'DIAG-OBS-FAULT-2';
      return {
        id: d.id,
        siteId: d.siteId,
        projectId,
        baselineSnapshotId: d.baselineSnapshotId,
        observationIds: [...d.observationIds],
        periodLabel: obs?.periodStart.slice(0, 7) ?? '2027-03',
        baselineKwh: d.baselineKwh,
        adjustedKwh: d.adjustedKwh,
        actualKwh: d.actualKwh,
        baselineDeviationPct: obs?.baselineDeviationPct ?? null,
        adjustedDeviationPct: obs?.adjustedDeviationPct ?? null,
        coveragePct: obs?.coveragePct ?? 0,
        insufficientEvidence: isMissing || (obs?.coveragePct ?? 0) < 90,
        persistentTriggerMet: isPersistent,
        candidateCauses: d.candidateCauses.map((c) => ({
          category: isRain ? 'WEATHER' : isMissing ? 'DATA_QUALITY' : 'EQUIPMENT',
          label: c.label,
          evidenceQuality: isMissing ? 'MISSING' : 'ASSUMED',
          evidenceIds: [...c.evidenceIds],
          limitations: [...c.limitations],
          nextAction: isRain
            ? 'Maintain and observe; do not expand based on a single rainy month.'
            : isMissing
              ? 'Acquire missing meter/inverter intervals before diagnosing.'
              : 'Schedule inverter, soiling, shading, meter and model validation check.',
        })),
        requiredEvidence: isMissing
          ? ['Complete monthly inverter export or utility interval data (>= 90% coverage)']
          : ['Inverter fault/alarm log', 'Site pyranometer or local irradiance check', 'Visual soiling/shading inspection'],
        proposedActions: isRain
          ? ['Maintain current plan and observe next period', 'Optionally simulate prolonged low-weather sensitivity (P-LOAN-WORST)']
          : isMissing
            ? ['Request missing observation intervals', 'Exclude incomplete period from trend triggers']
            : ['Request professional device & soiling inspection', 'Request offline model calibration review (Model Error path)', 'Do not expand capacity until fault is ruled out'],
        status: d.status,
        createdAt: this.fx.asOf,
      };
    });
  }

  async getExpansionCases(projectId: string, signal?: AbortSignal): Promise<ExpansionCase[]> {
    await this.gate(null, signal, 0.2);
    if (projectId !== 'PROJ-C') return [];
    return ((this.fx.expansionCases as ExpansionCase[]) ?? []).map((c) => ({ ...c }));
  }

  async getRevisionProposal(projectId: string, signal?: AbortSignal): Promise<RevisionProposal | null> {
    await this.gate(null, signal, 0.2);
    if (projectId !== 'PROJ-C') return null;
    const raw = this.fx.expansionReview as {
      id: string;
      parentId: string;
      status: RevisionProposal['status'];
      proposedAdditionalKwp: number;
      actualInstalledKwp: number;
      requiredApproval: string[];
      acceptChangesInstalledState: false;
      declinePreservesOriginal: true;
    };
    if (!raw) return null;
    const cases = (this.fx.expansionCases as ExpansionCase[]) ?? [];
    const case50 = cases.find((c) => c.newKwp === raw.proposedAdditionalKwp);
    return {
      id: raw.id,
      projectId,
      parentSnapshotId: raw.parentId,
      status: raw.status,
      proposedAdditionalKwp: raw.proposedAdditionalKwp,
      actualInstalledKwp: raw.actualInstalledKwp,
      proposedTotalKwp: raw.actualInstalledKwp + raw.proposedAdditionalKwp,
      incrementalCapexRm: case50?.incrementalCapexRm ?? 150000,
      incrementalAnnualNetRm: case50?.incrementalAnnualNetRm ?? 13687.5,
      incrementalPaybackYears: case50?.simpleIncrementalPaybackYears ?? 10.96,
      requiredApproval: [...raw.requiredApproval],
      acceptChangesInstalledState: false,
      declinePreservesOriginal: true,
      decision: 'PENDING',
      alternatives: [
        ...buildNonExpansionAlternatives({ persistentAnomaly: true }),
        {
          id: 'ALT-EXPAND-50',
          kind: 'EXPAND',
          title: 'Add +50 kWp proposed draft (250 kWp total)',
          incrementalCapexRm: 150000,
          incrementalAnnualNetRm: 13687.5,
          incrementalPaybackYears: 10.96,
          summary: 'Raises renewable share to 19.08%; requires MD, utility and policy review. Installed state remains 200 kWp until commissioned.',
          policyReviewRequired: true,
          recommended: false,
        },
        {
          id: 'ALT-EXPAND-100',
          kind: 'EXPAND',
          title: 'Add +100 kWp proposed draft (300 kWp total)',
          incrementalCapexRm: 300000,
          incrementalAnnualNetRm: 27375,
          incrementalPaybackYears: 10.96,
          summary: 'Raises renewable share to 21.33%; higher upfront CAPEX and policy/MD review required.',
          policyReviewRequired: true,
          recommended: false,
        },
      ],
    };
  }

  async getMonitoringSettings(projectId: string, signal?: AbortSignal): Promise<MonitoringAlertSettings> {
    await this.gate(null, signal, 0.2);
    const raw = this.fx.monitoringSettings as {
      coverageThresholdPct: number;
      weatherAdjustedAlarmPct: number;
      consecutivePeriodsForPersistentAlert: number;
      thresholdOrigin: string;
      shortWeatherEventAction: string;
      modelUpdate: string;
    };
    return {
      projectId,
      version: 1,
      coverageThresholdPct: raw?.coverageThresholdPct ?? 90,
      weatherAdjustedAlarmPct: raw?.weatherAdjustedAlarmPct ?? -10,
      consecutivePeriodsForPersistentAlert: raw?.consecutivePeriodsForPersistentAlert ?? 2,
      dailyIntervalAlarmPct: -20,
      thresholdOrigin: raw?.thresholdOrigin ?? 'Prototype design assumptions, not industry standard',
      shortWeatherEventAction: raw?.shortWeatherEventAction ?? 'Maintain/observe if no persistent residual; no guarantee',
      modelUpdate: raw?.modelUpdate ?? 'Offline validation/review before publication; no auto-learning claim',
      updatedAt: this.fx.asOf,
    };
  }

  async getRegionalAggregates(_scope: RoleScope, signal?: AbortSignal): Promise<RegionalAggregateDto[]> {
    await this.gate(null, signal, 0.2);
    // Returns aggregate-only DTOs — never raw enterprise records or cohort IDs (FR-096, NFR-023).
    const rows = (this.fx.regionalAggregates as RegionalAggregateDto[]) ?? [];
    const { receipt, history } = usePrivacy.getState();
    if (history.length === 0) {
      return rows.map((r) => ({ ...r, barrierCounts: { ...r.barrierCounts } }));
    }
    // Recompute permitted aggregates when consent has been explicitly granted or revoked (§9.4, FR-098).
    return rows.map((r) => {
      if (r.zoneId !== 'ALL' && r.zoneId !== 'ZONE-KULAI' && r.zoneId !== 'ZONE-SEDENAK') {
        return { ...r, barrierCounts: { ...r.barrierCounts } };
      }
      const agg = getDemoRegionalAggregate({ zoneId: r.zoneId, segment: 'ALL' }, receipt);
      if (agg.status === 'suppressed') {
        return {
          ...r,
          suppressed: true,
          groupCount: null,
          assessed: null,
          feasible: null,
          rfq: null,
          financingArranged: null,
          signed: null,
          implemented: null,
          potentialCapacityKwp: null,
          verifiedCapacityKwp: null,
          barrierCounts: {},
        };
      }
      return {
        ...r,
        suppressed: false,
        groupCount: agg.groupCount,
        assessed: agg.stages?.denominator ?? null,
        feasible: agg.stages?.feasible ?? null,
        rfq: agg.stages?.rfq ?? null,
        financingArranged: agg.stages?.financingArranged ?? null,
        signed: agg.stages?.signed ?? null,
        implemented: agg.stages?.implemented ?? null,
        potentialCapacityKwp: agg.potentialCapacityKwp,
        verifiedCapacityKwp: agg.implementedCapacityKwp,
        barrierCounts: agg.barriers ? { ...agg.barriers.counts } : {},
      };
    });
  }

  async sendCopilotMessage(
    req: { prompt: string; projectId: string; scenarioId: string; panel: string; role: Role; scenarioResult?: ScenarioResult | null },
    signal?: AbortSignal,
  ): Promise<CopilotMessage> {
    await this.gate('sendCopilotMessage', signal, 0.6);
    const result = req.scenarioResult ?? this.resolveResult(req.projectId, req.scenarioId);
    return generateCopilotResponse({
      prompt: req.prompt,
      role: req.role,
      projectId: req.projectId,
      scenarioId: req.scenarioId,
      panel: req.panel,
      dataTimestamp: this.fx.asOf,
      scenarioResult: result,
    });
  }

  async generateReport(req: BuildReportInput, signal?: AbortSignal): Promise<ReportRecord> {
    await this.gate('generateReport', signal, 0.5);
    return buildReportRecord(req);
  }
}

export function maskAccount(acc: string): string {
  if (acc.length <= 4) return '••••';
  return `${'•'.repeat(Math.max(4, acc.length - 4))}${acc.slice(-4)}`;
}
