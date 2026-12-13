/**
 * Shared representative contracts — original spec §9.2.
 * P01 maintains this module as the integration baseline; other packages
 * extend through their own modules rather than redefining these types.
 */
export type DataQuality = 'VERIFIED' | 'ESTIMATED' | 'ASSUMED' | 'MISSING';
export type DataOrigin = 'USER' | 'DOCUMENT' | 'PUBLIC_SOURCE' | 'MODEL' | 'DEMO';
export type Screening = 'ELIGIBLE' | 'CONDITIONAL' | 'INSUFFICIENT_EVIDENCE' | 'INELIGIBLE';
export type ProjectMode = 'EXISTING' | 'FUTURE';
export type Role =
  | 'BUSINESS'
  | 'APPROVER'
  | 'DEVELOPER'
  | 'LANDLORD'
  | 'PROVIDER'
  | 'FINANCE'
  | 'POLICY_ADMIN'
  | 'REGIONAL';

export interface EvidenceRef {
  id: string;
  quality: DataQuality;
  origin: DataOrigin;
  sourceLabel: string;
  sourceUrl?: string;
  sourceDocumentId?: string;
  clauseOrPage?: string;
  observedAt?: string;
  fetchedAt?: string;
  verifiedAt?: string;
  verifiedBy?: string;
  assumptions?: string[];
  limitations?: string[];
}

export interface Datum<T> {
  value: T | null;
  unit?: string;
  evidence: EvidenceRef;
}

export type Ownership = 'OWNED' | 'RENTED' | 'UNKNOWN';
export type ConsentState = 'GRANTED' | 'PENDING' | 'DECLINED' | 'UNKNOWN';

export interface SiteProfile {
  id: string;
  mode: ProjectMode;
  name: string;
  organisationId: string;
  location: Datum<[number, number]>;
  footprintAreaM2: Datum<number>;
  roofUsableAreaM2: Datum<number>;
  buildingHeightM: Datum<number>;
  ownership: Datum<Ownership>;
  consent: Datum<ConsentState>;
  leaseEnd: Datum<string>;
  industry: Datum<string>;
  annualDemandKwh: Datum<number>;
  maxDemandKw: Datum<number>;
  intervalLoadId?: string;
  availableCashRm: Datum<number>;
  reserveRm: Datum<number>;
  budgetRm: Datum<number>;
  renewableTargetPct: Datum<number>;
}

export interface Asset {
  id: string;
  kind: 'PV' | 'BATTERY' | 'INVERTER' | 'CARPORT' | 'BUILDING' | 'OTHER';
  state: 'INSTALLED' | 'PROPOSED' | 'DECOMMISSION_PROPOSED';
  position: [number, number, number];
  rotationDeg: number;
  quantity?: number;
  unitRatingW?: number;
  capacityKwp?: number;
  acCapacityKw?: number;
  batteryKwh?: number;
  geometryRef?: string;
  evidenceIds: string[];
}

export interface RuleCheck {
  ruleId: string;
  versionId: string;
  status: 'PASS' | 'FAIL' | 'UNKNOWN' | 'CONDITIONAL' | 'NA';
  actual?: string;
  expected?: string;
  explanation: string;
  evidenceIds: string[];
}

export interface Blocker {
  id: string;
  category: string;
  severity: 'BLOCKING' | 'REVIEW' | 'INFO';
  status: 'OPEN' | 'PENDING' | 'RESOLVED' | 'DECLINED';
  ownerRole: Role;
  requiredEvidence: string[];
  nextActions: string[];
  affectedScenarioIds: string[];
}

