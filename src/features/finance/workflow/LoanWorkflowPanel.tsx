/**
 * 12-State Loan & Financing Execution Workflow Panel (§6.08, FR-076, FR-077, FR-078).
 * - Clearly separates Indicative Offer, Externally Evidenced Approval, Acceptance, and Disbursement
 * - Human confirmation via ApprovalDialog for Offer Acceptance
 * - Explicit AI-cannot-approve notice (NFR-032)
 * - Simulating DECLINED_DEMO emits FINANCE_DECLINED, keeps BL-LOAN open, and exposes
 *   alternative recovery drafts (P-PPA, P-LOAN-150, co-investment) with no auto-commitment
 */
import { useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  Banknote,
  BotOff,
  CheckCircle2,
  FileCheck,
  ShieldAlert,
  XCircle,
} from 'lucide-react';
import type { Role } from '@/contracts/domain';
import type {
  ApprovalDecision,
  ExternalApprovalEvidence,
  FinanceApplication,
  LoanWorkflowState,
} from '@/contracts/p04';
import { LOAN_TRANSITIONS, LOAN_WORKFLOW_STATES } from '@/domain/adoption/workflow';
import { canMutateProject } from '@/features/auth/permissions';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { ApprovalDialog } from '@/components/p04/ApprovalDialog';
import { SimulationBanner } from '@/components/evidence/SimulationBanner';

export interface LoanWorkflowPanelProps {
  application: FinanceApplication;
  role: Role;
  scenarioId?: string;
  scenarioRevision?: number;
  calculationVersion: string;
  policyVersionIds: string[];
  liveRequestedRm?: number | null;
  liveEquityRm?: number | null;
  liveMonthlyPaymentRm?: number | null;
  onTransitionLoan: (
    targetState: LoanWorkflowState,
    opts: {
      actor: Role | 'AI';
      actorName: string;
      externalEvidence?: ExternalApprovalEvidence;
      declineReason?: string;
    },
  ) => { ok: boolean; error?: string };
  onRecordDisbursement: (actor: Role | 'AI') => { ok: boolean; error?: string };
  onExploreAlternativeScenario: (scenarioId: string) => void;
}

const fmtRm = (v: number) => `RM ${Math.round(v).toLocaleString('en-MY')}`;

const STATE_LABEL: Record<LoanWorkflowState, string> = {
  NOT_STARTED: 'Not started',
  DRAFT: 'Draft',
  MISSING_DOCUMENTS: 'Missing documents',
  READY_FOR_SUBMISSION: 'Ready for submission',
  SUBMITTED_DEMO: 'Submitted (demo)',
  UNDER_REVIEW_DEMO: 'Under lender review (demo)',
  ADDITIONAL_DOCUMENTS_REQUESTED: 'Additional docs requested',
  INDICATIVE_OFFER_DEMO: 'Indicative offer (non-binding)',
  APPROVED_DEMO: 'Externally evidenced approval',
  DECLINED_DEMO: 'Declined (demo)',
  ACCEPTED_DEMO: 'Offer accepted (not disbursed)',
  WITHDRAWN: 'Withdrawn',
};

const RECOVERY_PATHS = [
  {
    scenarioId: 'P-PPA',
    label: 'Zero-upfront PPA (P-PPA)',
    upfrontRm: 0,
    annualNetRm: 22950,
    rationale: 'Removes bank loan dependency and RM 120,000 upfront equity; requires landlord consent for 10-year term.',
  },
  {
    scenarioId: 'P-LOAN-150',
    label: 'Staged 150 kWp loan (P-LOAN-150)',
    upfrontRm: 90000,
    annualNetRm: 37767,
    rationale: 'Lower principal (RM 360,000) and reduced monthly debt service while preserving operating reserve.',
  },
  {
    scenarioId: 'P-CASH',
    label: 'Co-investment / Staged Equity Draft',
    upfrontRm: 600000,
    annualNetRm: 120600,
    rationale: 'Explore staged CAPEX or partner co-investment draft without committing to debt financing.',
  },
];

