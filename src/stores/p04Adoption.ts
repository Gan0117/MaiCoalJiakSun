/**
 * Memory-only Zustand store for Package 04 Adoption & Financing Execution.
 * NFR-022: NO quotes, bank documents, or financial records are persisted to localStorage.
 * Subscribes to POLICY_VERSION_PUBLISHED, ASSESSMENT_INPUT_CHANGED,
 * SCENARIO_EVALUATED, and CONSENT_CHANGED; resets cleanly via registerReset().
 */
import { create } from 'zustand';
import type { Blocker, Role } from '@/contracts/domain';
import type {
  AdoptionWorkstream,
  ApprovalDecision,
  ApprovalRecord,
  AuditEntry,
  ExternalApprovalEvidence,
  FinanceApplication,
  FinanceDocumentState,
  LandlordConsentStatus,
  LandlordProposal,
  LoanWorkflowState,
  Milestone,
  Quote,
  QuoteSensitivityResult,
  ReportRecord,
  RfqDraft,
  WorkstreamId,
  WorkstreamStatus,
} from '@/contracts/p04';
import {
  createInitialWorkstreams,
  recordLoanDisbursement,
  resolveMilestones,
  transitionLoanState,
  transitionWorkstream,
} from '@/domain/adoption/workflow';
import { services } from '@/services';
import { toServiceError } from '@/services/errors';
import { emit, subscribe } from './events';
import { currentResetGeneration, registerReset } from './reset';

export interface ProjectAdoptionSlice {
  projectId: string;
  loaded: boolean;
  quotes: Quote[];
  selectedQuoteId: string | null;
  quoteBSensitivity: QuoteSensitivityResult | null;
  financeApplication: FinanceApplication | null;
  landlordProposal: LandlordProposal | null;
  rfqDraft: RfqDraft | null;
  workstreams: AdoptionWorkstream[];
  rawMilestones: { id: string; title: string; status: string }[];
  lastBlockers: Blocker[];
  milestones: Milestone[];
  approvals: ApprovalRecord[];
  reports: ReportRecord[];
  staleNotice: string | null;
}

interface P04AdoptionState {
  byProject: Record<string, ProjectAdoptionSlice>;
  auditLog: AuditEntry[];
  loading: boolean;
  error: string | null;
  loadProjectAdoption: (projectId: string, blockers?: Blocker[]) => Promise<void>;
  addQuote: (projectId: string, quote: Quote, actorRole?: Role) => void;
  updateQuote: (projectId: string, quoteId: string, patch: Partial<Quote>) => void;
  confirmQuoteForDraft: (projectId: string, scenarioId: string, quoteId: string, actorRole: Role) => void;
  runQuoteBSensitivity: (projectId: string) => Promise<QuoteSensitivityResult | null>;
  updateFinanceDocument: (projectId: string, docId: string, patch: { state?: FinanceDocumentState; sharedWithLender?: boolean; note?: string }) => void;
  transitionLoan: (
    projectId: string,
    targetState: LoanWorkflowState,
    opts: { actor: Role | 'AI'; actorName: string; externalEvidence?: ExternalApprovalEvidence; declineReason?: string },
  ) => { ok: boolean; error?: string };
  recordDisbursement: (projectId: string, actor: Role | 'AI') => { ok: boolean; error?: string };
  respondToLandlordProposal: (
    projectId: string,
    status: LandlordConsentStatus,
    opts: { actorRole: Role; actorName: string; note?: string; expectedRevision?: number },
  ) => { ok: boolean; error?: string };
  saveRfqDraft: (projectId: string, draft: RfqDraft) => void;
  transitionAdoptionWorkstream: (
    projectId: string,
    workstreamId: WorkstreamId,
    targetStatus: WorkstreamStatus,
    opts: { actor: Role | 'AI'; hasExternalProof?: boolean; note?: string; blockers?: Blocker[] },
  ) => { ok: boolean; error?: string };
  recordInternalApproval: (
    projectId: string,
    input: {
      scenarioId: string;
      scenarioRevision: number;
      snapshotId: string;
      calculationVersion: string;
      policyVersionIds: string[];
      decision: ApprovalDecision;
      reviewerRole: Role;
      reviewerName: string;
      reason: string;
      doNothingBaselineSummary: string;
      assumptionsSnapshot: string[];
      remainingBlockers: string[];
    },
    blockers?: Blocker[],
  ) => ApprovalRecord;
  addReportRecord: (projectId: string, report: ReportRecord) => void;
  recomputeMilestones: (projectId: string, blockers: Blocker[]) => void;
}