/** Scenario result per §9.2, as carried by the canonical fixture (Datum fields). Owned by P02. */
export interface ScenarioResult {
  projectId: string;
  scenarioId: string;
  revision: number;
  evaluatedAt: string;
  calculationVersion: string;
  screening: Screening;
  readyToCommit: boolean;
  budgetFeasible?: boolean;
  capacityKwp: Datum<number>;
  annualGenerationKwh: Datum<number>;
  potentialGenerationKwh?: Datum<number>;
  selfUseKwh: Datum<number>;
  exportKwh: Datum<number>;
  curtailmentKwh: Datum<number>;
  gridImportKwh: Datum<number>;
  /** Physical on-site self-use share; contractual certificates are reported separately. */
  renewableSharePct: Datum<number>;
  contractualClaimPct?: Datum<number>;
  upfrontRm: Datum<number>;
  monthlyDebtRm: Datum<number>;
  annualNetRm: Datum<number>;
  npvRm: Datum<number>;
  paybackYears: Datum<number>;
  irRPercent: Datum<number>;
  annualCashflows: (number | null)[];
  ruleChecks: RuleCheck[];
  blockers: Blocker[];
  changeExplanation: string[];
  limitations: string[];
}

/** Common error contract (§9.3). */
export interface ServiceError {
  code: string;
  message: string;
  fieldErrors?: Record<string, string>;
  retryable: boolean;
  requestId: string;
}

export type AcquisitionStatus =
  | 'QUEUED'
  | 'RUNNING'
  | 'COMPLETE'
  | 'FAILED'
  | 'NOT_AVAILABLE'
  | 'NEEDS_REVIEW';

export interface AcquisitionTask {
  id: string;
  label: string;
  status: AcquisitionStatus;
  source: string;
  method: string;
  date?: string;
  quality: DataQuality;
  detail: string;
  override?: { value: string; reason: string; origin: DataOrigin; at: string };
}

export interface ExtractedField {
  key: string;
  label: string;
  originalValue: string | number | null;
  correctedValue?: string | number | null;
  unit?: string;
  sourcePage: string;
  status: 'REVIEW_REQUIRED' | 'CONFIRMED' | 'CORRECTED' | 'UNKNOWN';
  confidence: number | null;
}

export interface DocumentRecord {
  id: string;
  name: string;
  kind: 'TNB_BILL' | 'METER_CSV' | 'LEASE' | 'ESG_LETTER' | 'EXISTING_SYSTEM' | 'MASTERPLAN' | 'OTHER';
  sizeBytes: number;
  mimeType: string;
  isDemo: boolean;
  status: 'QUEUED' | 'UPLOADING' | 'UPLOADED' | 'EXTRACTING' | 'REVIEW' | 'NO_EXTRACTION' | 'FAILED' | 'CANCELLED';
  extraction?: { adapter: 'MOCK' | 'VERIFIED'; label: string; fields: ExtractedField[] };
  error?: string;
}

export interface ProjectSummary {
  id: string;
  siteId: string;
  mode: ProjectMode;
  selectedScenarioId: string;
  status: string;
  name: string;
  siteLabel: string;
  owner: string;
  lifecycleStage: string;
  lastUpdated: string;
  evidenceCount: number;
  blockerCount: number;
  isDemo: boolean;
  isUserCreated?: boolean;
  archived?: boolean;
}

export type AppEvent =
  | { type: 'QUOTE_CONFIRMED' | 'FINANCE_DECLINED' | 'OBSERVATION_IMPORTED' | 'DIAGNOSIS_CREATED' | 'REVISION_APPROVED' | 'P04_WORKFLOW_CHANGED'; projectId: string; scenarioId: string; snapshotId: string; revision: number; action: string }
  | { type: 'ASSESSMENT_INPUT_CHANGED'; projectId: string; field: string; revision: number }
  | { type: 'SCENARIO_EVALUATED'; projectId: string; scenarioId: string; revision: number }
  | { type: 'POLICY_VERSION_PUBLISHED'; priorVersionId: string; successorVersionId: string }
  | { type: 'DEMO_RESET'; generation: number }
  | { type: 'CONSENT_CHANGED'; projectId: string }
  | { type: 'REGIONAL_CONSENT_REVOKED'; at: string };
