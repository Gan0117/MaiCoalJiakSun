/**
 * Pure domain module for Adoption Workflows, 8-Stage Milestone Dependency
 * Resolution, 9 §6.09 Workstream State Machines, 12-State Loan FSM, and
 * Version-Bound Approval Staleness Detection (FR-067, FR-068, FR-075–079).
 */
import type { Blocker, Role } from '@/contracts/domain';
import type {
  AdoptionWorkstream,
  ApprovalDiff,
  ApprovalRecord,
  DeclineAlternativePath,
  ExternalApprovalEvidence,
  FinanceApplication,
  LoanWorkflowState,
  Milestone,
  MilestoneStatus,
  WorkstreamId,
  WorkstreamStatus,
} from '@/contracts/p04';

/* -------------------------------------------------------------------------- */
/* 1. 12-State Loan FSM (§6.08, FR-075, FR-076, FR-077, FR-078)               */
/* -------------------------------------------------------------------------- */

export const LOAN_WORKFLOW_STATES: readonly LoanWorkflowState[] = [
  'NOT_STARTED',
  'DRAFT',
  'MISSING_DOCUMENTS',
  'READY_FOR_SUBMISSION',
  'SUBMITTED_DEMO',
  'UNDER_REVIEW_DEMO',
  'ADDITIONAL_DOCUMENTS_REQUESTED',
  'INDICATIVE_OFFER_DEMO',
  'APPROVED_DEMO',
  'DECLINED_DEMO',
  'ACCEPTED_DEMO',
  'WITHDRAWN',
] as const;

export const LOAN_TRANSITIONS: Record<LoanWorkflowState, LoanWorkflowState[]> = {
  NOT_STARTED: ['DRAFT', 'MISSING_DOCUMENTS'],
  DRAFT: ['MISSING_DOCUMENTS', 'READY_FOR_SUBMISSION', 'WITHDRAWN'],
  MISSING_DOCUMENTS: ['READY_FOR_SUBMISSION', 'WITHDRAWN'],
  READY_FOR_SUBMISSION: ['SUBMITTED_DEMO', 'MISSING_DOCUMENTS', 'WITHDRAWN'],
  SUBMITTED_DEMO: ['UNDER_REVIEW_DEMO', 'WITHDRAWN'],
  UNDER_REVIEW_DEMO: ['ADDITIONAL_DOCUMENTS_REQUESTED', 'INDICATIVE_OFFER_DEMO', 'DECLINED_DEMO', 'WITHDRAWN'],
  ADDITIONAL_DOCUMENTS_REQUESTED: ['UNDER_REVIEW_DEMO', 'MISSING_DOCUMENTS', 'WITHDRAWN'],
  INDICATIVE_OFFER_DEMO: ['APPROVED_DEMO', 'DECLINED_DEMO', 'WITHDRAWN'],
  APPROVED_DEMO: ['ACCEPTED_DEMO', 'WITHDRAWN'],
  DECLINED_DEMO: ['DRAFT', 'WITHDRAWN'],
  ACCEPTED_DEMO: ['WITHDRAWN'],
  WITHDRAWN: ['DRAFT'],
};

export interface LoanTransitionInput {
  targetState: LoanWorkflowState;
  actor: Role | 'AI';
  actorName: string;
  now?: string;
  externalEvidence?: ExternalApprovalEvidence;
  declineReason?: string;
  alternativePaths?: DeclineAlternativePath[];
}

export interface LoanTransitionResult {
  ok: boolean;
  error?: string;
  application: FinanceApplication;
}

const AI_FORBIDDEN_LOAN_STATES = new Set<LoanWorkflowState>([
  'SUBMITTED_DEMO',
  'APPROVED_DEMO',
  'DECLINED_DEMO',
  'ACCEPTED_DEMO',
  'WITHDRAWN',
]);

