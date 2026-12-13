/**
 * Package 04 shared domain & UI contracts: Adoption, Financing Execution,
 * Monitoring, Diagnosis, Revision Review, Reports, Scoped Sharing & Copilot.
 *
 * Shared across P4 core, @monitor-domain, and P4 UI modules so all panels
 * consume one consistent type layer without duplicating definitions.
 */
import type { DataQuality, EvidenceRef, Role } from './domain';

/* -------------------------------------------------------------------------- */
/* 1. Quotations (§6.08 — 12 fields + normalisation & comparison)             */
/* -------------------------------------------------------------------------- */

export type QuoteModelType = 'CAPEX' | 'PPA' | 'LEASE';
export type QuoteStatus = 'INDICATIVE' | 'MISSING_SCOPE' | 'CONFIRMED_DEMO' | 'SELECTED_FOR_DRAFT';

export interface Quote {
  id: string;
  provider: string;
  isDemoProvider: boolean;
  sourceDirectoryUrl?: string;
  sourceDate?: string;
  /** 1. Capacity (kWp DC) */
  capacityKwp: number;
  /** 2. Equipment specification */
  equipment: string;
  /** 3. Price / CAPEX (RM) */
  capexRm: number | null;
  /** 4. Taxes (RM, null if unspecified) */
  taxesRm: number | null;
  /** 5. Maintenance — included O&M years & annual O&M after included period */
  includedOmYears: number;
  annualOmAfterIncludedRm: number | null;
  /** 6. Warranties (workmanship & performance years) */
  workmanshipYears: number;
  performanceWarrantyYears: number | null;
  /** 7. Payment schedule */
  paymentSchedule: string | null;
  /** 8. Exclusions */
  exclusions: string[];
  /** 9. Estimated yield (kWh/yr) */
  estimatedYieldKwhPerYr: number | null;
  /** 10. Contract duration (years) */
  contractDurationYears: number | null;
  /** 11. Quote expiry date (ISO date) */
  expiryDate: string | null;
  /** 12. Commercial model & PPA terms (when applicable) */
  modelType: QuoteModelType;
  ppaRateRmPerKwh?: number | null;
  ppaEscalatorPct?: number | null;
  ppaMinimumPurchaseKwh?: number | null;
  /** Lifecycle status & precomputed 10-yr nominal CAPEX + O&M */
  status: QuoteStatus;
  tenYearNominalCapexPlusOmRm: number | null;
  excerpt: string;
  evidence: EvidenceRef;
}

export interface QuoteComparisonRow {
  quote: Quote;
  normalisedCapexPerKwpRm: number | null;
  tenYearNominalCapexPlusOmRm: number | null;
  tenYearPpaObligationRm: number | null;
  capacityMismatch: boolean;
  capacityDeltaKwp: number;
  missingScopeFields: string[];
  comparable: boolean;
  canRankCheapest: boolean;
  warnings: string[];
}

export interface QuoteSensitivityResult {
  scenarioId: 'P-QUOTE-B';
  quoteId: string;
  assumedAnnualOmPct: number;
  assumedAnnualOmRm: number;
  systemCapexRm: number;
  upfrontRm: number;
  monthlyDebtRm: number;
  annualNetRm: number;
  npvRm: number;
  paybackYears: number;
  irRPercent: number;
  annualCashflows: number[];
  disclaimer: string;
}

/* -------------------------------------------------------------------------- */
/* 2. Financing Application & Funding Sources (§6.08 — 12-state FSM + 7 docs) */
/* -------------------------------------------------------------------------- */

export type LoanWorkflowState =
  | 'NOT_STARTED'
  | 'DRAFT'
  | 'MISSING_DOCUMENTS'
  | 'READY_FOR_SUBMISSION'
  | 'SUBMITTED_DEMO'
  | 'UNDER_REVIEW_DEMO'
  | 'ADDITIONAL_DOCUMENTS_REQUESTED'
  | 'INDICATIVE_OFFER_DEMO'
  | 'APPROVED_DEMO'
  | 'DECLINED_DEMO'
  | 'ACCEPTED_DEMO'
  | 'WITHDRAWN';