let auditCounter = 0;
function makeAudit(actorRole: Role, actorName: string, action: string, targetId: string, versionRef: string, detail: string): AuditEntry {
  auditCounter += 1;
  return {
    id: `AUD-${Date.now()}-${auditCounter}`,
    at: new Date().toISOString(),
    actorRole,
    actorName,
    action,
    targetId,
    versionRef,
    detail,
  };
}

function emptySlice(projectId: string): ProjectAdoptionSlice {
  return {
    projectId,
    loaded: false,
    quotes: [],
    selectedQuoteId: null,
    quoteBSensitivity: null,
    financeApplication: null,
    landlordProposal: null,
    rfqDraft: null,
    workstreams: [],
    rawMilestones: [],
    lastBlockers: [],
    milestones: [],
    approvals: [],
    reports: [],
    staleNotice: null,
  };
}

function defaultRfqDraft(projectId: string): RfqDraft {
  return {
    id: `RFQ-${projectId}-01`,
    projectId,
    scenarioId: 'P-LOAN',
    scenarioRevision: 1,
    status: 'DRAFT',
    technicalScope: '200 kWp DC rooftop PV system (400 × 500 Wp modules), 180 kWac inverter, AC/DC protection and monitoring.',
    siteSummary: 'Existing industrial factory roof in Kulai (1,800 m² assumed usable area; structural verification required).',
    capacityRangeKwp: [180, 220],
    expectedAnnualGenerationKwh: 270000,
    requiredWarranties: 'Minimum 5-year workmanship warranty, 25-year linear module performance warranty, 5–10 year inverter warranty.',
    commercialModelPreference: 'Turnkey EPC CAPEX (with separate optional PPA comparison)',
    quoteDeadline: '2027-01-15',
    selectedProviderIds: ['PROV-DEMO-A', 'PROV-DEMO-B', 'PROV-DEMO-C'],
    includedFields: ['technicalScope', 'siteSummary', 'capacityRange', 'expectedGeneration', 'warrantyRequirements'],
    excludedFields: ['bankStatements', 'rawBills', 'availableCashRm', 'competingQuotes'],
    attachments: ['Schematic roof layout (GEOM-A)', 'Summary annual demand (1,200,000 kWh/yr)'],
    deliveryMode: 'SIMULATED_HANDOFF',
  };
}

