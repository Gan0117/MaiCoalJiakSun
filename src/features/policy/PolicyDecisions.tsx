import { humanize } from '@/lib/humanize';
import { InfoTip } from '@/components/ui/InfoTip';
import { useState } from 'react';
import { ShieldAlert, ShieldCheck, ShieldQuestion } from 'lucide-react';
import type { Screening } from '@/contracts/domain';
import type { P02Blocker } from '@/domain/blockers/engine';
import type { PolicyCompatibilityResult, PolicyEvaluationResult } from '@/domain/policy/evaluation';
import { Badge, type Tone } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';

const SCREENING_TONE: Record<Screening, { tone: Tone; label: string }> = {
  ELIGIBLE: { tone: 'success', label: 'Eligible under screening' },
  CONDITIONAL: { tone: 'info', label: 'Conditional' },
  INSUFFICIENT_EVIDENCE: { tone: 'warning', label: 'Insufficient evidence' },
  INELIGIBLE: { tone: 'danger', label: 'Ineligible' },
};

export function PolicyDecisionSummary({
  policy,
  compatibility,
  selectedPolicyIds,
  onKeepProgramme,
}: {
  policy: PolicyEvaluationResult;
  compatibility: PolicyCompatibilityResult;
  selectedPolicyIds: string[];
  onKeepProgramme?: (keepId: string, dropIds: string[]) => void;
}) {
  const screening = SCREENING_TONE[policy.screening];
  const compat = SCREENING_TONE[compatibility.status];
  const hasAtapSelcoConflict =
    selectedPolicyIds.includes('ATAP-2026') && selectedPolicyIds.includes('SELCO-2026');

  const Icon =
    policy.screening === 'ELIGIBLE' && compatibility.status === 'ELIGIBLE'
      ? ShieldCheck
      : policy.screening === 'INELIGIBLE' || compatibility.status === 'INELIGIBLE'
        ? ShieldAlert
        : ShieldQuestion;

  return (
    <div className="space-y-3 rounded-xl border border-border bg-surface p-4 shadow-[var(--shadow-card)]">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex items-start gap-2.5">
          <Icon size={20} className="mt-0.5 shrink-0 text-accent-strong" aria-hidden="true" />
          <div>
            <h2 className="flex items-center gap-1.5 text-[15px] font-semibold text-ink">
              Policy result
              <InfoTip>Screening from current evidence, not official approval.</InfoTip>
            </h2>
          </div>
        </div>
        <div className="flex flex-wrap gap-1.5">
          <Badge tone={screening.tone}>Screening: {screening.label}</Badge>
          <Badge tone={compat.tone}>Combined: {compat.label}</Badge>
          <Badge tone={policy.readyToCommit ? 'success' : 'warning'}>
            {policy.readyToCommit ? 'Ready for internal review' : 'Not ready to commit'}
          </Badge>
        </div>
      </div>

      {compatibility.conflicts.length > 0 && (
        <div className="rounded-lg border border-[#f8c4c4] bg-danger-soft px-3.5 py-2.5 text-[13px] text-danger">
          <p className="font-semibold">Incompatible programme combination detected</p>
          {compatibility.conflicts.map((conflict) => (
            <p key={conflict.policyIds.join('+')} className="mt-1 text-xs">
              {conflict.policyIds.join(' + ')}: {conflict.explanation}
            </p>
          ))}
          {hasAtapSelcoConflict && onKeepProgramme && (
            <div className="mt-2.5 flex flex-wrap gap-2">
              <Button size="sm" variant="secondary" onClick={() => onKeepProgramme('ATAP-2026', ['SELCO-2026'])}>
                Keep Solar ATAP (drop SELCO)
              </Button>
              <Button size="sm" variant="secondary" onClick={() => onKeepProgramme('SELCO-2026', ['ATAP-2026'])}>
                Keep SELCO (drop ATAP)
              </Button>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

export function PolicyActionChecklist({ blockers }: { blockers: P02Blocker[] }) {
  const [showAll, setShowAll] = useState(false);
  if (blockers.length === 0) {
    return (
      <p className="text-[13px] text-muted">
        No active policy, consent, or spatial blockers for the current evaluated draft.
      </p>
    );
  }

  const visible = showAll ? blockers : blockers.slice(0, 3);

  return (
    <div className="space-y-2.5">
      {visible.map((blocker) => (
        <div key={blocker.id} className="rounded-lg border border-border bg-surface px-3.5 py-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Badge tone={blocker.severity === 'BLOCKING' ? 'danger' : blocker.severity === 'REVIEW' ? 'warning' : 'info'}>
                {humanize(blocker.severity)}
              </Badge>
              <span className="text-[13px] font-medium text-ink">{blocker.reason}</span>
            </div>
            <Badge tone="neutral">Owner: {humanize(blocker.ownerRole)}</Badge>
          </div>
          {blocker.nextActions.length > 0 && (
            <p className="mt-1 flex items-center gap-1 text-xs text-ink">
              <span className="font-medium">Next:</span> {blocker.nextActions[0]}
              {(blocker.nextActions.length > 1 || blocker.supportedAlternatives.length > 0) && (
                <InfoTip size={12}>
                  {blocker.nextActions.slice(1).join(' · ')}
                  {blocker.supportedAlternatives.length > 0 && ` Alternatives: ${blocker.supportedAlternatives.join(' · ')}`}
                </InfoTip>
              )}
            </p>
          )}
        </div>
      ))}
      {blockers.length > 3 && (
        <Button size="sm" variant="ghost" onClick={() => setShowAll((v) => !v)}>
          {showAll ? 'Show top 3 actions' : `Show all ${blockers.length} blockers`}
        </Button>
      )}
    </div>
  );
}
