/**
 * Version-bound Internal Human Review & Approval Dialog (§5.2, §6.09, FR-068, FR-078).
 * Displays exact scenario version, assumptions, diff from prior decision,
 * remaining blockers/risks, explicit "do nothing" baseline, and required reason.
 */
import { useState } from 'react';
import { AlertTriangle, CheckCircle2, ShieldAlert, XCircle } from 'lucide-react';
import type { Role } from '@/contracts/domain';
import type { ApprovalDecision, ApprovalDiff } from '@/contracts/p04';
import { Dialog } from '@/components/ui/Dialog';
import { Button } from '@/components/ui/Button';
import { Badge } from '@/components/ui/Badge';

export interface ApprovalDialogProps {
  open: boolean;
  onClose: () => void;
  scenarioId: string;
  scenarioRevision: number;
  calculationVersion: string;
  policyVersionIds: string[];
  reviewerRole: Role;
  assumptions: string[];
  risksAndBlockers: string[];
  doNothingBaselineSummary: string;
  diff?: ApprovalDiff | null;
  onSubmitDecision: (decision: ApprovalDecision, reason: string) => void;
}

const AUTHORISED_APPROVAL_ROLES = new Set<Role>(['APPROVER', 'BUSINESS', 'DEVELOPER']);

export function ApprovalDialog({
  open,
  onClose,
  scenarioId,
  scenarioRevision,
  calculationVersion,
  policyVersionIds,
  reviewerRole,
  assumptions,
  risksAndBlockers,
  doNothingBaselineSummary,
  diff,
  onSubmitDecision,
}: ApprovalDialogProps) {
  const [reason, setReason] = useState('');
  const [error, setError] = useState<string | null>(null);
  const canDecide = AUTHORISED_APPROVAL_ROLES.has(reviewerRole);

  const handle = (decision: ApprovalDecision) => {
    if (!canDecide) {
      setError(`Demo role ${reviewerRole} is not authorised to record internal approval decisions.`);
      return;
    }
    if (!reason.trim()) {
      setError('Please enter a brief decision rationale before recording your review.');
      return;
    }
    setError(null);
    onSubmitDecision(decision, reason.trim());
    setReason('');
    onClose();
  };

  return (
    <Dialog
      open={open}
      onClose={onClose}
      size="lg"
      title="Version-Bound Internal Decision Review"
      description="Approval binds to this exact scenario revision. Material changes create a new draft requiring re-review. Internal approval does not equal contract signature, bank approval, or installation."
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button
            variant="danger"
            disabled={!canDecide}
            icon={<XCircle size={15} />}
            onClick={() => handle('REJECTED_DEMO')}
          >
            Reject (keep current state)
          </Button>
          <Button
            variant="secondary"
            disabled={!canDecide}
            onClick={() => handle('CHANGES_REQUESTED')}
          >
            Request changes
          </Button>
          <Button
            variant="primary"
            disabled={!canDecide}
            icon={<CheckCircle2 size={15} />}
            onClick={() => handle('APPROVED_DEMO')}
          >
            Approve exact version (DEMO)
          </Button>
        </>
      }
    >
      <div className="space-y-4 text-sm">
        {/* Version binding bar */}
        <div className="flex flex-wrap items-center gap-2 rounded-lg border border-border bg-surface-sunken p-3">
          <Badge tone="info">Scenario: {scenarioId}</Badge>
          <Badge tone="neutral">Revision: rev {scenarioRevision}</Badge>
          <Badge tone="sim">Calc: {calculationVersion}</Badge>
          <Badge tone="neutral">Policies: {policyVersionIds.join(', ') || 'None'}</Badge>
          <Badge tone={canDecide ? 'success' : 'danger'}>Reviewer role: {reviewerRole}</Badge>
        </div>

        {!canDecide && (
          <div className="flex items-start gap-2 rounded-lg border border-danger/30 bg-danger-soft p-3 text-xs text-danger">
            <ShieldAlert size={16} className="mt-0.5 shrink-0" />
            <span>Switch to Business Approver, Business Owner, or Developer demo role to record an internal decision.</span>
          </div>
        )}

        {/* Diff from prior approval if present */}
        {diff && diff.changedFields.length > 0 && (
          <div className="rounded-lg border border-warning/40 bg-warning-soft p-3">
            <div className="flex items-center gap-1.5 text-xs font-semibold text-warning">
              <AlertTriangle size={14} />
              Changes since prior approval
            </div>
            <ul className="mt-1.5 space-y-1 text-xs text-ink">
              {diff.changedFields.map((c) => (
                <li key={c.field}>
                  <strong>{c.field}:</strong> {c.before} → {c.after}
                </li>
              ))}
            </ul>
          </div>
        )}

        {/* Do-nothing baseline */}
        <div className="rounded-lg border border-border p-3">
          <h4 className="text-xs font-semibold uppercase tracking-wide text-muted">Alternative: Do Nothing Baseline</h4>
          <p className="mt-1 text-xs text-ink">{doNothingBaselineSummary}</p>
        </div>

        {/* Assumptions & Remaining Blockers */}
        <div className="grid gap-3 sm:grid-cols-2">
          <div className="rounded-lg border border-border p-3">
            <h4 className="text-xs font-semibold uppercase tracking-wide text-muted">Key Assumptions Bound</h4>
            <ul className="mt-1.5 list-disc space-y-1 pl-4 text-xs text-ink">
              {assumptions.map((a, idx) => (
                <li key={idx}>{a}</li>
              ))}
            </ul>
          </div>
          <div className="rounded-lg border border-border p-3">
            <h4 className="text-xs font-semibold uppercase tracking-wide text-muted">Risks &amp; Remaining Blockers</h4>
            {risksAndBlockers.length === 0 ? (
              <p className="mt-1.5 text-xs text-muted">No open blockers reported for this revision.</p>
            ) : (
              <ul className="mt-1.5 list-disc space-y-1 pl-4 text-xs text-ink">
                {risksAndBlockers.map((b, idx) => (
                  <li key={idx}>{b}</li>
                ))}
              </ul>
            )}
          </div>
        </div>

        {/* Decision reason */}
        <div>
          <label htmlFor="approval-reason" className="block text-xs font-semibold text-ink">
            Decision rationale (required for audit record)
          </label>
          <textarea
            id="approval-reason"
            rows={3}
            value={reason}
            onChange={(e) => {
              setReason(e.target.value);
              if (error) setError(null);
            }}
            placeholder="Record why this exact scenario version is approved, sent back for changes, or rejected..."
            className="mt-1 w-full rounded-lg border border-border-strong bg-surface px-3 py-2 text-sm text-ink focus:border-accent focus:outline-none"
          />
          {error && <p className="mt-1 text-xs text-danger">{error}</p>}
        </div>
      </div>
    </Dialog>
  );
}