export function LoanWorkflowPanel({
  application,
  role,
  scenarioId,
  scenarioRevision = 1,
  calculationVersion,
  policyVersionIds,
  liveRequestedRm,
  liveEquityRm,
  liveMonthlyPaymentRm,
  onTransitionLoan,
  onRecordDisbursement,
  onExploreAlternativeScenario,
}: LoanWorkflowPanelProps) {
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [approvalRef, setApprovalRef] = useState('LENDER-DEMO-2026-088');
  const [approvalLabel, setApprovalLabel] = useState('Demo Bank A Letter of Offer (synthetic reference)');
  const [declineReason, setDeclineReason] = useState('DSCR & lease tenure gap require co-investment or PPA alternative (demo).');
  const [acceptDialogOpen, setAcceptDialogOpen] = useState(false);

  const allowedNext = LOAN_TRANSITIONS[application.state] ?? [];
  const missingDocsCount = application.documents.filter((d) => d.required && d.state === 'MISSING').length;

  const attempt = (
    targetState: LoanWorkflowState,
    extra?: { externalEvidence?: ExternalApprovalEvidence; declineReason?: string; actorOverride?: Role | 'AI' },
  ) => {
    setError(null);
    setNotice(null);
    const actor = extra?.actorOverride ?? role;
    const res = onTransitionLoan(targetState, {
      actor,
      actorName: actor === 'AI' ? 'AI Copilot' : `${actor} user`,
      externalEvidence: extra?.externalEvidence,
      declineReason: extra?.declineReason,
    });
    if (!res.ok) {
      setError(res.error ?? 'Transition blocked.');
      return;
    }
    if (targetState === 'DECLINED_DEMO') {
      setNotice(
        'Financing decline recorded (FINANCE_DECLINED emitted). Blocker BL-LOAN remains OPEN. Review alternative recovery drafts below — no auto-commitment has been made.',
      );
    } else {
      setNotice(`Application ${application.id} moved to ${STATE_LABEL[targetState]}.`);
    }
  };

  const handleAcceptDecision = (decision: ApprovalDecision, reason: string) => {
    if (decision === 'APPROVED_DEMO') {
      attempt('ACCEPTED_DEMO');
      setNotice(`Offer accepted by ${role} (rationale: "${reason}"). Funds are NOT disbursed until disbursement is separately recorded.`);
    } else {
      setNotice(`Acceptance paused (${decision}): ${reason}`);
    }
  };

  const handleDisburse = () => {
    setError(null);
    setNotice(null);
    const res = onRecordDisbursement(role);
    if (!res.ok) {
      setError(res.error ?? 'Could not record disbursement.');
      return;
    }
    setNotice('Simulated funding disbursement recorded (DISBURSED_DEMO).');
  };

  // Determine 4 separated milestones
  const hasIndicative =
    ['INDICATIVE_OFFER_DEMO', 'APPROVED_DEMO', 'ACCEPTED_DEMO'].includes(application.state);
  const hasExternalApproval = application.approved && Boolean(application.externalApprovalEvidence);
  const hasAccepted = application.state === 'ACCEPTED_DEMO';
  const hasDisbursed = application.disbursed && application.disbursementStatus === 'DISBURSED_DEMO';

  const alternatives = application.alternativePaths.length > 0 ? application.alternativePaths : RECOVERY_PATHS;

  return (
    <div className="space-y-4">
      {/* AI-cannot-approve notice (FR-076 / NFR-032) */}
      <SimulationBanner kind="conditional">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <strong>Human-in-the-loop governance (FR-076, FR-078):</strong> AI cannot submit, approve, decline, accept, or disburse financing. Every external approval requires an explicit evidence reference, and offer acceptance never implies funding disbursement.
          </div>
          <Button
            size="sm"
            variant="ghost"
            icon={<BotOff size={13} />}
            onClick={() => attempt('APPROVED_DEMO', { actorOverride: 'AI' })}
          >
            Test AI guardrail
          </Button>
        </div>
      </SimulationBanner>

      {/* 4 Separated Financial Commitment Milestones */}
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <div className="rounded-xl border border-border bg-surface p-3.5">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-semibold uppercase tracking-wide text-muted">1. Indicative Offer</span>
            <Badge tone={hasIndicative ? 'info' : 'neutral'}>{hasIndicative ? 'Issued (demo)' : 'Not issued'}</Badge>
          </div>
          <p className="mt-1.5 text-xs text-muted">
            Non-binding rate &amp; tenure estimate from {application.lenderDisplay}. Does not guarantee credit approval.
          </p>
        </div>

        <div className="rounded-xl border border-border bg-surface p-3.5">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-semibold uppercase tracking-wide text-muted">2. External Approval</span>
            <Badge tone={hasExternalApproval ? 'success' : 'neutral'}>
              {hasExternalApproval ? 'Evidenced' : 'Pending proof'}
            </Badge>
          </div>
          <p className="mt-1.5 text-xs text-muted">
            {application.externalApprovalEvidence
              ? `Ref: ${application.externalApprovalEvidence.referenceId} (${application.externalApprovalEvidence.label})`
              : 'Requires external Letter of Offer reference ID recorded by an authorised role.'}
          </p>
        </div>

        <div className="rounded-xl border border-border bg-surface p-3.5">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-semibold uppercase tracking-wide text-muted">3. Offer Acceptance</span>
            <Badge tone={hasAccepted ? 'success' : 'neutral'}>{hasAccepted ? 'Accepted (demo)' : 'Not accepted'}</Badge>
          </div>
          <p className="mt-1.5 text-xs text-muted">
            Requires explicit human confirmation via review dialog. Distinct from funding disbursement.
          </p>
        </div>

        <div className="rounded-xl border border-border bg-surface p-3.5">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-semibold uppercase tracking-wide text-muted">4. Disbursement</span>
            <Badge tone={hasDisbursed ? 'accent' : 'neutral'}>{application.disbursementStatus}</Badge>
          </div>
          <p className="mt-1.5 text-xs text-muted">
            {hasDisbursed
              ? 'Simulated disbursement recorded after offer acceptance.'
              : 'Funds are not disbursed until separately confirmed after acceptance.'}
          </p>
        </div>
      </div>

      {/* 12-State Progression Strip */}
      <div className="rounded-xl border border-border bg-surface p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-sm font-semibold text-ink">
              12-State Financing Workflow ({application.id} · {application.scenarioId})
            </h3>
            <p className="text-xs text-muted">
              Requested loan: <strong className="text-ink">{fmtRm(liveRequestedRm ?? application.requestedRm)}</strong> · Equity:{' '}
              <strong className="text-ink">{fmtRm(liveEquityRm ?? application.equityRm)}</strong> · Est. monthly debt:{' '}
              <strong className="text-ink">{fmtRm(liveMonthlyPaymentRm ?? application.monthlyPaymentRm)}/mo</strong>
              {liveRequestedRm != null && ' (synced with active draft)'}
            </p>
          </div>
          <Badge tone={application.state === 'DECLINED_DEMO' ? 'danger' : application.state === 'ACCEPTED_DEMO' ? 'success' : 'info'}>
            Current: {application.state}
          </Badge>
        </div>

        <div className="flex flex-wrap gap-1.5">
          {LOAN_WORKFLOW_STATES.map((st, idx) => {
            const isCurrent = st === application.state;
            const isAllowed = allowedNext.includes(st);
            return (
              <span
                key={st}
                className={
                  isCurrent
                    ? 'inline-flex items-center gap-1 rounded-md border border-accent-strong bg-accent-soft px-2 py-1 text-[11px] font-semibold text-accent-strong'
                    : isAllowed
                      ? 'inline-flex items-center gap-1 rounded-md border border-info/50 bg-info-soft/60 px-2 py-1 text-[11px] font-medium text-info'
                      : 'inline-flex items-center gap-1 rounded-md border border-border bg-surface-sunken px-2 py-1 text-[11px] text-muted'
                }
              >
                <span>{idx + 1}.</span>
                <span>{STATE_LABEL[st]}</span>
              </span>
            );
          })}
        </div>

        {error && (
          <div role="alert" className="flex items-start gap-2 rounded-lg border border-danger/40 bg-danger-soft p-3 text-xs text-danger">
            <ShieldAlert size={15} className="mt-0.5 shrink-0" />
            <span>{error}</span>
          </div>
        )}

        {notice && (
          <div role="status" className="flex items-start gap-2 rounded-lg border border-info/40 bg-info-soft p-3 text-xs text-info">
            <CheckCircle2 size={15} className="mt-0.5 shrink-0" />
            <span>{notice}</span>
          </div>
        )}

        {/* Contextual Action Controls */}
        <div className="rounded-lg border border-border bg-surface-sunken/60 p-3.5 space-y-3">
          <div className="text-xs font-semibold text-ink">Available transitions from {STATE_LABEL[application.state]}</div>

          {missingDocsCount > 0 && (application.state === 'MISSING_DOCUMENTS' || application.state === 'DRAFT') && (
            <div className="flex items-start gap-2 text-xs text-warning">
              <AlertTriangle size={14} className="mt-0.5 shrink-0" />
              <span>
                {missingDocsCount} required document(s) are still missing in the Readiness tab. Attach mock evidence there to unlock <strong>READY_FOR_SUBMISSION</strong>.
              </span>
            </div>
          )}

          {/* External approval evidence form when moving from INDICATIVE_OFFER_DEMO -> APPROVED_DEMO */}
          {allowedNext.includes('APPROVED_DEMO') && (
            <div className="grid gap-2 rounded-lg border border-border bg-surface p-3 sm:grid-cols-2">
              <label className="text-xs">
                <span className="font-medium text-ink">External approval reference ID</span>
                <input
                  type="text"
                  value={approvalRef}
                  onChange={(e) => setApprovalRef(e.target.value)}
                  className="mt-1 w-full rounded-md border border-border-strong bg-surface px-2.5 py-1.5 text-xs text-ink"
                />
              </label>
              <label className="text-xs">
                <span className="font-medium text-ink">Evidence label (Letter of Offer)</span>
                <input
                  type="text"
                  value={approvalLabel}
                  onChange={(e) => setApprovalLabel(e.target.value)}
                  className="mt-1 w-full rounded-md border border-border-strong bg-surface px-2.5 py-1.5 text-xs text-ink"
                />
              </label>
            </div>
          )}

          {/* Decline reason input when DECLINED_DEMO is reachable */}
          {allowedNext.includes('DECLINED_DEMO') && (
            <label className="block text-xs">
              <span className="font-medium text-ink">Simulated lender decline reason (optional)</span>
              <input
                type="text"
                value={declineReason}
                onChange={(e) => setDeclineReason(e.target.value)}
                className="mt-1 w-full rounded-md border border-border-strong bg-surface px-2.5 py-1.5 text-xs text-ink"
              />
            </label>
          )}

          <div className="flex flex-wrap items-center gap-2">
            {allowedNext.map((target) => {
              const canMutate = canMutateProject(role);
              if (target === 'APPROVED_DEMO') {
                return (
                  <Button
                    key={target}
                    size="sm"
                    variant="primary"
                    icon={<FileCheck size={14} />}
                    disabled={!canMutate}
                    onClick={() =>
                      attempt('APPROVED_DEMO', {
                        externalEvidence: {
                          referenceId: approvalRef,
                          label: approvalLabel,
                          recordedBy: `${role} user`,
                          recordedAt: new Date().toISOString(),
                          isDemo: true,
                        },
                      })
                    }
                  >
                    Record externally evidenced approval
                  </Button>
                );
              }
              if (target === 'ACCEPTED_DEMO') {
                return (
                  <Button
                    key={target}
                    size="sm"
                    variant="primary"
                    icon={<CheckCircle2 size={14} />}
                    disabled={!canMutate}
                    onClick={() => setAcceptDialogOpen(true)}
                  >
                    Confirm offer acceptance (human review)
                  </Button>
                );
              }
              if (target === 'DECLINED_DEMO') {
                return (
                  <Button
                    key={target}
                    size="sm"
                    variant="danger"
                    icon={<XCircle size={14} />}
                    disabled={!canMutate}
                    onClick={() => attempt('DECLINED_DEMO', { declineReason })}
                  >
                    Simulate lender decline (DECLINED_DEMO)
                  </Button>
                );
              }
              return (
                <Button
                  key={target}
                  size="sm"
                  variant={target === 'WITHDRAWN' ? 'ghost' : 'secondary'}
                  icon={<ArrowRight size={13} />}
                  disabled={!canMutate}
                  onClick={() => attempt(target)}
                >
                  Move to {STATE_LABEL[target]}
                </Button>
              );
            })}

            {application.state === 'ACCEPTED_DEMO' && !application.disbursed && (
              <Button
                size="sm"
                variant="primary"
                icon={<Banknote size={14} />}
                disabled={!canMutateProject(role)}
                onClick={handleDisburse}
              >
                Record funding disbursement (separate step)
              </Button>
            )}
          </div>
        </div>
      </div>

      {/* Decline Recovery Panel (FR-077) */}
      {application.state === 'DECLINED_DEMO' && (
        <div className="rounded-xl border border-danger/40 bg-danger-soft/50 p-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <AlertTriangle size={16} className="text-danger" />
              <h4 className="text-sm font-semibold text-danger">
                Financing Declined (DEMO) — Blocker BL-LOAN Remains Open
              </h4>
            </div>
            <Badge tone="danger">No auto-commitment</Badge>
          </div>
          <p className="text-xs text-ink">
            <strong>Recorded decline reason:</strong> {application.declineReason}
          </p>
          <p className="text-xs text-muted">
            Select an alternative recovery draft below to inspect its economics without automatically committing to any pathway:
          </p>
          <div className="grid gap-3 md:grid-cols-3">
            {alternatives.map((alt) => (
              <div key={alt.scenarioId} className="flex flex-col justify-between rounded-lg border border-border bg-surface p-3">
                <div>
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-semibold text-ink">{alt.label}</span>
                    <Badge tone="info">{alt.scenarioId}</Badge>
                  </div>
                  <div className="mt-1.5 text-[11px] text-muted">
                    Upfront: <strong className="text-ink">{fmtRm(alt.upfrontRm)}</strong> · Est. annual net:{' '}
                    <strong className="text-ink">{fmtRm(alt.annualNetRm)}/yr</strong>
                  </div>
                  <p className="mt-1.5 text-[11px] text-muted">{alt.rationale}</p>
                </div>
                <Button
                  size="sm"
                  variant="secondary"
                  className="mt-3 w-full"
                  onClick={() => onExploreAlternativeScenario(alt.scenarioId)}
                >
                  Open {alt.scenarioId} draft
                </Button>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Human Confirmation Dialog for Offer Acceptance */}
      <ApprovalDialog
        open={acceptDialogOpen}
        onClose={() => setAcceptDialogOpen(false)}
        scenarioId={scenarioId ?? application.scenarioId}
        scenarioRevision={scenarioRevision}
        calculationVersion={calculationVersion}
        policyVersionIds={policyVersionIds}
        reviewerRole={role}
        assumptions={[
          `Requested loan principal: ${fmtRm(liveRequestedRm ?? application.requestedRm)} (${application.lenderDisplay})`,
          `Equity contribution: ${fmtRm(liveEquityRm ?? application.equityRm)} (operating reserve ${fmtRm(application.minOperatingReserveRm)} preserved)`,
          `External approval reference: ${application.externalApprovalEvidence?.referenceId ?? 'Not recorded'}`,
          'Offer acceptance does NOT equal funding disbursement or installation start.',
        ]}
        risksAndBlockers={[
          'Disbursement requires separate confirmation after loan documentation.',
          'Landlord consent and site inspection remain separate prerequisites.',
        ]}
        doNothingBaselineSummary="Decline or defer the financing offer and retain existing grid supply without debt obligation."
        onSubmitDecision={handleAcceptDecision}
      />
    </div>
  );
}
