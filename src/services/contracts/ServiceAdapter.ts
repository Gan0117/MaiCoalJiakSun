/**
 * Typed service boundary (§9.3, canonical §12). Features call ONLY this
 * interface; the mock implementation reads the canonical fixture and a future
 * HTTP adapter can replace it without touching pages.
 */
import type {
  AcquisitionTask,
  DataQuality,
  ExtractedField,
  ProjectMode,
  ProjectSummary,
  Role,
  ScenarioResult,
  SiteProfile,
} from '@/contracts/domain';
import type { FixtureBill, FixtureFutureDemandCase, FixtureGeometry, FixtureGeometryFuture, FixtureSiteContext, FixtureSource } from '@/contracts/fixture';
import type { LonLat } from '@/domain/geometry/polygon';
import type { EnergyBalanceResult, PhysicalEmissionsResult, TariffSettlementResult } from '@/domain/energy/calculations';
import type { FinanceInput, FinanceResult, FinanceSensitivityCase } from '@/domain/finance/calculations';
import type { PanelLayoutGeometry, PanelLayoutValidation, PanelPlacement } from '@/domain/geometry/layout';
import type { SpatialEvidenceLayer, SpatialEvidenceResult } from '@/domain/geometry/spatialEvidence';
import type { PathwayRankingResult, DecisionCandidate, RankingObjective } from '@/domain/optimisation/ranking';
import type { PolicyCompatibilityResult, PolicyEvaluationInput, PolicyEvaluationResult, PolicyVersionRecord } from '@/domain/policy/evaluation';
import type { P02Blocker } from '@/domain/blockers/engine';
import type { PolicyDraft, PolicyTestOutcome } from '@/domain/policy/versions';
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
import type { BuildReportInput } from '@/domain/adoption/reports';

export type GeometryStatus = 'VERIFIED' | 'ESTIMATED' | 'SIMULATED';

export interface MapFeature {
  id: string;
  layer: 'existing-buildings' | 'development-plots' | 'proposed-developments' | 'zones' | 'solar-resource' | 'regional-aggregate';
  name: string;
  siteId?: string;
  projectId?: string;
  mode?: ProjectMode;
  geometryStatus: GeometryStatus;
  ring: LonLat[];
  anchor: LonLat;
  areaM2: number | null;
  heightM: number | null;
  sourceLabel: string;
  sourceUrl?: string;
  sourceDate?: string;
  planningStatus: string;
  /** Free-form properties for tooltips (no private data). */
  props: Record<string, string | number | null>;
}

export interface PublicReferenceCard {
  kind: 'company' | 'park';
  name: string;
  detail: string;
  source: string;
  disclaimer: string;
}

export interface SiteDetail {
  site: SiteProfile;
  context: FixtureSiteContext | null;
  publicReferences: PublicReferenceCard[];
  missingEvidence: string[];
  relatedAuthority: string | null;
}

export interface DemoDocument {
  id: string;
  name: string;
  kind: 'TNB_BILL';
  description: string;
  watermark: string;
}

export interface ExtractionResult {
  documentId: string;
  adapter: 'MOCK' | 'VERIFIED';
  label: string;
  status: 'REVIEW_REQUIRED' | 'NO_EXTRACTION';
  fields: ExtractedField[];
  bills: FixtureBill[];
}

export interface PathwayRef {
  id: string;
  rank: number;
  label: string;
  screening: string;
  reason: string;
}

/** inputHash for unedited canonical inputs — the only case the mock returns a fixture result for. */
export const GOLDEN_INPUT_HASH = 'FIXTURE';

export interface EvaluateRequest {
  projectId: string;
  scenarioId: string;
  revision: number;
  inputHash: string;
  /** Editable immutable draft. Omitted only for a canonical fixture lookup. */
  scenarioInput?: ScenarioDraftInput;
}

export interface ScenarioDraftInput {
  identity?: { projectId: string; scenarioId: string };
  layoutDraft?: { geometryId: string; moduleW: number; panels: PanelPlacement[] };
  assessmentRevision?: number;
  inputLimitations?: string[];
  projectMode: ProjectMode;
  objective: RankingObjective;
  financeInput: FinanceInput;
  policyInput: PolicyEvaluationInput;
  policyVersionIds: string[];
  spatialLayers: SpatialEvidenceLayer[];
  inputEvidence?: Record<string, {
    value: string | number | boolean | null;
    unknown: boolean;
    origin: string;
    quality: string;
    sourceLabel: string;
    original?: { value: string | number | boolean | null; origin: string; quality: string; sourceLabel: string };
  }>;
}