export const useP04Adoption = create<P04AdoptionState>((set, get) => ({
  byProject: {},
  auditLog: [],
  loading: false,
  error: null,

  async loadProjectAdoption(projectId, blockers = []) {
    const gen = currentResetGeneration();
    set({ loading: true, error: null });
    try {
      const [quotes, financeApplication, landlordProposal, rawMilestones] = await Promise.all([
        services.getQuotes(projectId),
        services.getFinanceApplication(projectId),
        services.getLandlordProposal(projectId),
        services.getRoadmap(projectId),
      ]);
      if (currentResetGeneration() !== gen) return;
      const now = new Date().toISOString();
      const existing = get().byProject[projectId];
      const workstreams = existing?.workstreams.length
        ? existing.workstreams
        : createInitialWorkstreams(now, projectId === 'PROJ-C');
      const effectiveBlockers = blockers.length > 0 ? blockers : existing?.lastBlockers ?? [];
      const milestones = resolveMilestones(rawMilestones, workstreams, effectiveBlockers);
      set((state) => ({
        loading: false,
        byProject: {
          ...state.byProject,
          [projectId]: {
            ...(existing ?? emptySlice(projectId)),
            projectId,
            loaded: true,
            quotes: existing?.quotes.length ? existing.quotes : quotes,
            financeApplication: existing?.financeApplication ?? financeApplication,
            landlordProposal: existing?.landlordProposal ?? landlordProposal,
            rfqDraft: existing?.rfqDraft ?? (projectId === 'PROJ-A' ? defaultRfqDraft(projectId) : null),
            workstreams,
            rawMilestones,
            lastBlockers: effectiveBlockers,
            milestones,
          },
        },
      }));
    } catch (err) {
      if (currentResetGeneration() !== gen) return;
      set({ loading: false, error: toServiceError(err).message });
    }
  },

  addQuote(projectId, quote, actorRole = 'PROVIDER') {
    set((state) => {
      const slice = state.byProject[projectId] ?? emptySlice(projectId);
      if (slice.quotes.some((q) => q.id === quote.id)) return state;
      return {
        byProject: {
          ...state.byProject,
          [projectId]: {
            ...slice,
            quotes: [...slice.quotes, quote],
          },
        },
        auditLog: [
          makeAudit(
            actorRole,
            quote.provider,
            'QUOTE_SUBMITTED_DEMO',
            quote.id,
            slice.rfqDraft?.scenarioId ?? 'P-LOAN',
            `Added indicative quotation (${quote.capacityKwp} kWp, RM ${quote.capexRm ?? 'N/A'}).`,
          ),
          ...state.auditLog,
        ],
      };
    });
  },

  updateQuote(projectId, quoteId, patch) {
    set((state) => {
      const slice = state.byProject[projectId];
      if (!slice) return state;
      return {
        byProject: {
          ...state.byProject,
          [projectId]: {
            ...slice,
            quotes: slice.quotes.map((q) => (q.id === quoteId ? { ...q, ...patch } : q)),
          },
        },
      };
    });
  },

  confirmQuoteForDraft(projectId, scenarioId, quoteId, actorRole) {
    set((state) => {
      const slice = state.byProject[projectId];
      if (!slice) return state;
      const quotes = slice.quotes.map((q) => ({
        ...q,
        status: q.id === quoteId ? ('SELECTED_FOR_DRAFT' as const) : q.status === 'SELECTED_FOR_DRAFT' ? ('CONFIRMED_DEMO' as const) : q.status,
      }));
      return {
        byProject: {
          ...state.byProject,
          [projectId]: { ...slice, quotes, selectedQuoteId: quoteId },
        },
        auditLog: [
          makeAudit(actorRole, `${actorRole} user`, 'QUOTE_CONFIRMED', quoteId, `${scenarioId} (draft)`, 'Selected quote for draft recalculation; approved baseline unchanged.'),
          ...state.auditLog,
        ],
      };
    });
    emit({
      type: 'QUOTE_CONFIRMED',
      projectId,
      scenarioId,
      snapshotId: `DRAFT-${quoteId}`,
      revision: 1,
      action: `Selected quote ${quoteId} for draft economics`,
    });
  },

  async runQuoteBSensitivity(projectId) {
    const res = await services.getQuoteBSensitivity(projectId);
    if (!res) return null;
    set((state) => {
      const slice = state.byProject[projectId] ?? emptySlice(projectId);
      return {
        byProject: {
          ...state.byProject,
          [projectId]: { ...slice, quoteBSensitivity: res },
        },
      };
    });
    return res;
  },

  updateFinanceDocument(projectId, docId, patch) {
    set((state) => {
      const slice = state.byProject[projectId];
      if (!slice?.financeApplication) return state;
      const docs = slice.financeApplication.documents.map((d) => (d.id === docId ? { ...d, ...patch } : d));
      const allReceived = docs.every((d) => !d.required || d.state !== 'MISSING');
      const nextState: LoanWorkflowState =
        slice.financeApplication.state === 'MISSING_DOCUMENTS' && allReceived
          ? 'READY_FOR_SUBMISSION'
          : !allReceived && slice.financeApplication.state === 'READY_FOR_SUBMISSION'
            ? 'MISSING_DOCUMENTS'
            : slice.financeApplication.state;
      return {
        byProject: {
          ...state.byProject,
          [projectId]: {
            ...slice,
            financeApplication: {
              ...slice.financeApplication,
              documents: docs,
              state: nextState,
              updatedAt: new Date().toISOString(),
            },
          },
        },
      };
    });
  },

  transitionLoan(projectId, targetState, opts) {
    const slice = get().byProject[projectId];
    if (!slice?.financeApplication) {
      return { ok: false, error: 'No financing application loaded for this project.' };
    }
    const result = transitionLoanState(slice.financeApplication, {
      targetState,
      actor: opts.actor,
      actorName: opts.actorName,
      externalEvidence: opts.externalEvidence,
      declineReason: opts.declineReason,
    });
    if (!result.ok) return { ok: false, error: result.error };

    set((state) => {
      const current = state.byProject[projectId];
      if (!current) return state;
      return {
        byProject: {
          ...state.byProject,
          [projectId]: { ...current, financeApplication: result.application },
        },
        auditLog: [
          makeAudit(
            opts.actor === 'AI' ? 'BUSINESS' : opts.actor,
            opts.actorName,
            `LOAN_${targetState}`,
            result.application.id,
            result.application.scenarioId,
            `Loan workflow moved to ${targetState}.`,
          ),
          ...state.auditLog,
        ],
      };
    });

    emit({
      type: targetState === 'DECLINED_DEMO' ? 'FINANCE_DECLINED' : 'P04_WORKFLOW_CHANGED',
      projectId,
      scenarioId: result.application.scenarioId,
      snapshotId: result.application.id,
      revision: 1,
      action: `Loan state transitioned to ${targetState}`,
    });
    return { ok: true };
  },

  recordDisbursement(projectId, actor) {
    const slice = get().byProject[projectId];
    if (!slice?.financeApplication) {
      return { ok: false, error: 'No financing application loaded for this project.' };
    }
    const result = recordLoanDisbursement(slice.financeApplication, actor);
    if (!result.ok) return { ok: false, error: result.error };
    set((state) => {
      const current = state.byProject[projectId];
      if (!current) return state;
      return {
        byProject: {
          ...state.byProject,
          [projectId]: { ...current, financeApplication: result.application },
        },
        auditLog: [
          makeAudit(
            actor === 'AI' ? 'BUSINESS' : actor,
            `${actor} user`,
            'LOAN_DISBURSED_DEMO',
            result.application.id,
            result.application.scenarioId,
            'Recorded simulated funding disbursement (separate from offer acceptance).',
          ),
          ...state.auditLog,
        ],
      };
    });
    return { ok: true };
  },

  respondToLandlordProposal(projectId, status, opts) {
    const existing = get().byProject[projectId]?.landlordProposal;
    if (!existing) {
      return { ok: false, error: `No landlord proposal exists for project ${projectId}.` };
    }
    if (status === 'GRANTED_DEMO') {
      if (existing.invalidatedByChange) {
        return {
          ok: false,
          error: 'Proposal was invalidated by a material scenario change and cannot be approved until re-issued.',
        };
      }
      if (opts.expectedRevision != null && existing.scenarioRevision !== opts.expectedRevision) {
        return {
          ok: false,
          error: `Share link revision (${opts.expectedRevision}) does not match active proposal revision (${existing.scenarioRevision}).`,
        };
      }
    }
    const now = new Date().toISOString();
    set((state) => {
      const slice = state.byProject[projectId];
      if (!slice?.landlordProposal) return state;
      const updated: LandlordProposal = {
        ...slice.landlordProposal,
        status,
        responseNote: opts.note ?? slice.landlordProposal.responseNote,
        respondedBy: opts.actorName,
        respondedAt: now,
      };
      const wsStatus: WorkstreamStatus =
        status === 'GRANTED_DEMO'
          ? 'APPROVED_DEMO'
          : status === 'DECLINED_DEMO'
            ? 'DECLINED_DEMO'
            : status === 'CHANGES_REQUESTED_DEMO'
              ? 'CHANGES_REQUESTED'
              : 'PENDING';
      const workstreams = slice.workstreams.map((w) =>
        w.id === 'PROPERTY_CONSENT'
          ? { ...w, status: wsStatus, externalProofRecorded: status === 'GRANTED_DEMO', updatedAt: now }
          : w,
      );
      return {
        byProject: {
          ...state.byProject,
          [projectId]: {
            ...slice,
            landlordProposal: updated,
            workstreams,
            milestones: resolveMilestones(slice.rawMilestones, workstreams, slice.lastBlockers),
          },
        },
        auditLog: [
          makeAudit(opts.actorRole, opts.actorName, `LANDLORD_${status}`, updated.id, `${updated.scenarioId} rev ${updated.scenarioRevision}`, opts.note ?? `Landlord proposal status: ${status}`),
          ...state.auditLog,
        ],
      };
    });
    emit({ type: 'CONSENT_CHANGED', projectId });
    return { ok: true };
  },

  saveRfqDraft(projectId, draft) {
    set((state) => {
      const slice = state.byProject[projectId] ?? emptySlice(projectId);
      return {
        byProject: {
          ...state.byProject,
          [projectId]: { ...slice, rfqDraft: draft },
        },
      };
    });
  },

  transitionAdoptionWorkstream(projectId, workstreamId, targetStatus, opts) {
    const slice = get().byProject[projectId];
    const ws = slice?.workstreams.find((w) => w.id === workstreamId);
    if (!slice || !ws) return { ok: false, error: 'Workstream not found.' };
    const result = transitionWorkstream(ws, targetStatus, opts);
    if (!result.ok) return { ok: false, error: result.error };

    set((state) => {
      const curr = state.byProject[projectId];
      if (!curr) return state;
      const workstreams = curr.workstreams.map((w) => (w.id === workstreamId ? result.workstream : w));
      const blockers = opts.blockers ?? curr.lastBlockers;
      const milestones = resolveMilestones(curr.rawMilestones, workstreams, blockers);
      return {
        byProject: {
          ...state.byProject,
          [projectId]: { ...curr, workstreams, milestones },
        },
        auditLog: [
          makeAudit(
            opts.actor === 'AI' ? 'BUSINESS' : opts.actor,
            `${opts.actor} user`,
            `WORKSTREAM_${targetStatus}`,
            workstreamId,
            projectId,
            opts.note ?? `Workstream ${ws.title} moved to ${targetStatus}.`,
          ),
          ...state.auditLog,
        ],
      };
    });
    emit({
      type: 'P04_WORKFLOW_CHANGED',
      projectId,
      scenarioId: slice.financeApplication?.scenarioId ?? 'P-LOAN',
      snapshotId: workstreamId,
      revision: 1,
      action: `${workstreamId} -> ${targetStatus}`,
    });
    return { ok: true };
  },

  recordInternalApproval(projectId, input, blockers = []) {
    const record: ApprovalRecord = {
      id: `APR-${Date.now()}`,
      projectId,
      ...input,
      decidedAt: new Date().toISOString(),
      isStale: false,
    };
    set((state) => {
      const slice = state.byProject[projectId] ?? emptySlice(projectId);
      const wsStatus: WorkstreamStatus =
        input.decision === 'APPROVED_DEMO'
          ? 'APPROVED_DEMO'
          : input.decision === 'REJECTED_DEMO'
            ? 'DECLINED_DEMO'
            : 'CHANGES_REQUESTED';
      const workstreams = slice.workstreams.map((w) =>
        w.id === 'INTERNAL_APPROVAL' ? { ...w, status: wsStatus, updatedAt: record.decidedAt } : w,
      );
      return {
        byProject: {
          ...state.byProject,
          [projectId]: {
            ...slice,
            approvals: [record, ...slice.approvals],
            workstreams,
            milestones: resolveMilestones(slice.rawMilestones, workstreams, blockers),
            staleNotice: null,
          },
        },
        auditLog: [
          makeAudit(
            input.reviewerRole,
            input.reviewerName,
            `INTERNAL_${input.decision}`,
            record.id,
            `${input.scenarioId} rev ${input.scenarioRevision}`,
            input.reason,
          ),
          ...state.auditLog,
        ],
      };
    });
    emit({
      type: 'P04_WORKFLOW_CHANGED',
      projectId,
      scenarioId: input.scenarioId,
      snapshotId: input.snapshotId,
      revision: input.scenarioRevision,
      action: `Internal review ${input.decision}`,
    });
    return record;
  },

  addReportRecord(projectId, report) {
    set((state) => {
      const slice = state.byProject[projectId] ?? emptySlice(projectId);
      return {
        byProject: {
          ...state.byProject,
          [projectId]: { ...slice, reports: [report, ...slice.reports] },
        },
      };
    });
  },

  recomputeMilestones(projectId, blockers) {
    set((state) => {
      const slice = state.byProject[projectId];
      if (!slice) return state;
      return {
        byProject: {
          ...state.byProject,
          [projectId]: {
            ...slice,
            lastBlockers: blockers,
            milestones: resolveMilestones(slice.rawMilestones, slice.workstreams, blockers),
          },
        },
      };
    });
  },
}));