const DEFAULT_DECLINE_ALTERNATIVES: DeclineAlternativePath[] = [
  {
    scenarioId: 'P-PPA',
    label: 'Zero-upfront PPA (P-PPA)',
    upfrontRm: 0,
    annualNetRm: 22950,
    rationale: 'Eliminates RM 120,000 equity outlay and bank debt; subject to 10-year contract and landlord consent.',
  },
  {
    scenarioId: 'P-LOAN-150',
    label: 'Staged / smaller 150 kWp system (P-LOAN-150)',
    upfrontRm: 90000,
    annualNetRm: 37767.2,
    rationale: 'Reduces requested loan principal to RM 360,000 and preserves additional operating liquidity.',
  },
];

export function transitionLoanState(
  app: FinanceApplication,
  input: LoanTransitionInput,
): LoanTransitionResult {
  const { targetState, actor, now = new Date().toISOString() } = input;

  // FR-076 / NFR-032: AI cannot approve, submit, accept or decline financing.
  if (actor === 'AI' && AI_FORBIDDEN_LOAN_STATES.has(targetState)) {
    return {
      ok: false,
      error: `AI cannot transition financing application to ${targetState}. Authorised human confirmation and external evidence are required.`,
      application: app,
    };
  }

  const allowed = LOAN_TRANSITIONS[app.state] ?? [];
  if (!allowed.includes(targetState)) {
    return {
      ok: false,
      error: `Invalid loan transition from ${app.state} to ${targetState}.`,
      application: app,
    };
  }

  // Cannot reach READY_FOR_SUBMISSION or SUBMITTED_DEMO while required docs are missing.
  const missingRequiredDocs = app.documents.filter((d) => d.required && d.state === 'MISSING');
  if ((targetState === 'READY_FOR_SUBMISSION' || targetState === 'SUBMITTED_DEMO') && missingRequiredDocs.length > 0) {
    return {
      ok: false,
      error: `Cannot move to ${targetState}: ${missingRequiredDocs.length} required document(s) still missing (${missingRequiredDocs.map((d) => d.name).join(', ')}).`,
      application: app,
    };
  }

  // External lender approval requires explicit external evidence and authorised role.
  if (targetState === 'APPROVED_DEMO') {
    if (!input.externalEvidence || !input.externalEvidence.referenceId.trim()) {
      return {
        ok: false,
        error: 'Recording APPROVED_DEMO requires explicit external approval evidence (reference ID & label).',
        application: app,
      };
    }
    if (actor !== 'FINANCE' && actor !== 'APPROVER' && actor !== 'BUSINESS') {
      return {
        ok: false,
        error: `Role ${actor} is not authorised to record lender approval evidence.`,
        application: app,
      };
    }
  }

  // Offer acceptance requires human business/approver confirmation and does NOT equal disbursement.
  if (targetState === 'ACCEPTED_DEMO' && actor !== 'BUSINESS' && actor !== 'APPROVER' && actor !== 'DEVELOPER') {
    return {
      ok: false,
      error: `Role ${actor} cannot accept a financing offer on behalf of the business.`,
      application: app,
    };
  }

  const next: FinanceApplication = {
    ...app,
    state: targetState,
    approved: targetState === 'APPROVED_DEMO' || targetState === 'ACCEPTED_DEMO' ? true : targetState === 'DECLINED_DEMO' || targetState === 'WITHDRAWN' ? false : app.approved,
    // Acceptance never implies disbursement (FR-076).
    disbursed: targetState === 'ACCEPTED_DEMO' ? false : app.disbursed,
    disbursementStatus: targetState === 'ACCEPTED_DEMO' ? 'NOT_DISBURSED' : app.disbursementStatus,
    externalApprovalEvidence: targetState === 'APPROVED_DEMO' ? input.externalEvidence : app.externalApprovalEvidence,
    declineReason: targetState === 'DECLINED_DEMO' ? (input.declineReason ?? 'Lender declined in demo workflow') : app.declineReason,
    alternativePaths:
      targetState === 'DECLINED_DEMO'
        ? (input.alternativePaths && input.alternativePaths.length > 0 ? input.alternativePaths : DEFAULT_DECLINE_ALTERNATIVES)
        : app.alternativePaths,
    updatedAt: now,
  };

  return { ok: true, application: next };
}