export interface ScenarioEvaluationBundle {
  projectId: string;
  scenarioId: string;
  revision: number;
  inputHash: string;
  scenarioInput: ScenarioDraftInput;
  calculationVersion: string;
  result: ScenarioResult;
  energy: EnergyBalanceResult;
  tariff: TariffSettlementResult;
  emissions: PhysicalEmissionsResult;
  finance: FinanceResult;
  sensitivities: FinanceSensitivityCase[];
  policy: PolicyEvaluationResult;
  policyResults: PolicyEvaluationResult[];
  policyVersions: PolicyVersionRecord[];
  compatibility: PolicyCompatibilityResult;
  blockers: P02Blocker[];
  layout: PanelLayoutValidation | null;
  geometry: PanelLayoutGeometry | null;
  spatial: SpatialEvidenceResult | null;
  historicalSnapshot: { snapshotId: string; status: string; simulated: boolean; installedAssetCount: number } | null;
  limitations: string[];
}

export interface EvaluateResponse {
  projectId: string;
  scenarioId: string;
  revision: number;
  inputHash: string;
  source: 'FIXTURE' | 'COMPUTED' | 'UNSUPPORTED';
  result: ScenarioResult | null;
  evaluation?: ScenarioEvaluationBundle;
  note: string;
}

export interface PathwayEvaluationContext { scenarioId: string; input: ScenarioDraftInput; }

export interface RankedPathwayResponse extends PathwayRankingResult {
  candidates: DecisionCandidate[];
  evaluations: ScenarioEvaluationBundle[];
}

export interface ObservationSummary {
  id: string;
  period: string;
  baselineKwh: number | null;
  weatherAdjustedKwh: number | null;
  actualKwh: number | null;
  coveragePct: number;
}

/** Map camera defaults (canonical mapDefaults). */
export interface MapDefaults {
  center: LonLat;
  zoom: number;
  siteAZoom: number;
  siteBZoom: number;
  offlineFallback: string;
}

/** Synthetic local-metre building geometry for the 3D building view (P01 preview, P03 editor). */
/** Solar resource and demand inputs for a site design view. All values are fixture assumptions. */
export interface SiteResource {
  /** kWh/kWp/yr, assumed uniform for the site. */
  annualSpecificYield: number;
  /** kWh/kWp per month, Jan..Dec, assumed profile. */
  monthlySpecificYield: number[];
  annualDemandKwh: number;
  latitude: number;
  label: string;
}

export type SiteGeometry =
  | { siteId: string; kind: 'EXISTING'; anchor: LonLat; geometry: FixtureGeometry; proposedPanelCount: number; moduleW: number; obstacleLabel: string; resource: SiteResource }
  | { siteId: string; kind: 'FUTURE'; anchor: LonLat; geometry: FixtureGeometryFuture; proposedPanelCount: number; moduleW: number; obstacleLabel: string; resource: SiteResource };

export interface RoleScope {
  role: Role;
}

/** One month of a scenario's modelled energy and bill (fixture monthlyByScenario). */
export interface MonthlyEnergy {
  month: number;
  label: string;
  demandKwh: number;
  generationKwh: number;
  baselineBillRm: number;
  modelBillRm: number;
}