// Cross-screen event subscriptions (§9.4)
subscribe((event) => {
  if (event.type === 'POLICY_VERSION_PUBLISHED') {
    useP04Adoption.setState((state) => {
      const next: Record<string, ProjectAdoptionSlice> = {};
      for (const [pid, slice] of Object.entries(state.byProject)) {
        const reason = `Policy version ${event.successorVersionId} superseded ${event.priorVersionId}; re-evaluation and new internal approval required.`;
        next[pid] = {
          ...slice,
          staleNotice: reason,
          approvals: slice.approvals.map((a) =>
            a.policyVersionIds.includes(event.priorVersionId) ? { ...a, isStale: true, staleReason: reason } : a,
          ),
        };
      }
      return { byProject: next };
    });
  }

  if (event.type === 'ASSESSMENT_INPUT_CHANGED') {
    useP04Adoption.setState((state) => {
      const slice = state.byProject[event.projectId];
      if (!slice) return state;
      const reason = `Assessment input "${event.field}" changed (rev ${event.revision}); prior draft approvals are stale and require review.`;
      return {
        byProject: {
          ...state.byProject,
          [event.projectId]: {
            ...slice,
            staleNotice: reason,
            approvals: slice.approvals.map((a) => ({ ...a, isStale: true, staleReason: reason })),
            landlordProposal: slice.landlordProposal
              ? { ...slice.landlordProposal, invalidatedByChange: true, invalidationReason: reason }
              : null,
          },
        },
      };
    });
  }

  if (event.type === 'SCENARIO_EVALUATED') {
    useP04Adoption.setState((state) => {
      const slice = state.byProject[event.projectId];
      if (!slice) return state;
      const reason = `Scenario ${event.scenarioId} evaluated at rev ${event.revision}; approvals bound to older revisions require re-review.`;
      return {
        byProject: {
          ...state.byProject,
          [event.projectId]: {
            ...slice,
            approvals: slice.approvals.map((a) =>
              a.scenarioId === event.scenarioId && a.scenarioRevision !== event.revision
                ? { ...a, isStale: true, staleReason: reason, supersededByRevision: event.revision }
                : a,
            ),
          },
        },
      };
    });
  }

  if (event.type === 'CONSENT_CHANGED') {
    useP04Adoption.setState((state) => {
      const slice = state.byProject[event.projectId];
      if (!slice) return state;
      return {
        byProject: {
          ...state.byProject,
          [event.projectId]: {
            ...slice,
            milestones: resolveMilestones(slice.rawMilestones, slice.workstreams, slice.lastBlockers),
          },
        },
      };
    });
  }
});

registerReset('p04:adoption', () => {
  useP04Adoption.setState({ byProject: {}, auditLog: [], loading: false, error: null });
});