export type FinanceDocumentState = 'MISSING' | 'RECEIVED_DEMO' | 'VERIFIED_DEMO' | 'SHARED_DEMO';

export interface FinanceDocumentItem {
  id: string;
  name: string;
  state: FinanceDocumentState;
  ownerRole: Role;
  required: boolean;
  sharedWithLender: boolean;
  dueDate?: string;
  nextAction: string;
  note?: string;
}

export interface IndicativeOffer {
  ratePct: number;
  tenureYears: number;
  principalRm: number;
  monthlyPaymentRm: number;
  validUntil: string;
  conditions: string[];
  isDemo: true;
}

export interface ExternalApprovalEvidence {
  referenceId: string;
  label: string;
  recordedBy: string;
  recordedAt: string;
  isDemo: true;
}

export interface DeclineAlternativePath {
  scenarioId: string;
  label: string;
  upfrontRm: number;
  annualNetRm: number;
  rationale: string;
}

export interface FinanceApplication {
  id: string;
  projectId: string;
  scenarioId: string;
  state: LoanWorkflowState;
  requestedRm: number;
  equityRm: number;
  monthlyPaymentRm: number;
  minOperatingReserveRm: number;
  liquidityAfterEquityRm: number;
  cashPurchaseFundingGapRm: number;
  lenderDisplay: string;
  isDemoLender: boolean;
  /** External lender approval — distinct from indicative offer & acceptance. */
  approved: boolean;
  /** Funding disbursement — distinct from offer acceptance (FR-076). */
  disbursed: boolean;
  disbursementStatus: 'NOT_DISBURSED' | 'DISBURSED_DEMO';
  documents: FinanceDocumentItem[];
  workflow: LoanWorkflowState[];
  indicativeOffer?: IndicativeOffer;
  externalApprovalEvidence?: ExternalApprovalEvidence;
  declineReason?: string;
  alternativePaths: DeclineAlternativePath[];
  updatedAt: string;
}

export interface FundingSourceRecord {
  id: string;
  name: string;
  institution: string;
  category: 'LOAN' | 'PPA' | 'LEASE' | 'TAX_INCENTIVE' | 'GREEN_FINANCE';
  isDemo: boolean;
  sourceLabel: string;
  sourceUrl?: string;
  updatedAt: string;
  summary: string;
  disclaimer: string;
}

/* -------------------------------------------------------------------------- */
/* 3. Landlord Proposal (§6.09 — LAND-A 5-year lease/PPA term gap)            */
/* -------------------------------------------------------------------------- */

export type LandlordConsentStatus =
  | 'DRAFT_DEMO'
  | 'REQUESTED_DEMO'
  | 'PENDING'
  | 'CHANGES_REQUESTED_DEMO'
  | 'GRANTED_DEMO'
  | 'DECLINED_DEMO';

export interface LandlordProposal {
  id: string;
  projectId: string;
  scenarioId: string;
  scenarioRevision: number;
  status: LandlordConsentStatus;
  leaseEnd: string;
  ppaTermEnd: string;
  leaseYearsFrom2027: number;
  ppaYears: number;
  termGapYears: number;
  required: string[];
  shareFields: string[];
  excludeFields: string[];
  proposedEquipmentSummary: string;
  installationZones: string;
  expectedDisruptions: string;
  roofAccessTerms: string;
  maintenanceAndInsurance: string;
  endOfLeaseRestoration: string;
  tenantBenefitSummary: string;
  risks: string[];
  directTnbAccount: boolean;
  multiTenant: boolean;
  responseNote?: string;
  respondedBy?: string;
  respondedAt?: string;
  invalidatedByChange?: boolean;
  invalidationReason?: string;
}

/* -------------------------------------------------------------------------- */
/* 4. RFQ Draft & Provider Directory (§6.09, FR-071, FR-072)                  */
/* -------------------------------------------------------------------------- */

export type RfqStatus = 'DRAFT' | 'PREVIEWED' | 'EXPORTED_DEMO' | 'SHARED_DEMO' | 'QUOTES_RECEIVED';

