/**
 * Assessment field catalogue (FR-010, FR-014, FR-015, FR-017, FR-018, FR-020).
 * Every material input is an `Answer` with provenance, so any metric can open
 * its evidence. `unknown: true` is an explicit user choice and is never zero.
 */
import type { DataOrigin, DataQuality, ProjectMode } from '@/contracts/domain';

export type AnswerValue = string | number | boolean | null;

export interface Answer {
  value: AnswerValue;
  unknown: boolean;
  origin: DataOrigin;
  quality: DataQuality;
  sourceLabel: string;
  sourceUrl?: string;
  /** Value before the user's first edit — preserved for audit (FR-013/019). */
  original?: { value: AnswerValue; origin: DataOrigin; quality: DataQuality; sourceLabel: string };
  updatedAt?: string;
}

export type Answers = Record<string, Answer>;

export type StepId = 'site' | 'documents' | 'operations' | 'finance' | 'goals' | 'enrichment' | 'review';

export const STEPS: { id: StepId; labelKey: string }[] = [
  { id: 'site', labelKey: 'step.site' },
  { id: 'documents', labelKey: 'step.documents' },
  { id: 'operations', labelKey: 'step.operations' },
  { id: 'finance', labelKey: 'step.finance' },
  { id: 'goals', labelKey: 'step.goals' },
  { id: 'enrichment', labelKey: 'step.enrichment' },
  { id: 'review', labelKey: 'step.review' },
];

export type FieldKind = 'number' | 'text' | 'select' | 'date' | 'boolean';
export type Impact = 'HIGH' | 'MEDIUM' | 'LOW';
export type EvidenceCategory = 'SITE' | 'OWNERSHIP' | 'ENERGY' | 'FINANCE' | 'GOALS' | 'DOCUMENT';

export interface FieldDef {
  key: string;
  label: string;
  step: StepId;
  kind: FieldKind;
  unit?: string;
  options?: { value: string; label: string }[];
  min?: number;
  max?: number;
  modes: ProjectMode[];
  /** Required for completing its step in these modes (answer or explicit unknown). */
  requiredFor: ProjectMode[];
  /** Only applicable when this returns true (conditional fields). */
  appliesWhen?: (answers: Answers) => boolean;
  allowUnknown: boolean;
  category: EvidenceCategory;
  impact: Impact;
  /** Position in the canonical adaptive question order (§3.2); lower first. */
  questionOrder?: number;
  questionReason?: string;
  affectedPathways?: string[];
  help?: string;
}

const isRented = (a: Answers) => a.ownership?.value === 'RENTED';