/** Separate explicit disbursement step — only valid after ACCEPTED_DEMO and never by AI. */
export function recordLoanDisbursement(
  app: FinanceApplication,
  actor: Role | 'AI',
  now = new Date().toISOString(),
): LoanTransitionResult {
  if (actor === 'AI') {
    return { ok: false, error: 'AI cannot record funding disbursement.', application: app };
  }
  if (app.state !== 'ACCEPTED_DEMO') {
    return { ok: false, error: 'Funding disbursement can only be recorded after offer is ACCEPTED_DEMO.', application: app };
  }
  return {
    ok: true,
    application: {
      ...app,
      disbursed: true,
      disbursementStatus: 'DISBURSED_DEMO',
      updatedAt: now,
    },
  };
}

/* -------------------------------------------------------------------------- */
/* 2. All 9 §6.09 Adoption Workstream State Machines                          */
/* -------------------------------------------------------------------------- */

export const WORKSTREAM_TRANSITIONS: Record<WorkstreamId, Record<WorkstreamStatus, WorkstreamStatus[]>> = {
  INTERNAL_APPROVAL: {
    NOT_STARTED: ['PENDING'],
    DRAFT: ['PENDING'],
    PENDING: ['APPROVED_DEMO', 'DECLINED_DEMO', 'CHANGES_REQUESTED'],
    CHANGES_REQUESTED: ['PENDING'],
    APPROVED_DEMO: ['PENDING'], // re-review if material change occurs
    DECLINED_DEMO: ['PENDING'],
    SCHEDULED: [],
    IN_PROGRESS: [],
    CONDITIONAL: [],
    COMPLETED_DEMO: [],
    BLOCKED: ['PENDING'],
  },
  PROPERTY_CONSENT: {
    NOT_STARTED: ['DRAFT'],
    DRAFT: ['PENDING'],
    PENDING: ['APPROVED_DEMO', 'DECLINED_DEMO', 'CHANGES_REQUESTED'],
    CHANGES_REQUESTED: ['PENDING'],
    APPROVED_DEMO: ['PENDING'], // invalidated if layout changes
    DECLINED_DEMO: ['DRAFT', 'PENDING'],
    SCHEDULED: [],
    IN_PROGRESS: [],
    CONDITIONAL: [],
    COMPLETED_DEMO: [],
    BLOCKED: ['DRAFT', 'PENDING'],
  },
  SITE_INSPECTION: {
    NOT_STARTED: ['PENDING'],
    DRAFT: ['PENDING'],
    PENDING: ['SCHEDULED'],
    SCHEDULED: ['COMPLETED_DEMO', 'CONDITIONAL', 'DECLINED_DEMO'],
    CONDITIONAL: ['COMPLETED_DEMO', 'DECLINED_DEMO'],
    COMPLETED_DEMO: [],
    DECLINED_DEMO: ['PENDING'],
    IN_PROGRESS: ['COMPLETED_DEMO', 'CONDITIONAL', 'DECLINED_DEMO'],
    CHANGES_REQUESTED: ['PENDING'],
    APPROVED_DEMO: [],
    BLOCKED: ['PENDING'],
  },
  RFQ: {
    NOT_STARTED: ['DRAFT'],
    DRAFT: ['PENDING', 'IN_PROGRESS'],
    PENDING: ['IN_PROGRESS', 'COMPLETED_DEMO'],
    IN_PROGRESS: ['COMPLETED_DEMO'],
    COMPLETED_DEMO: ['DRAFT'],
    SCHEDULED: [],
    CONDITIONAL: [],
    CHANGES_REQUESTED: ['DRAFT'],
    APPROVED_DEMO: [],
    DECLINED_DEMO: ['DRAFT'],
    BLOCKED: ['DRAFT'],
  },
  FINANCING: {
    NOT_STARTED: ['DRAFT', 'PENDING'],
    DRAFT: ['PENDING', 'IN_PROGRESS'],
    PENDING: ['IN_PROGRESS', 'APPROVED_DEMO', 'DECLINED_DEMO'],
    IN_PROGRESS: ['APPROVED_DEMO', 'DECLINED_DEMO', 'CONDITIONAL'],
    CONDITIONAL: ['APPROVED_DEMO', 'DECLINED_DEMO'],
    APPROVED_DEMO: ['COMPLETED_DEMO'],
    COMPLETED_DEMO: [],
    DECLINED_DEMO: ['DRAFT', 'PENDING'],
    SCHEDULED: [],
    CHANGES_REQUESTED: ['PENDING'],
    BLOCKED: ['PENDING'],
  },
  REGULATORY: {
    NOT_STARTED: ['DRAFT', 'PENDING'],
    DRAFT: ['PENDING'],
    PENDING: ['IN_PROGRESS', 'APPROVED_DEMO', 'DECLINED_DEMO', 'CONDITIONAL'],
    IN_PROGRESS: ['APPROVED_DEMO', 'DECLINED_DEMO', 'CONDITIONAL'],
    CONDITIONAL: ['APPROVED_DEMO', 'DECLINED_DEMO'],
    APPROVED_DEMO: [],
    DECLINED_DEMO: ['PENDING'],
    SCHEDULED: [],
    CHANGES_REQUESTED: ['PENDING'],
    COMPLETED_DEMO: [],
    BLOCKED: ['PENDING'],
  },
  CONTRACT: {
    NOT_STARTED: ['DRAFT'],
    DRAFT: ['PENDING'],
    PENDING: ['APPROVED_DEMO', 'DECLINED_DEMO', 'CHANGES_REQUESTED'],
    CHANGES_REQUESTED: ['DRAFT', 'PENDING'],
    APPROVED_DEMO: ['COMPLETED_DEMO'],
    COMPLETED_DEMO: [],
    DECLINED_DEMO: ['DRAFT'],
    SCHEDULED: [],
    IN_PROGRESS: ['APPROVED_DEMO', 'DECLINED_DEMO'],
    CONDITIONAL: [],
    BLOCKED: ['DRAFT'],
  },
  INSTALLATION: {
    NOT_STARTED: ['SCHEDULED', 'IN_PROGRESS'],
    DRAFT: ['SCHEDULED'],
    PENDING: ['SCHEDULED', 'IN_PROGRESS'],
    SCHEDULED: ['IN_PROGRESS'],
    IN_PROGRESS: ['COMPLETED_DEMO'],
    COMPLETED_DEMO: [],
    CONDITIONAL: ['IN_PROGRESS'],
    CHANGES_REQUESTED: ['IN_PROGRESS'],
    APPROVED_DEMO: [],
    DECLINED_DEMO: ['NOT_STARTED'],
    BLOCKED: ['SCHEDULED'],
  },
  VERIFICATION: {
    NOT_STARTED: ['PENDING', 'IN_PROGRESS'],
    DRAFT: ['PENDING'],
    PENDING: ['IN_PROGRESS', 'COMPLETED_DEMO'],
    IN_PROGRESS: ['COMPLETED_DEMO'],
    COMPLETED_DEMO: [],
    SCHEDULED: ['IN_PROGRESS'],
    CONDITIONAL: ['IN_PROGRESS'],
    CHANGES_REQUESTED: ['IN_PROGRESS'],
    APPROVED_DEMO: [],
    DECLINED_DEMO: ['PENDING'],
    BLOCKED: ['PENDING'],
  },
};