export interface ProviderDirectoryEntry {
  id: string;
  name: string;
  kind: 'VERIFIED_DIRECTORY' | 'FICTIONAL_DEMO';
  directorySource: string;
  sourceUrl?: string;
  sourceDate: string;
  scope: string;
  disclaimer: string;
}

export interface RfqDraft {
  id: string;
  projectId: string;
  scenarioId: string;
  scenarioRevision: number;
  status: RfqStatus;
  technicalScope: string;
  siteSummary: string;
  capacityRangeKwp: [number, number];
  expectedAnnualGenerationKwh: number | null;
  requiredWarranties: string;
  commercialModelPreference: string;
  quoteDeadline: string;
  selectedProviderIds: string[];
  includedFields: string[];
  excludedFields: string[];
  attachments: string[];
  deliveryMode: 'DOWNLOAD' | 'SIMULATED_HANDOFF';
  sentAt?: string;
}

/* -------------------------------------------------------------------------- */
/* 5. Adoption Workstreams (all 9 §6.09) & 8 Milestones                       */
/* -------------------------------------------------------------------------- */

export type WorkstreamId =
  | 'INTERNAL_APPROVAL'
  | 'PROPERTY_CONSENT'
  | 'SITE_INSPECTION'
  | 'RFQ'
  | 'FINANCING'
  | 'REGULATORY'
  | 'CONTRACT'
  | 'INSTALLATION'
  | 'VERIFICATION';

export type WorkstreamStatus =
  | 'NOT_STARTED'
  | 'DRAFT'
  | 'PENDING'
  | 'SCHEDULED'
  | 'IN_PROGRESS'
  | 'CONDITIONAL'
  | 'CHANGES_REQUESTED'
  | 'COMPLETED_DEMO'
  | 'APPROVED_DEMO'
  | 'DECLINED_DEMO'
  | 'BLOCKED';

export interface AdoptionWorkstream {
  id: WorkstreamId;
  title: string;
  ownerRole: Role;
  status: WorkstreamStatus;
  prerequisiteIds: WorkstreamId[];
  evidenceIds: string[];
  externalProofRequired: boolean;
  externalProofRecorded: boolean;
  notes: string;
  updatedAt: string;
}

export type MilestoneStatus =
  | 'COMPLETED_DEMO'
  | 'PENDING'
  | 'NOT_STARTED'
  | 'BLOCKED'
  | 'IN_REVIEW'
  | 'DECLINED_DEMO';

export interface Milestone {
  id: string;
  title: string;
  status: MilestoneStatus;
  ownerRole: Role;
  dueDate?: string;
  dependsOn: string[];
  blockedByBlockerIds: string[];
  workstreamId: WorkstreamId;
  evidence: string[];
  nextAction: string;
  blockedReason?: string;
}

/* -------------------------------------------------------------------------- */
/* 6. Internal Approval & Audit (§6.09, FR-068, FR-078, FR-100)               */
/* -------------------------------------------------------------------------- */

export type ApprovalDecision = 'APPROVED_DEMO' | 'REJECTED_DEMO' | 'CHANGES_REQUESTED';

export interface ApprovalRecord {
  id: string;
  projectId: string;
  scenarioId: string;
  scenarioRevision: number;
  snapshotId: string;
  calculationVersion: string;
  policyVersionIds: string[];
  decision: ApprovalDecision;
  reviewerRole: Role;
  reviewerName: string;
  reason: string;
  decidedAt: string;
  doNothingBaselineSummary: string;
  assumptionsSnapshot: string[];
  remainingBlockers: string[];
  supersededByRevision?: number;
  isStale?: boolean;
  staleReason?: string;
}

export interface ApprovalDiff {
  isStale: boolean;
  reasons: string[];
  changedFields: { field: string; before: string; after: string }[];
  requiresNewReview: boolean;
}

export interface AuditEntry {
  id: string;
  at: string;
  actorRole: Role;
  actorName: string;
  action: string;
  targetId: string;
  versionRef: string;
  detail: string;
}

/* -------------------------------------------------------------------------- */
/* 7. Scoped ShareGrant & ConsentReceipt (§6.12, FR-097–099, NFR-024)         */
/* -------------------------------------------------------------------------- */