export const FIELD_DEFS: FieldDef[] = [
  // ── Site & mode ────────────────────────────────────────────────────────
  {
    key: 'directTnbAccount', label: 'Direct TNB account holder', step: 'site', kind: 'select',
    options: [{ value: 'YES', label: 'Yes — direct account' }, { value: 'NO', label: 'No — landlord / shared account' }],
    modes: ['EXISTING'], requiredFor: ['EXISTING'], allowUnknown: true, category: 'OWNERSHIP', impact: 'HIGH',
    questionOrder: 10, questionReason: 'Account structure decides ATAP screening and GET/Greenpath review.',
    affectedPathways: ['P-LOAN', 'P-PPA', 'P-GET'],
  },
  {
    key: 'multiTenant', label: 'Multi-tenant premises', step: 'site', kind: 'select',
    options: [{ value: 'NO', label: 'No — single consumer' }, { value: 'YES', label: 'Yes — multi-tenant' }],
    modes: ['EXISTING'], requiredFor: [], allowUnknown: true, category: 'OWNERSHIP', impact: 'MEDIUM',
    questionOrder: 11, questionReason: 'ATAP excludes certain multi-tenant consumers.', affectedPathways: ['P-LOAN'],
  },
  {
    key: 'existingSolarProgramme', label: 'Existing solar arrangement', step: 'site', kind: 'select',
    options: [{ value: 'NONE', label: 'None' }, { value: 'NEM', label: 'Legacy NEM' }, { value: 'FIT', label: 'FiT' }, { value: 'OTHER', label: 'Other' }],
    modes: ['EXISTING'], requiredFor: [], allowUnknown: true, category: 'OWNERSHIP', impact: 'MEDIUM',
    questionOrder: 12, questionReason: 'Existing scheme exceptions may terminate or block a new ATAP arrangement.',
    affectedPathways: ['P-LOAN', 'P-PPA'],
  },
  {
    key: 'ownership', label: 'Property ownership', step: 'site', kind: 'select',
    options: [{ value: 'OWNED', label: 'Owned' }, { value: 'RENTED', label: 'Rented' }, { value: 'UNKNOWN', label: 'Not sure' }],
    modes: ['EXISTING', 'FUTURE'], requiredFor: ['EXISTING'], allowUnknown: true, category: 'OWNERSHIP', impact: 'HIGH',
    questionOrder: 20, questionReason: 'Rented premises need landlord consent and lease terms before any on-site installation.',
    affectedPathways: ['P-LOAN', 'P-PPA'],
  },
  {
    key: 'consent', label: 'Landlord consent for installation', step: 'site', kind: 'select',
    options: [{ value: 'GRANTED', label: 'Granted (evidence needed)' }, { value: 'PENDING', label: 'Pending' }, { value: 'DECLINED', label: 'Declined' }],
    modes: ['EXISTING', 'FUTURE'], requiredFor: ['EXISTING'], appliesWhen: isRented, allowUnknown: true,
    category: 'OWNERSHIP', impact: 'HIGH', questionOrder: 21,
    questionReason: 'Without written permission, proposed rooftop panels stay conditional and a consent blocker opens.',
    affectedPathways: ['P-LOAN', 'P-PPA'],
  },
  {
    key: 'leaseEnd', label: 'Lease end date', step: 'site', kind: 'date',
    modes: ['EXISTING', 'FUTURE'], requiredFor: ['EXISTING'], appliesWhen: isRented, allowUnknown: true,
    category: 'OWNERSHIP', impact: 'HIGH', questionOrder: 22,
    questionReason: 'A lease ending before a 10-year PPA creates a term gap that must be resolved before signing.',
    affectedPathways: ['P-PPA', 'P-LOAN'],
  },
  {
    key: 'footprintAreaM2', label: 'Building footprint', step: 'site', kind: 'number', unit: 'm²', min: 1, max: 1_000_000,
    modes: ['EXISTING'], requiredFor: ['EXISTING'], allowUnknown: true, category: 'SITE', impact: 'MEDIUM',
    help: 'GIS area is approximate — not certified roof area or ownership proof.',
  },
  {
    key: 'roofUsableAreaM2', label: 'Usable roof area', step: 'site', kind: 'number', unit: 'm²', min: 0, max: 1_000_000,
    modes: ['EXISTING', 'FUTURE'], requiredFor: [], allowUnknown: true, category: 'SITE', impact: 'MEDIUM',
  },
  {
    key: 'buildingHeightM', label: 'Building height', step: 'site', kind: 'number', unit: 'm', min: 0, max: 300,
    modes: ['EXISTING', 'FUTURE'], requiredFor: [], allowUnknown: true, category: 'SITE', impact: 'LOW',
    help: 'Unknown height stays unknown; schematic 3D uses an explicit assumption.',
  },
  {
    key: 'proposedAreaM2', label: 'Proposed plot area', step: 'site', kind: 'number', unit: 'm²', min: 1, max: 10_000_000,
    modes: ['FUTURE'], requiredFor: ['FUTURE'], allowUnknown: false, category: 'SITE', impact: 'HIGH',
  },
  {
    key: 'developmentStage', label: 'Development stage', step: 'site', kind: 'select',
    options: [{ value: 'CONCEPT', label: 'Concept' }, { value: 'PLANNING', label: 'Planning' }, { value: 'APPROVED', label: 'Approved (evidence needed)' }, { value: 'CONSTRUCTION', label: 'Under construction' }],
    modes: ['FUTURE'], requiredFor: ['FUTURE'], allowUnknown: false, category: 'SITE', impact: 'MEDIUM',
  },
  // ── Operations ─────────────────────────────────────────────────────────
  {
    key: 'industry', label: 'Industry', step: 'operations', kind: 'text',
    modes: ['EXISTING', 'FUTURE'], requiredFor: ['EXISTING', 'FUTURE'], allowUnknown: false, category: 'ENERGY', impact: 'MEDIUM',
  },
  {
    key: 'operatingHours', label: 'Operating hours per day', step: 'operations', kind: 'number', unit: 'h/day', min: 0, max: 24,
    modes: ['EXISTING'], requiredFor: [], allowUnknown: true, category: 'ENERGY', impact: 'MEDIUM',
    questionOrder: 50, questionReason: 'No interval data — operating pattern refines the assumed load profile.',
    affectedPathways: ['P-LOAN', 'P-PPA'],
  },
  {
    key: 'shifts', label: 'Shifts per day', step: 'operations', kind: 'number', min: 0, max: 4,
    modes: ['EXISTING'], requiredFor: [], allowUnknown: true, category: 'ENERGY', impact: 'LOW',
  },
  {
    key: 'seasonalPattern', label: 'Seasonal pattern', step: 'operations', kind: 'select',
    options: [{ value: 'FLAT', label: 'Flat year-round' }, { value: 'SEASONAL', label: 'Seasonal peaks' }],
    modes: ['EXISTING'], requiredFor: [], allowUnknown: true, category: 'ENERGY', impact: 'LOW',
  },
  {
    key: 'annualDemandKwh', label: 'Annual electricity demand', step: 'operations', kind: 'number', unit: 'kWh', min: 0, max: 1_000_000_000,
    modes: ['EXISTING'], requiredFor: ['EXISTING'], allowUnknown: true, category: 'ENERGY', impact: 'HIGH',
    help: 'Quick Scan may use an estimate; bills or meter data make it actual.',
  },
  {
    key: 'maxDemandKw', label: 'Maximum demand (MD)', step: 'operations', kind: 'number', unit: 'kW', min: 0, max: 1_000_000,
    modes: ['EXISTING'], requiredFor: [], allowUnknown: true, category: 'ENERGY', impact: 'MEDIUM',
    help: 'Mean of 12 monthly MD records. Monthly aggregates cannot prove MD savings.',
  },
  {
    key: 'commissioningDate', label: 'Target occupancy / commissioning', step: 'operations', kind: 'date',
    modes: ['FUTURE'], requiredFor: ['FUTURE'], allowUnknown: true, category: 'ENERGY', impact: 'MEDIUM',
  },
  {
    key: 'demandCase', label: 'Projected demand case', step: 'operations', kind: 'select',
    options: [{ value: 'LOW', label: 'Low' }, { value: 'BASE', label: 'Base' }, { value: 'HIGH', label: 'High' }],
    modes: ['FUTURE'], requiredFor: ['FUTURE'], allowUnknown: false, category: 'ENERGY', impact: 'HIGH',
  },
  // ── Finance ────────────────────────────────────────────────────────────
  {
    key: 'availableCashRm', label: 'Available cash', step: 'finance', kind: 'number', unit: 'RM', min: 0, max: 1e10,
    modes: ['EXISTING', 'FUTURE'], requiredFor: ['EXISTING'], allowUnknown: true, category: 'FINANCE', impact: 'HIGH',
    questionOrder: 30, questionReason: 'Cash and reserve set the deployable capital and liquidity guardrail.',
    affectedPathways: ['P-LOAN', 'P-CASH'],
  },
  {
    key: 'reserveRm', label: 'Minimum operating reserve', step: 'finance', kind: 'number', unit: 'RM', min: 0, max: 1e10,
    modes: ['EXISTING', 'FUTURE'], requiredFor: ['EXISTING'], allowUnknown: true, category: 'FINANCE', impact: 'HIGH',
    questionOrder: 31, questionReason: 'Reserve is protected before any equity is committed.', affectedPathways: ['P-LOAN', 'P-CASH'],
  },
  {
    key: 'budgetRm', label: 'Approved investment budget', step: 'finance', kind: 'number', unit: 'RM', min: 0, max: 1e10,
    modes: ['EXISTING', 'FUTURE'], requiredFor: ['EXISTING', 'FUTURE'], allowUnknown: true, category: 'FINANCE', impact: 'HIGH',
    questionOrder: 32, questionReason: 'Budget caps upfront equity; budget failure is not legal ineligibility.',
    affectedPathways: ['P-LOAN', 'P-CASH', 'P-LOAN-250', 'P-LOAN-300'],
  },
  {
    key: 'financingPreference', label: 'Financing preference', step: 'finance', kind: 'select',
    options: [{ value: 'NONE', label: 'No preference' }, { value: 'LOAN', label: 'Loan' }, { value: 'PPA', label: 'PPA / lease' }, { value: 'CASH', label: 'Cash' }],
    modes: ['EXISTING', 'FUTURE'], requiredFor: [], allowUnknown: true, category: 'FINANCE', impact: 'LOW',
  },
  {
    key: 'implementationDate', label: 'Target implementation date', step: 'finance', kind: 'date',
    modes: ['EXISTING'], requiredFor: [], allowUnknown: true, category: 'GOALS', impact: 'MEDIUM',
    questionOrder: 40, questionReason: 'Implementation date fixes year 1 for degradation, tariff and scheme terms.',
    affectedPathways: ['P-LOAN', 'P-PPA', 'P-GET'],
  },
  {
    key: 'stagedConstruction', label: 'Staged construction', step: 'finance', kind: 'select',
    options: [{ value: 'NO', label: 'Single phase' }, { value: 'YES', label: 'Staged' }],
    modes: ['FUTURE'], requiredFor: [], allowUnknown: true, category: 'FINANCE', impact: 'LOW',
  },
  // ── Goals ──────────────────────────────────────────────────────────────
  {
    key: 'renewableTargetPct', label: 'Renewable electricity target', step: 'goals', kind: 'number', unit: '%', min: 0, max: 100,
    modes: ['EXISTING', 'FUTURE'], requiredFor: ['EXISTING', 'FUTURE'], allowUnknown: true, category: 'GOALS', impact: 'HIGH',
    questionOrder: 60, questionReason: 'Target separates physical on-site share from contractual procurement routes.',
    affectedPathways: ['P-GET', 'P-HYBRID'],
  },
  {
    key: 'targetDeadline', label: 'Target deadline', step: 'goals', kind: 'date',
    modes: ['EXISTING', 'FUTURE'], requiredFor: [], allowUnknown: true, category: 'GOALS', impact: 'LOW',
  },
  {
    key: 'priority', label: 'Main priority', step: 'goals', kind: 'select',
    options: [
      { value: 'LIFECYCLE_VALUE', label: 'Best lifecycle value' },
      { value: 'LOW_UPFRONT', label: 'Lowest upfront' },
      { value: 'TARGET', label: 'Reach renewable target' },
      { value: 'LOW_RISK', label: 'Lowest risk' },
    ],
    modes: ['EXISTING', 'FUTURE'], requiredFor: [], allowUnknown: false, category: 'GOALS', impact: 'LOW',
  },
  {
    key: 'technicalStudy', label: 'Technical study or quotation available', step: 'goals', kind: 'select',
    options: [{ value: 'NONE', label: 'None yet' }, { value: 'QUOTE', label: 'Have a quotation' }, { value: 'STUDY', label: 'Have a technical study' }],
    modes: ['EXISTING'], requiredFor: [], allowUnknown: true, category: 'GOALS', impact: 'MEDIUM',
    questionOrder: 70, questionReason: 'Quotes and studies replace synthetic CAPEX and engineering assumptions.',
    affectedPathways: ['P-LOAN', 'P-CASH'],
  },
];