export function createInitialWorkstreams(now: string, isInstalledDemo = false): AdoptionWorkstream[] {
  const s = (id: WorkstreamId, title: string, ownerRole: Role, status: WorkstreamStatus, prerequisiteIds: WorkstreamId[], externalProofRequired: boolean, notes: string): AdoptionWorkstream => ({
    id,
    title,
    ownerRole,
    status: isInstalledDemo ? 'COMPLETED_DEMO' : status,
    prerequisiteIds,
    evidenceIds: [],
    externalProofRequired,
    externalProofRecorded: isInstalledDemo,
    notes,
    updatedAt: now,
  });

  return [
    s('INTERNAL_APPROVAL', 'Internal approval', 'APPROVER', 'PENDING', [], false, 'Version-bound internal review required before commitment.'),
    s('PROPERTY_CONSENT', 'Property consent', 'LANDLORD', 'PENDING', ['INTERNAL_APPROVAL'], true, 'Landlord written permission and lease/PPA gap terms required for rented site.'),
    s('SITE_INSPECTION', 'Site inspection', 'PROVIDER', 'NOT_STARTED', ['INTERNAL_APPROVAL'], true, 'Structural, roof access and electrical single-line verification.'),
    s('RFQ', 'Request for quotation (RFQ)', 'BUSINESS', 'PENDING', ['INTERNAL_APPROVAL'], false, 'Technical scope preview, provider selection, and normalised quote review.'),
    s('FINANCING', 'Financing arrangement', 'FINANCE', 'PENDING', ['RFQ'], true, 'Document checklist, indicative offer, external lender approval and acceptance.'),
    s('REGULATORY', 'Regulatory requirements', 'BUSINESS', 'NOT_STARTED', ['INTERNAL_APPROVAL', 'SITE_INSPECTION'], true, 'SEDA / ST / TNB programme and metering permissions — external proof required.'),
    s('CONTRACT', 'Commercial contract', 'APPROVER', 'NOT_STARTED', ['INTERNAL_APPROVAL', 'PROPERTY_CONSENT', 'FINANCING'], true, 'Commercial terms review; signatures recorded from evidence (not an e-signature service).'),
    s('INSTALLATION', 'Installation & commissioning', 'PROVIDER', 'NOT_STARTED', ['CONTRACT', 'REGULATORY'], true, 'Planned → underway → completed → commissioned with asset proof.'),
    s('VERIFICATION', 'Post-installation verification', 'BUSINESS', 'NOT_STARTED', ['INSTALLATION'], false, 'Import actual readings and compare against immutable approved baseline.'),
  ];
}