export type ShareRecipientRole = 'LANDLORD' | 'PROVIDER' | 'FINANCE' | 'APPROVER' | 'REGIONAL';
export type ShareGrantStatus = 'ACTIVE_DEMO' | 'REVOKED' | 'EXPIRED';

export interface ConsentReceipt {
  id: string;
  grantedAt: string;
  grantedByRole: Role;
  recipientRole: ShareRecipientRole;
  recipientLabel: string;
  purpose: string;
  includedFields: string[];
  excludedFields: string[];
  expiresAt: string;
  staticExportDisclaimerAccepted: boolean;
}

export interface ShareGrant {
  id: string;
  projectId: string;
  scenarioId: string;
  scenarioRevision: number;
  templateId?: ReportTemplateId;
  recipientRole: ShareRecipientRole;
  recipientLabel: string;
  purpose: string;
  includedFields: string[];
  excludedFields: string[];
  status: ShareGrantStatus;
  createdAt: string;
  expiresAt: string;
  revokedAt?: string;
  shareUrl: string;
  isSimulatedLink: true;
  consentReceipt: ConsentReceipt;
}

/* -------------------------------------------------------------------------- */
/* 8. Reports (9 templates: 7 canonical IDs + TECHNICAL + COMPLIANCE)         */
/* -------------------------------------------------------------------------- */

export type ReportTemplateId =
  | 'BRIEF'
  | 'TECHNICAL'
  | 'LANDLORD'
  | 'RFQ'
  | 'FINANCE'
  | 'COMPLIANCE'
  | 'ESG'
  | 'MONITOR'
  | 'REGIONAL';

export interface ReportTemplateMeta {
  id: ReportTemplateId;
  title: string;
  scope: Role;
  description: string;
  isCanonical: boolean;
  onePagePrintable: boolean;
  defaultIncludedFields: string[];
  defaultExcludedFields: string[];
}

export interface ReportRow {
  label: string;
  value: string;
  unit?: string;
  provenance?: string;
}

export interface ReportSection {
  heading: string;
  rows: ReportRow[];
  notes?: string[];
}

export interface ReportRecord {
  id: string;
  templateId: ReportTemplateId;
  title: string;
  projectId: string;
  projectLabel: string;
  scenarioId: string;
  scenarioRevision: number;
  scenarioStatus: 'DRAFT' | 'APPROVED_DEMO' | 'INSTALLED_SIMULATED';
  calculationVersion: string;
  policyVersionIds: string[];
  generatedAt: string;
  recipientRole: Role;
  purpose: string;
  includedFields: string[];
  excludedFields: string[];
  suppressed: boolean;
  suppressionReason?: string;
  sections: ReportSection[];
  blockers: string[];
  nextSteps: string[];
  limitations: string[];
  disclaimer: string;
  htmlPreview: string;
}

/* -------------------------------------------------------------------------- */
/* 9. AI Copilot (§6.11, FR-091–093)                                          */
/* -------------------------------------------------------------------------- */

export type CopilotIntent =
  | 'EXPLAIN_RECOMMENDATION'
  | 'WHY_EXCLUDED'
  | 'INTERPRET_BILL'
  | 'EXPLAIN_POLICY'
  | 'COMPARE_FINANCING'
  | 'DIAGNOSE_GENERATION'
  | 'SIMULATE_LOW_WEATHER'
  | 'ASSESS_EXPANSION'
  | 'RESOLVE_CONSENT'
  | 'IDENTIFY_MISSING_EVIDENCE'
  | 'GENERATE_CHECKLIST'
  | 'FORBIDDEN_ACTION'
  | 'GENERAL';

export interface CopilotCitation {
  id: string;
  label: string;
  route: string;
  evidenceQuality?: DataQuality;
  detail: string;
}

export type CopilotToolActionKind =
  | 'OPEN_STUDIO_DRAFT'
  | 'APPLY_SCENARIO_PATCH'
  | 'NAVIGATE'
  | 'GENERATE_CHECKLIST_DRAFT'
  | 'OPEN_LOW_WEATHER_WHATIF';