export interface ServiceAdapter {
  readonly kind: 'mock' | 'http';
  listProjects(scope: RoleScope): Promise<ProjectSummary[]>;
  getSite(siteId: string, scope: RoleScope): Promise<SiteDetail>;
  getMapFeatures(scope: RoleScope): Promise<MapFeature[]>;
  listDemoDocuments(projectId: string): Promise<DemoDocument[]>;
  extractDocument(req: { demoDocumentId: string } | { fileName: string; mimeType: string; sizeBytes: number }, signal?: AbortSignal): Promise<ExtractionResult>;
  getBills(projectId: string): Promise<FixtureBill[]>;
  enrichAssessment(projectId: string, mode: ProjectMode, signal?: AbortSignal): Promise<AcquisitionTask[]>;
  retryAcquisitionTask(projectId: string, taskId: string): Promise<AcquisitionTask>;
  getFutureDemandCases(projectId: string): Promise<FixtureFutureDemandCase[]>;
  /** Frozen canonical lookup or deterministic computation from a typed scenario draft. */
  evaluateScenario(req: EvaluateRequest, signal?: AbortSignal): Promise<EvaluateResponse>;
  getScenarioDraft(projectId: string, scenarioId: string): Promise<ScenarioDraftInput | null>;
  getPolicyImpact(versionId: string, scope: RoleScope): Promise<{ projectId: string; scenarioId: string; revision: number; snapshotId: string | null }[]>;
  listPolicyVersions(): Promise<PolicyVersionRecord[]>;
  listPolicyAdminDrafts(scope: RoleScope): Promise<PolicyDraft[]>;
  createPolicyAdminDraft(args: { baseVersionId: string; versionId: string; authorId: string; ruleSummaries?: string[] }, scope: RoleScope): Promise<PolicyDraft>;
  runPolicyAdminTests(draftId: string, testerId: string, scope: RoleScope): Promise<PolicyTestOutcome[]>;
  submitPolicyAdminDraft(draftId: string, actorId: string, scope: RoleScope): Promise<PolicyDraft>;
  reviewPolicyAdminDraft(draftId: string, decision: 'ACCEPT' | 'REJECT', reviewerId: string, notes: string, scope: RoleScope): Promise<PolicyDraft>;
  publishPolicyAdminDraft(draftId: string, actorId: string, scope: RoleScope): Promise<PolicyDraft>;
  rollbackPolicyAdminVersion(currentVersionId: string, historicalVersionId: string, successorVersionId: string, authorId: string, scope: RoleScope): Promise<PolicyDraft>;
  enumeratePathways(projectId: string, objective?: RankingObjective, context?: PathwayEvaluationContext): Promise<RankedPathwayResponse>;
  getPathways(projectId: string): Promise<PathwayRef[]>;
  getRoadmap(projectId: string): Promise<{ id: string; title: string; status: string }[]>;
  getObservationSummary(projectId: string): Promise<ObservationSummary[]>;
  listSources(): Promise<FixtureSource[]>;
  getMapDefaults(): Promise<MapDefaults>;
  getSiteGeometry(siteId: string): Promise<SiteGeometry>;
  /** Monthly energy for an evaluated fixture scenario; empty when the scenario has none. */
  getMonthlyEnergy(scenarioId: string): Promise<MonthlyEnergy[]>;
  /* --- Package 04: Adoption, Financing Execution, Monitoring, Reports & Copilot --- */
  getQuotes(projectId: string, signal?: AbortSignal): Promise<Quote[]>;
  getQuoteBSensitivity(projectId: string, signal?: AbortSignal): Promise<QuoteSensitivityResult | null>;
  getFinanceApplication(projectId: string, signal?: AbortSignal): Promise<FinanceApplication | null>;
  listFundingSources(): Promise<FundingSourceRecord[]>;
  getLandlordProposal(projectId: string, signal?: AbortSignal): Promise<LandlordProposal | null>;
  listProviderDirectory(): Promise<ProviderDirectoryEntry[]>;
  getMonitoringObservations(projectId: string, signal?: AbortSignal): Promise<MonitoringObservation[]>;
  getDiagnosisEvents(projectId: string, signal?: AbortSignal): Promise<DiagnosisEventRecord[]>;
  getExpansionCases(projectId: string, signal?: AbortSignal): Promise<ExpansionCase[]>;
  getRevisionProposal(projectId: string, signal?: AbortSignal): Promise<RevisionProposal | null>;
  getMonitoringSettings(projectId: string, signal?: AbortSignal): Promise<MonitoringAlertSettings>;
  getRegionalAggregates(scope: RoleScope, signal?: AbortSignal): Promise<RegionalAggregateDto[]>;
  sendCopilotMessage(
    req: { prompt: string; projectId: string; scenarioId: string; panel: string; role: Role; scenarioResult?: ScenarioResult | null },
    signal?: AbortSignal,
  ): Promise<CopilotMessage>;
  generateReport(req: BuildReportInput, signal?: AbortSignal): Promise<ReportRecord>;
}

/** Common evidence label used by adapters for fixture-backed values. */
export interface ProvenanceTag {
  quality: DataQuality;
  label: string;
}