export function transitionWorkstream(
  ws: AdoptionWorkstream,
  targetStatus: WorkstreamStatus,
  opts: { actor: Role | 'AI'; hasExternalProof?: boolean; note?: string; now?: string },
): { ok: boolean; error?: string; workstream: AdoptionWorkstream } {
  if (opts.actor === 'AI') {
    return { ok: false, error: 'AI cannot change adoption workstream status; human action is required.', workstream: ws };
  }
  const allowed = WORKSTREAM_TRANSITIONS[ws.id][ws.status] ?? [];
  if (!allowed.includes(targetStatus)) {
    return { ok: false, error: `Cannot move ${ws.title} from ${ws.status} to ${targetStatus}.`, workstream: ws };
  }
  if (ws.externalProofRequired && (targetStatus === 'APPROVED_DEMO' || targetStatus === 'COMPLETED_DEMO') && !opts.hasExternalProof && !ws.externalProofRecorded) {
    return { ok: false, error: `${ws.title} requires recorded external evidence before marking ${targetStatus}.`, workstream: ws };
  }
  return {
    ok: true,
    workstream: {
      ...ws,
      status: targetStatus,
      externalProofRecorded: ws.externalProofRecorded || Boolean(opts.hasExternalProof),
      notes: opts.note ?? ws.notes,
      updatedAt: opts.now ?? new Date().toISOString(),
    },
  };
}

/* -------------------------------------------------------------------------- */
/* 3. 8-Stage Milestone Dependency Resolver (FR-067)                          */
/* -------------------------------------------------------------------------- */