export interface CopilotToolAction {
  id: string;
  kind: CopilotToolActionKind;
  label: string;
  description: string;
  targetRoute?: string;
  payload: Record<string, string | number | boolean | null>;
  previewInputs: string[];
  previewEffects: string[];
  limitations: string[];
  requiresConfirmation: boolean;
  status: 'PROPOSED' | 'CONFIRMED' | 'DISMISSED';
}

export interface CopilotContextChips {
  projectId: string;
  scenarioId: string;
  panel: string;
  dataTimestamp: string;
}

export interface CopilotMessage {
  id: string;
  projectId: string;
  role: 'user' | 'assistant';
  content: string;
  createdAt: string;
  intent?: CopilotIntent;
  isScriptedDemo: boolean;
  contextChips: CopilotContextChips;
  citations: CopilotCitation[];
  proposedAction?: CopilotToolAction;
  limitations?: string[];
  refusal?: boolean;
}

/* -------------------------------------------------------------------------- */
/* 10. Monitoring, Diagnosis, Revision & Alert Settings (§6.10, FR-081–095)   */
/* -------------------------------------------------------------------------- */

export type ObservationCadence = 'MONTHLY' | 'DAILY' | 'INTERVAL';
export type ObservationSource = 'MANUAL_BILL' | 'UPLOADED_BILL' | 'INVERTER_EXPORT' | 'METER_CSV' | 'DEMO_FIXTURE';

export interface MonitoringObservation {
  id: string;
  siteId: string;
  periodStart: string;
  periodEnd: string;
  baselineKwh: number | null;
  weatherAdjustedKwh: number | null;
  actualKwh: number | null;
  gridImportKwh: number | null;
  demandKwh: number | null;
  billRm: number | null;
  coveragePct: number;
  baselineDeviationPct: number | null;
  adjustedDeviationPct: number | null;
  status: 'OPEN' | 'INVESTIGATING' | 'REVIEWED' | 'CLOSED' | 'EXCLUDED';
  decision: string;
  weatherEvidence?: string;
  source: ObservationSource;
  sourceLabel: string;
  cadence: ObservationCadence;
  isSimulated: boolean;
  importedAt?: string;
  excluded?: boolean;
  exclusionReason?: string;
}

export interface ObservationImportRow {
  periodStart: string;
  periodEnd: string;
  actualKwh?: number | null;
  weatherAdjustedKwh?: number | null;
  baselineKwh?: number | null;
  gridImportKwh?: number | null;
  demandKwh?: number | null;
  billRm?: number | null;
  coveragePct: number;
  timezone?: string;
  unit?: string;
  source: ObservationSource;
  cadence?: ObservationCadence;
}

export interface ObservationValidationIssue {
  rowIndex: number;
  period: string;
  code:
    | 'DUPLICATE_PERIOD'
    | 'OVERLAPPING_PERIOD'
    | 'NEGATIVE_VALUE'
    | 'IMPOSSIBLE_VALUE'
    | 'MISSING_INTERVAL'
    | 'INVALID_UNIT'
    | 'BILL_ONLY_NO_GENERATION'
    | 'LOW_COVERAGE';
  severity: 'ERROR' | 'WARNING';
  message: string;
}

export interface ObservationImportResult {
  accepted: MonitoringObservation[];
  rejected: { rowIndex: number; row: ObservationImportRow; reasons: string[] }[];
  issues: ObservationValidationIssue[];
}

export type DiagnosisCauseCategory =
  | 'WEATHER'
  | 'DEMAND_SHIFT'
  | 'CURTAILMENT'
  | 'EQUIPMENT'
  | 'SHADING'
  | 'DATA_QUALITY'
  | 'MODEL_ERROR';

export interface DiagnosisCause {
  category: DiagnosisCauseCategory;
  label: string;
  evidenceQuality: DataQuality;
  evidenceIds: string[];
  limitations: string[];
  nextAction: string;
}