export const FIELD_BY_KEY: Record<string, FieldDef> = Object.fromEntries(FIELD_DEFS.map((f) => [f.key, f]));

export function isApplicable(def: FieldDef, mode: ProjectMode, answers: Answers): boolean {
  if (!def.modes.includes(mode)) return false;
  return def.appliesWhen ? def.appliesWhen(answers) : true;
}

export function fieldsForStep(step: StepId, mode: ProjectMode, answers: Answers): FieldDef[] {
  return FIELD_DEFS.filter((f) => f.step === step && isApplicable(f, mode, answers));
}

export function isAnswered(a: Answer | undefined): boolean {
  if (!a) return false;
  return a.unknown || (a.value !== null && a.value !== '');
}

/** Create a user-entered answer, preserving the original on first edit. */
export function userAnswer(prev: Answer | undefined, value: AnswerValue, now: string): Answer {
  const original =
    prev?.original ??
    (prev && (prev.value !== null || prev.unknown)
      ? { value: prev.value, origin: prev.origin, quality: prev.quality, sourceLabel: prev.sourceLabel }
      : undefined);
  return {
    value,
    unknown: false,
    origin: 'USER',
    quality: value === null || value === '' ? 'MISSING' : 'ASSUMED',
    sourceLabel: 'Entered by user (unverified)',
    original,
    updatedAt: now,
  };
}

export function unknownAnswer(prev: Answer | undefined, now: string): Answer {
  const base = userAnswer(prev, null, now);
  return { ...base, unknown: true, quality: 'MISSING', sourceLabel: 'Marked unknown by user' };
}