const MILESTONE_SPEC: {
  id: string;
  workstreamId: WorkstreamId;
  ownerRole: Role;
  dependsOn: string[];
  blockerCategories: string[];
  nextAction: string;
}[] = [
  { id: 'MILE-01', workstreamId: 'INTERNAL_APPROVAL', ownerRole: 'BUSINESS', dependsOn: [], blockerCategories: [], nextAction: 'Confirm assessment evidence and proceed to internal review.' },
  { id: 'MILE-02', workstreamId: 'INTERNAL_APPROVAL', ownerRole: 'APPROVER', dependsOn: ['MILE-01'], blockerCategories: [], nextAction: 'Review exact scenario version and record approval decision.' },
  { id: 'MILE-03', workstreamId: 'PROPERTY_CONSENT', ownerRole: 'LANDLORD', dependsOn: ['MILE-02'], blockerCategories: ['CONSENT', 'OWNERSHIP', 'LANDLORD', 'LEASE'], nextAction: 'Share limited landlord proposal and resolve 5-year lease/PPA gap.' },
  { id: 'MILE-04', workstreamId: 'RFQ', ownerRole: 'PROVIDER', dependsOn: ['MILE-02'], blockerCategories: ['TECHNICAL', 'SITE'], nextAction: 'Issue RFQ scope, verify site inspection, and compare normalised quotes.' },
  { id: 'MILE-05', workstreamId: 'FINANCING', ownerRole: 'FINANCE', dependsOn: ['MILE-04'], blockerCategories: ['FINANCE', 'BUDGET', 'LIQUIDITY'], nextAction: 'Complete 4 missing bank documents and track lender review.' },
  { id: 'MILE-06', workstreamId: 'REGULATORY', ownerRole: 'BUSINESS', dependsOn: ['MILE-02', 'MILE-03', 'MILE-04', 'MILE-05'], blockerCategories: ['POLICY', 'REGULATORY', 'CONSENT', 'FINANCE'], nextAction: 'Submit required SEDA/ST/TNB documentation and execute installation.' },
  { id: 'MILE-07', workstreamId: 'INSTALLATION', ownerRole: 'PROVIDER', dependsOn: ['MILE-06'], blockerCategories: ['POLICY', 'TECHNICAL'], nextAction: 'Record commissioning proof, metering and export permission.' },
  { id: 'MILE-08', workstreamId: 'VERIFICATION', ownerRole: 'BUSINESS', dependsOn: ['MILE-07'], blockerCategories: [], nextAction: 'Import actual monthly readings in Energy Monitor.' },
];

function isDoneStatus(status: MilestoneStatus): boolean {
  return status === 'COMPLETED_DEMO';
}

export function resolveMilestones(
  rawMilestones: { id: string; title: string; status: string }[],
  workstreams: AdoptionWorkstream[],
  blockers: Blocker[],
): Milestone[] {
  const wsMap = new Map(workstreams.map((w) => [w.id, w]));
  const activeBlockers = blockers.filter((b) => b.severity === 'BLOCKING' && b.status !== 'RESOLVED');

  // First pass: map raw milestones with workstream sync
  const base: Milestone[] = rawMilestones.map((raw) => {
    const spec = MILESTONE_SPEC.find((m) => m.id === raw.id);
    const ws = spec ? wsMap.get(spec.workstreamId) : undefined;
    let status = (raw.status as MilestoneStatus) || 'NOT_STARTED';
    if (ws && raw.id !== 'MILE-01') {
      if (ws.status === 'APPROVED_DEMO' || ws.status === 'COMPLETED_DEMO') status = 'COMPLETED_DEMO';
      else if (ws.status === 'DECLINED_DEMO') status = 'DECLINED_DEMO';
      else if (ws.status === 'IN_PROGRESS' || ws.status === 'SCHEDULED') status = 'IN_REVIEW';
    }
    return {
      id: raw.id,
      title: raw.title,
      status,
      ownerRole: spec?.ownerRole ?? 'BUSINESS',
      dependsOn: spec?.dependsOn ?? [],
      blockedByBlockerIds: [],
      workstreamId: spec?.workstreamId ?? 'INTERNAL_APPROVAL',
      evidence: ws?.evidenceIds ?? [],
      nextAction: spec?.nextAction ?? 'Review milestone requirements.',
    };
  });

  const byId = new Map(base.map((m) => [m.id, m]));

  // Second pass: evaluate prerequisite dependencies and open P02 blockers
  return base.map((m) => {
    if (isDoneStatus(m.status)) return m;
    const spec = MILESTONE_SPEC.find((s) => s.id === m.id);
    const unmetDeps = m.dependsOn.filter((depId) => {
      const dep = byId.get(depId);
      return dep && !isDoneStatus(dep.status);
    });
    const matchingBlockers = activeBlockers.filter((b) =>
      (spec?.blockerCategories ?? []).some((cat) => b.category.toUpperCase().includes(cat)),
    );

    const reasons: string[] = [];
    if (unmetDeps.length > 0) {
      const depTitles = unmetDeps.map((id) => byId.get(id)?.title ?? id).join(', ');
      reasons.push(`Prerequisite incomplete: ${depTitles}`);
    }
    if (matchingBlockers.length > 0) {
      reasons.push(`Open blocker(s): ${matchingBlockers.map((b) => b.id).join(', ')}`);
    }

    if (reasons.length > 0 && m.status !== 'DECLINED_DEMO') {
      return {
        ...m,
        status: 'BLOCKED' as MilestoneStatus,
        blockedByBlockerIds: matchingBlockers.map((b) => b.id),
        blockedReason: reasons.join(' · '),
      };
    }

    return {
      ...m,
      blockedByBlockerIds: matchingBlockers.map((b) => b.id),
      blockedReason: reasons.length > 0 ? reasons.join(' · ') : undefined,
    };
  });
}