export interface DiagnosisEventRecord {
  id: string;
  siteId: string;
  projectId: string;
  baselineSnapshotId: string;
  observationIds: string[];
  periodLabel: string;
  baselineKwh: number | null;
  adjustedKwh: number | null;
  actualKwh: number | null;
  baselineDeviationPct: number | null;
  adjustedDeviationPct: number | null;
  coveragePct: number;
  insufficientEvidence: boolean;
  persistentTriggerMet: boolean;
  candidateCauses: DiagnosisCause[];
  requiredEvidence: string[];
  proposedActions: string[];
  status: 'OPEN' | 'INVESTIGATING' | 'REVIEWED' | 'CLOSED' | 'SNOOZED';
  snoozeReason?: string;
  snoozedUntil?: string;
  proposedSnapshotId?: string;
  calibrationRequested?: boolean;
  createdAt: string;
}

export interface ExpansionCase {
  newKwp: number;
  nameplateKwp: number;
  effectiveYieldEquivalentKwp: number;
  annualDemandKwh: number;
  potentialGenerationKwh: number;
  selfUseKwh: number;
  exportKwh: number;
  gridImportKwh: number;
  renewableSharePct: number;
  annualAvoidedRm: number;
  incrementalCapexRm: number;
  incrementalOmRm: number;
  policyReviewRequired: boolean;
  installedCapacityKwp: number;
  incrementalAnnualNetRm: number;
  simpleIncrementalPaybackYears: number | null;
}

export type RevisionDecision =
  | 'PENDING'
  | 'ACCEPTED_FOR_REVIEW'
  | 'APPROVED_INTERNAL_DEMO'
  | 'DECLINED'
  | 'SNOOZED'
  | 'EVIDENCE_REQUESTED';

export interface RevisionCandidateOption {
  id: string;
  kind: 'MAINTAIN' | 'WAIT_FOR_DATA' | 'INSPECT_REPAIR' | 'RESCHEDULE_LOAD' | 'STORAGE' | 'EXPAND' | 'PROCUREMENT' | 'FINANCING';
  title: string;
  incrementalCapexRm: number;
  incrementalAnnualNetRm: number | null;
  incrementalPaybackYears: number | null;
  summary: string;
  policyReviewRequired: boolean;
  recommended: boolean;
}

export interface RevisionProposal {
  id: string;
  projectId: string;
  parentSnapshotId: string;
  diagnosisEventId?: string;
  status: 'IN_REVIEW' | 'APPROVED_DEMO' | 'DECLINED' | 'SNOOZED' | 'SUPERSEDED';
  proposedAdditionalKwp: number;
  actualInstalledKwp: number;
  proposedTotalKwp: number;
  incrementalCapexRm: number;
  incrementalAnnualNetRm: number;
  incrementalPaybackYears: number | null;
  requiredApproval: string[];
  /** Approving an internal revision never changes installed state until commissioning evidence. */
  acceptChangesInstalledState: false;
  declinePreservesOriginal: true;
  decision: RevisionDecision;
  decisionReason?: string;
  decidedBy?: string;
  decidedAt?: string;
  alternatives: RevisionCandidateOption[];
}

export interface MonitoringAlertSettings {
  projectId: string;
  version: number;
  coverageThresholdPct: number;
  weatherAdjustedAlarmPct: number;
  consecutivePeriodsForPersistentAlert: number;
  dailyIntervalAlarmPct: number;
  thresholdOrigin: string;
  shortWeatherEventAction: string;
  modelUpdate: string;
  updatedAt: string;
  updatedBy?: string;
}

export interface DeviceAdapterStatus {
  adapterName: string;
  mode: 'MOCK_OFFLINE' | 'NOT_CONNECTED';
  lastSyncAt: string | null;
  status: 'OFFLINE_DEMO' | 'UNAVAILABLE' | 'STALE';
  note: string;
}

export interface RegionalAggregateDto {
  zoneId: string;
  period: string;
  groupCount: number | null;
  suppressed: boolean;
  synthetic: boolean;
  assessed: number | null;
  feasible: number | null;
  rfq: number | null;
  financingArranged: number | null;
  signed: number | null;
  implemented: number | null;
  potentialCapacityKwp: number | null;
  verifiedCapacityKwp: number | null;
  barrierCounts: Record<string, number | null>;
}