/* -------------------------------------------------------------------------- */
/* 4. Version-Bound Approval Diff & Staleness Check (FR-068)                  */
/* -------------------------------------------------------------------------- */

export interface CurrentScenarioSnapshotMeta {
  scenarioId: string;
  revision: number;
  calculationVersion: string;
  policyVersionIds: string[];
  capacityKwp: number | null;
  upfrontRm: number | null;
  screening: string;
}

export function evaluateApprovalStaleness(
  approval: ApprovalRecord,
  current: CurrentScenarioSnapshotMeta,
  priorMeta?: { capacityKwp?: number | null; upfrontRm?: number | null; screening?: string },
): ApprovalDiff {
  const reasons: string[] = [];
  const changedFields: { field: string; before: string; after: string }[] = [];

  if (approval.scenarioId !== current.scenarioId) {
    reasons.push(`Active scenario changed from ${approval.scenarioId} to ${current.scenarioId}.`);
    changedFields.push({ field: 'Scenario', before: approval.scenarioId, after: current.scenarioId });
  }
  if (approval.scenarioRevision !== current.revision) {
    reasons.push(`Scenario revision changed from rev ${approval.scenarioRevision} to rev ${current.revision}.`);
    changedFields.push({ field: 'Revision', before: `rev ${approval.scenarioRevision}`, after: `rev ${current.revision}` });
  }
  if (approval.calculationVersion !== current.calculationVersion) {
    reasons.push(`Calculation version changed from ${approval.calculationVersion} to ${current.calculationVersion}.`);
    changedFields.push({ field: 'Calculation version', before: approval.calculationVersion, after: current.calculationVersion });
  }
  const priorPolicies = [...approval.policyVersionIds].sort().join(', ');
  const currPolicies = [...current.policyVersionIds].sort().join(', ');
  if (priorPolicies !== currPolicies) {
    reasons.push(`Policy versions changed (${priorPolicies || 'none'} → ${currPolicies || 'none'}).`);
    changedFields.push({ field: 'Policy versions', before: priorPolicies || 'none', after: currPolicies || 'none' });
  }
  if (priorMeta?.capacityKwp != null && current.capacityKwp != null && priorMeta.capacityKwp !== current.capacityKwp) {
    reasons.push(`Capacity changed from ${priorMeta.capacityKwp} kWp to ${current.capacityKwp} kWp.`);
    changedFields.push({ field: 'Capacity (kWp)', before: String(priorMeta.capacityKwp), after: String(current.capacityKwp) });
  }
  if (priorMeta?.upfrontRm != null && current.upfrontRm != null && priorMeta.upfrontRm !== current.upfrontRm) {
    reasons.push(`Upfront outlay changed from RM ${priorMeta.upfrontRm.toLocaleString('en-MY')} to RM ${current.upfrontRm.toLocaleString('en-MY')}.`);
    changedFields.push({ field: 'Upfront outlay (RM)', before: String(priorMeta.upfrontRm), after: String(current.upfrontRm) });
  }
  if (priorMeta?.screening && priorMeta.screening !== current.screening) {
    reasons.push(`Screening status changed from ${priorMeta.screening} to ${current.screening}.`);
    changedFields.push({ field: 'Policy screening', before: priorMeta.screening, after: current.screening });
  }

  const isStale = reasons.length > 0 || Boolean(approval.isStale);
  return {
    isStale,
    reasons: approval.staleReason && !reasons.includes(approval.staleReason) ? [approval.staleReason, ...reasons] : reasons,
    changedFields,
    requiresNewReview: isStale,
  };
}
