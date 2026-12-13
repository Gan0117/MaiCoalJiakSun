/**
 * Diagnosis & Revision Review Page (§6.10, FR-085, FR-087–090):
 * Route: `/app/projects/:projectId/monitor/review/:eventId`
 *
 * - Displays original baseline vs weather-adjusted vs actual numbers & residual.
 * - Ranked candidate causes with EvidenceBadge quality labels (never probabilities).
 * - Missing evidence + explicit "Original model may be inaccurate — Request offline calibration".
 * - Interactive stress toggles: Prolonged -20% low weather (P-LOAN-WORST) &
 *   +25% demand growth (0 / +50 / +100 kWp expansionCases).
 * - Mandatory 7 non-expansion alternatives (FR-088).
 * - "Open Proposed Revision in Studio" -> `/app/projects/PROJ-A/studio?revisionEvent=REV-C-002&additionalKwp=50`.
 * - Human review actions via ApprovalDialog + Snooze-with-reason, preserving
 *   SNAP-C-001 and actualInstalledKwp = 200 until commissioning evidence.
 */
import { useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import {
  ArrowLeft,
  BellOff,
  CheckCircle2,
  CloudRain,
  Compass,
  FileSearch,
  Lock,
  ShieldCheck,
  TrendingUp,
  Wrench,
} from 'lucide-react';
import type { ApprovalDecision } from '@/contracts/p04';
import { FACTORIES, factoryForProject } from '@/domain/enterprise/factories';
import { useP04Monitoring } from '@/stores/p04Monitoring';
import { useSession } from '@/stores/session';
import { canAccessBusinessWorkspace, canApproveInternal, canMutateProject, roleReadOnlyNotice } from '@/features/auth/permissions';
import { Page } from '@/components/layout/Page';
import { ProjectContextHeader } from '@/components/p04/ProjectContextHeader';
import { ApprovalDialog } from '@/components/p04/ApprovalDialog';
import { EvidenceBadge } from '@/components/evidence/EvidenceBadge';
import { SimulationBanner } from '@/components/evidence/SimulationBanner';
import { EmptyState, UnauthorisedState } from '@/components/feedback/States';
import { Badge } from '@/components/ui/Badge';
import { Button, ButtonLink } from '@/components/ui/Button';

const NUM = new Intl.NumberFormat('en-MY', { maximumFractionDigits: 2 });
const RM = new Intl.NumberFormat('en-MY', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

function fmtKwh(v: number | null | undefined): string {
  if (v === null || v === undefined || !Number.isFinite(v)) return 'N/A';
  return `${NUM.format(v)} kWh`;
}

function fmtPct(v: number | null | undefined): string {
  if (v === null || v === undefined || !Number.isFinite(v)) return 'N/A';
  return `${v > 0 ? '+' : ''}${v.toFixed(2)}%`;
}

function fmtRm(v: number | null | undefined): string {
  if (v === null || v === undefined || !Number.isFinite(v)) return 'N/A';
  return `RM ${RM.format(v)}`;
}

export default function DiagnosisReviewPage() {
  const navigate = useNavigate();
  const { projectId = 'PROJ-C', eventId = '' } = useParams<{ projectId?: string; eventId?: string }>();
  const role = useSession((s) => s.role);

  const baseline = useP04Monitoring((s) => s.baselineSnapshot);
  const diagnosisEvents = useP04Monitoring((s) => s.diagnosisEvents);
  const revisionReviews = useP04Monitoring((s) => s.revisionReviews);
  const revisionAuditLog = useP04Monitoring((s) => s.revisionAuditLog);
  const calibrationRequests = useP04Monitoring((s) => s.calibrationRequests);
  const activeStressCase = useP04Monitoring((s) => s.activeStressCase);
  const activeExpansionCases = useP04Monitoring((s) => s.activeExpansionCases);
  const policyStaleNotice = useP04Monitoring((s) => s.policyStaleNotice);

  const requestModelCalibration = useP04Monitoring((s) => s.requestModelCalibration);
  const simulateLowWeatherStress = useP04Monitoring((s) => s.simulateLowWeatherStress);
  const simulateDemandGrowth = useP04Monitoring((s) => s.simulateDemandGrowth);
  const reviewRevision = useP04Monitoring((s) => s.reviewRevision);
  const recordRevisionCommissioning = useP04Monitoring((s) => s.recordRevisionCommissioning);
  const snoozeDiagnosisEvent = useP04Monitoring((s) => s.snoozeDiagnosisEvent);

  const [showLowWeather, setShowLowWeather] = useState(true);
  const [showDemandGrowth, setShowDemandGrowth] = useState(true);
  const [calibrationRationale, setCalibrationRationale] = useState('');
  const [calibrationOpen, setCalibrationOpen] = useState(false);
  const [approvalOpen, setApprovalOpen] = useState(false);
  const [snoozeOpen, setSnoozeOpen] = useState(false);
  const [snoozeReason, setSnoozeReason] = useState('');
  const [snoozeUntil, setSnoozeUntil] = useState('2027-08-31');
  const [modifyOpen, setModifyOpen] = useState(false);
  const [modifiedKwp, setModifiedKwp] = useState('50');
  const [modifyReason, setModifyReason] = useState('');
  const [commRef, setCommRef] = useState('TNB-EXP-METER-DEMO-2028');
  const [commDate, setCommDate] = useState('2028-04-01');
  const [commTotalKwp, setCommTotalKwp] = useState('250');
  const [actionBanner, setActionBanner] = useState<{ tone: 'success' | 'warning' | 'danger'; text: string } | null>(null);

  const canMutate = canMutateProject(role);
  const canApprove = canApproveInternal(role);

  if (!canAccessBusinessWorkspace(role)) {
    return (
      <Page title="Diagnosis & Revision Review">
        <UnauthorisedState
          action={
            <ButtonLink to="/app/reports" variant="primary">
              Open Regional Aggregate Reports
            </ButtonLink>
          }
        />
      </Page>
    );
  }

  // Resolve target diagnosis or revision record strictly (never fall back to an unrelated event)
  const matchedRevision =
    revisionReviews.find((r) => r.id === eventId) ??
    revisionReviews.find((r) => r.diagnosisEventId === eventId);

  const matchedDiagnosis =
    diagnosisEvents.find((d) => d.id === eventId) ??
    (matchedRevision?.diagnosisEventId
      ? diagnosisEvents.find((d) => d.id === matchedRevision.diagnosisEventId)
      : undefined);

  const studioProjectId = factoryForProject(FACTORIES, projectId)?.projectId ?? projectId;

  if (!matchedDiagnosis && !matchedRevision) {
    return (
      <Page title="Diagnosis & Revision Review">
        <EmptyState
          title={`Review event "${eventId}" not found`}
          body="Return to Energy Monitor to select an active diagnosis event or revision proposal."
          action={
            <ButtonLink to={`/app/projects/${projectId}/monitor`} variant="primary">
              Back to Energy Monitor
            </ButtonLink>
          }
        />
      </Page>
    );
  }

  const isRevisionPrimary = eventId.startsWith('REV-');
  const eventCalibration = matchedDiagnosis
    ? calibrationRequests.find((c) => c.diagnosisEventId === matchedDiagnosis.id)
    : undefined;

  const handleRequestCalibration = () => {
    if (!matchedDiagnosis) return;
    const req = requestModelCalibration(
      matchedDiagnosis.id,
      calibrationRationale.trim() ||
        'Persistent weather-adjusted residual suggests original yield/loss model assumptions may be inaccurate; requesting offline held-out validation.',
      role,
    );
    setCalibrationOpen(false);
    setCalibrationRationale('');
    setActionBanner({
      tone: 'success',
      text: `Offline calibration request ${req.id} logged. No auto-self-training is performed and SNAP-C-001 remains unchanged.`,
    });
  };

  const handleApprovalDecision = (decision: ApprovalDecision, reason: string) => {
    if (!matchedRevision) return;
    const action =
      decision === 'APPROVED_DEMO'
        ? 'ACCEPT_FOR_INTERNAL_REVIEW'
        : decision === 'CHANGES_REQUESTED'
          ? 'REQUEST_EVIDENCE'
          : 'DECLINE';

    const res = reviewRevision(matchedRevision.id, {
      action,
      actorRole: role,
      actorName: `${role} reviewer (demo)`,
      reason,
      requestedEvidenceItems:
        action === 'REQUEST_EVIDENCE'
          ? ['Updated 15-minute interval load profile', 'Inverter string fault & outage log']
          : undefined,
    });

    if (!res.ok) {
      setActionBanner({ tone: 'danger', text: res.error ?? 'Unable to record review decision.' });
      return;
    }

    if (action === 'ACCEPT_FOR_INTERNAL_REVIEW') {
      setActionBanner({
        tone: 'success',
        text: `Internal review approved (${matchedRevision.id}). Installed capacity remains ${res.proposal.actualInstalledKwp} kWp and baseline ${baseline.id} is unchanged until commissioning evidence.`,
      });
    } else if (action === 'DECLINE') {
      setActionBanner({
        tone: 'warning',
        text: `Revision ${matchedRevision.id} declined with reason. Original approved baseline (${baseline.id}, ${res.proposal.actualInstalledKwp} kWp) is preserved.`,
      });
    } else {
      setActionBanner({
        tone: 'warning',
        text: `Additional evidence requested for ${matchedRevision.id}. Revision remains in review.`,
      });
    }
  };

  const handleSnoozeSubmit = () => {
    if (!snoozeReason.trim()) {
      setActionBanner({ tone: 'danger', text: 'A documented reason is required to snooze this review.' });
      return;
    }
    if (isRevisionPrimary && matchedRevision) {
      const res = reviewRevision(matchedRevision.id, {
        action: 'SNOOZE',
        actorRole: role,
        actorName: `${role} reviewer (demo)`,
        reason: snoozeReason.trim(),
        snoozeUntil,
      });
      if (res.ok) {
        setActionBanner({ tone: 'warning', text: `Snoozed ${matchedRevision.id} until ${snoozeUntil}.` });
      }
    } else if (matchedDiagnosis) {
      snoozeDiagnosisEvent(matchedDiagnosis.id, snoozeReason.trim(), snoozeUntil);
      setActionBanner({ tone: 'warning', text: `Snoozed ${matchedDiagnosis.id} until ${snoozeUntil}.` });
    }
    setSnoozeOpen(false);
    setSnoozeReason('');
  };

  const handleModifySubmit = () => {
    if (!matchedRevision) return;
    const parsed = Number(modifiedKwp);
    if (!Number.isFinite(parsed) || parsed < 0 || parsed > 300) {
      setActionBanner({ tone: 'danger', text: 'Modified additional capacity must be between 0 and 300 kWp.' });
      return;
    }
    const res = reviewRevision(matchedRevision.id, {
      action: 'MODIFY',
      modifiedAdditionalKwp: parsed,
      actorRole: role,
      actorName: `${role} reviewer (demo)`,
      reason: modifyReason.trim() || `Adjusted proposed expansion draft to +${parsed} kWp (installed baseline stays ${matchedRevision.actualInstalledKwp} kWp).`,
    });
    if (!res.ok) {
      setActionBanner({ tone: 'danger', text: res.error ?? 'Failed to modify proposed expansion.' });
      return;
    }
    setModifyOpen(false);
    setModifyReason('');
    setCommTotalKwp(String(res.proposal.proposedTotalKwp));
    setActionBanner({
      tone: 'success',
      text: `Updated ${matchedRevision.id} proposed draft to +${res.proposal.proposedAdditionalKwp} kWp (${res.proposal.proposedTotalKwp} kWp total draft; installed remains ${res.proposal.actualInstalledKwp} kWp).`,
    });
  };

  const handleProfessionalReviewRequest = () => {
    if (!matchedRevision) return;
    const res = reviewRevision(matchedRevision.id, {
      action: 'REQUEST_EVIDENCE',
      actorRole: role,
      actorName: `${role} reviewer (demo)`,
      reason: 'Requested independent professional structural, electrical & inverter inspection before expansion.',
      requestedEvidenceItems: ['Independent professional engineer structural & inverter inspection report'],
    });
    if (!res.ok) {
      setActionBanner({ tone: 'danger', text: res.error ?? 'Unable to request professional review.' });
      return;
    }
    setActionBanner({
      tone: 'warning',
      text: `Requested professional engineering review for ${matchedRevision.id}. Revision remains IN_REVIEW.`,
    });
  };

  const handleRecordCommissioning = () => {
    if (!matchedRevision) return;
    const parsed = Number(commTotalKwp);
    const res = recordRevisionCommissioning(matchedRevision.id, {
      evidenceReference: commRef.trim(),
      commissionedAt: commDate,
      verifiedTotalInstalledKwp: parsed,
      recordedByRole: role,
      recordedByName: `${role} user (demo)`,
    });
    if (!res.ok) {
      setActionBanner({ tone: 'danger', text: res.error ?? 'Unable to record commissioning evidence.' });
      return;
    }
    setActionBanner({
      tone: 'success',
      text: `Verified commissioning evidence recorded (${commRef.trim()}). Installed capacity updated to ${res.proposal.actualInstalledKwp} kWp.`,
    });
  };

  return (
    <Page title={`Diagnosis Review · ${eventId}`}>
      <div className="space-y-5">
        {/* Top back bar */}
        <div className="flex flex-wrap items-center justify-between gap-2">
          <ButtonLink to={`/app/projects/${projectId}/monitor`} size="sm" variant="ghost" icon={<ArrowLeft size={14} />}>
            Back to Energy Monitor
          </ButtonLink>
          <div className="flex flex-wrap items-center gap-2">
            <Badge tone="dark" icon={<Lock size={11} />}>
              Baseline {baseline.id} locked ({baseline.installedCapacityKwp} kWp)
            </Badge>
            {matchedRevision && (
              <Badge tone={matchedRevision.status === 'APPROVED_DEMO' ? 'success' : matchedRevision.status === 'DECLINED' ? 'danger' : 'info'}>
                {matchedRevision.id}: {matchedRevision.status.replace(/_/g, ' ')}
              </Badge>
            )}
          </div>
        </div>

        <ProjectContextHeader
          projectId={projectId}
          projectName="Installed Reference Site — Johor (Simulated)"
          scenarioId={baseline.scenarioId}
          scenarioRevision={baseline.revision}
          scenarioStatus="INSTALLED_SIMULATED"
          role={role}
          staleNotice={policyStaleNotice?.message}
          dataAsOf="2027-07-01 (simulated)"
        />

        {!canMutate && (
          <SimulationBanner kind="conditional">
            {roleReadOnlyNotice(role)}
          </SimulationBanner>
        )}

        {actionBanner && (
          <div
            role="status"
            className={`flex items-start gap-2 rounded-xl border px-3.5 py-2.5 text-xs ${
              actionBanner.tone === 'success'
                ? 'border-[#bbf0cc] bg-success-soft text-success'
                : actionBanner.tone === 'danger'
                  ? 'border-[#f8c4c4] bg-danger-soft text-danger'
                  : 'border-[#f6dd98] bg-warning-soft text-warning'
            }`}
          >
            <CheckCircle2 size={15} className="mt-0.5 shrink-0" />
            <span className="text-ink">{actionBanner.text}</span>
          </div>
        )}

        {/* Section 1: Observation & Residual Numbers */}
        {matchedDiagnosis && (
          <div className="rounded-xl border border-border bg-surface p-4">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <Badge tone={matchedDiagnosis.persistentTriggerMet ? 'danger' : matchedDiagnosis.insufficientEvidence ? 'warning' : 'info'}>
                    {matchedDiagnosis.id}
                  </Badge>
                  <Badge tone="neutral">Period: {matchedDiagnosis.periodLabel}</Badge>
                  <Badge tone="neutral">Coverage: {matchedDiagnosis.coveragePct}%</Badge>
                  {matchedDiagnosis.persistentTriggerMet && <Badge tone="danger">Persistent 2-month residual</Badge>}
                </div>
                <h2 className="mt-2 text-base font-semibold text-ink">
                  Observed Performance vs Immutable Baseline &amp; Weather-Adjusted Expectation
                </h2>
              </div>
              <div className="flex flex-wrap gap-2">
                <Button
                  size="sm"
                  variant="secondary"
                  icon={<BellOff size={14} />}
                  disabled={!canApprove && !canMutate}
                  onClick={() => setSnoozeOpen((v) => !v)}
                >
                  Snooze with reason
                </Button>
                <Button
                  size="sm"
                  variant="secondary"
                  icon={<Wrench size={14} />}
                  disabled={!canMutate}
                  onClick={() => setCalibrationOpen((v) => !v)}
                >
                  Original model may be inaccurate — Request offline calibration
                </Button>
              </div>
            </div>

            <dl className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-5">
              <div className="rounded-lg border border-border bg-surface-sunken/60 p-2.5">
                <dt className="text-[11px] text-muted">Original Baseline</dt>
                <dd className="mt-0.5 text-sm font-semibold tabular-nums text-ink">{fmtKwh(matchedDiagnosis.baselineKwh)}</dd>
              </div>
              <div className="rounded-lg border border-border bg-surface-sunken/60 p-2.5">
                <dt className="text-[11px] text-muted">Weather-Adjusted</dt>
                <dd className="mt-0.5 text-sm font-semibold tabular-nums text-ink">{fmtKwh(matchedDiagnosis.adjustedKwh)}</dd>
              </div>
              <div className="rounded-lg border border-border bg-surface-sunken/60 p-2.5">
                <dt className="text-[11px] text-muted">Actual Generation</dt>
                <dd className="mt-0.5 text-sm font-semibold tabular-nums text-ink">{fmtKwh(matchedDiagnosis.actualKwh)}</dd>
              </div>
              <div className="rounded-lg border border-border bg-surface-sunken/60 p-2.5">
                <dt className="text-[11px] text-muted">Baseline Deviation</dt>
                <dd className="mt-0.5 text-sm font-semibold tabular-nums text-ink">{fmtPct(matchedDiagnosis.baselineDeviationPct)}</dd>
              </div>
              <div className="rounded-lg border border-border bg-surface-sunken/60 p-2.5">
                <dt className="text-[11px] text-muted">Weather-Adj Residual</dt>
                <dd className="mt-0.5 text-sm font-bold tabular-nums text-danger">{fmtPct(matchedDiagnosis.adjustedDeviationPct)}</dd>
              </div>
            </dl>

            {/* Offline Calibration Request Form / Receipt */}
            {calibrationOpen && (
              <div className="mt-4 rounded-xl border border-warning/40 bg-warning-soft p-3.5 text-xs">
                <p className="font-semibold text-warning">Offline Model Calibration Request (No Auto-Self-Training)</p>
                <p className="mt-1 text-ink">
                  Submitting this request queues held-out offline validation against verified meter and irradiance records. The original approved baseline <strong>{baseline.id}</strong> is never overwritten.
                </p>
                <textarea
                  rows={2}
                  value={calibrationRationale}
                  onChange={(e) => setCalibrationRationale(e.target.value)}
                  placeholder="Describe why the original model assumptions (specific yield, soiling, or loss factor) may be inaccurate..."
                  className="mt-2 w-full rounded-lg border border-border-strong bg-surface p-2 text-xs text-ink"
                />
                <div className="mt-2 flex justify-end gap-2">
                  <Button size="sm" variant="ghost" onClick={() => setCalibrationOpen(false)}>
                    Cancel
                  </Button>
                  <Button size="sm" variant="primary" onClick={handleRequestCalibration}>
                    Submit offline calibration request
                  </Button>
                </div>
              </div>
            )}

            {eventCalibration && (
              <div className="mt-4 rounded-xl border border-[#d9cffc] bg-sim-soft p-3.5 text-xs">
                <div className="flex flex-wrap items-center gap-2">
                  <Badge tone="sim">{eventCalibration.id}</Badge>
                  <Badge tone="info">{eventCalibration.status}</Badge>
                  <Badge tone="neutral">Auto-self-training: Disabled</Badge>
                  <Badge tone="success">SNAP-C-001 preserved</Badge>
                </div>
                <p className="mt-1.5 text-ink">{eventCalibration.rationale}</p>
                <ul className="mt-2 list-disc space-y-0.5 pl-4 text-[11px] text-muted">
                  {eventCalibration.requiredValidationSteps.map((step) => (
                    <li key={step}>{step}</li>
                  ))}
                </ul>
              </div>
            )}
          </div>
        )}

        {/* Shared Snooze-with-reason control for both Diagnosis Events and Revisions */}
        {snoozeOpen && (
          <div className="flex flex-wrap items-end gap-2 rounded-lg border border-warning/40 bg-warning-soft p-3 text-xs">
            <div className="min-w-[220px] flex-1">
              <label htmlFor="diag-snooze-reason" className="block font-semibold text-ink">
                Snooze reason (required)
              </label>
              <input
                id="diag-snooze-reason"
                type="text"
                value={snoozeReason}
                onChange={(e) => setSnoozeReason(e.target.value)}
                placeholder="e.g. Awaiting Q3 inverter maintenance report before reviewing event"
                className="mt-1 w-full rounded-md border border-border-strong bg-surface px-2.5 py-1.5 text-xs text-ink"
              />
            </div>
            <div>
              <label htmlFor="diag-snooze-until" className="block font-semibold text-ink">
                Snooze until
              </label>
              <input
                id="diag-snooze-until"
                type="date"
                value={snoozeUntil}
                onChange={(e) => setSnoozeUntil(e.target.value)}
                className="mt-1 rounded-md border border-border-strong bg-surface px-2.5 py-1.5 text-xs text-ink"
              />
            </div>
            <Button size="sm" variant="primary" onClick={handleSnoozeSubmit}>
              Confirm snooze
            </Button>
          </div>
        )}

        {/* Section 2: Evidence-Ranked Candidate Causes (NO fabricated probabilities — FR-085) + Missing Evidence */}
        {matchedDiagnosis && (
          <div className="grid gap-4 lg:grid-cols-3">
            <div className="rounded-xl border border-border bg-surface p-4 lg:col-span-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h3 className="text-sm font-semibold text-ink">Evidence-Ranked Candidate Causes (7 Categories)</h3>
                  <p className="text-xs text-muted">
                    Ranked by evidence quality only (Verified / Estimated / Assumed / Missing). Fabricated percentage probabilities are never shown (FR-085).
                  </p>
                </div>
              </div>

              <div className="mt-3 space-y-2.5">
                {matchedDiagnosis.candidateCauses.map((cause, idx) => (
                  <div key={cause.category} className="rounded-lg border border-border p-3 text-xs">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="inline-flex h-5 w-5 items-center justify-center rounded-full bg-surface-sunken text-[11px] font-semibold text-muted">
                          {idx + 1}
                        </span>
                        <Badge tone="neutral">{cause.category.replace(/_/g, ' ')}</Badge>
                        <span className="font-semibold text-ink">{cause.label}</span>
                      </div>
                      <EvidenceBadge
                        evidence={{
                          quality: cause.evidenceQuality,
                          sourceLabel: `Evidence IDs: ${cause.evidenceIds.join(', ')}`,
                          limitations: cause.limitations,
                        }}
                      />
                    </div>
                    <p className="mt-1.5 text-muted">
                      <strong className="text-ink">Next action:</strong> {cause.nextAction}
                    </p>
                    {cause.limitations.length > 0 && (
                      <p className="mt-1 text-[11px] text-warning">Limitation: {cause.limitations[0]}</p>
                    )}
                  </div>
                ))}
              </div>
            </div>

            {/* Missing Evidence & Proposed Actions */}
            <div className="space-y-4">
              <div className="rounded-xl border border-border bg-surface p-4">
                <h3 className="flex items-center gap-1.5 text-sm font-semibold text-ink">
                  <FileSearch size={15} className="text-warning" />
                  Missing Evidence ({matchedDiagnosis.requiredEvidence.length})
                </h3>
                <ul className="mt-2.5 list-disc space-y-1.5 pl-4 text-xs text-ink">
                  {matchedDiagnosis.requiredEvidence.map((item) => (
                    <li key={item}>{item}</li>
                  ))}
                </ul>
              </div>

              <div className="rounded-xl border border-border bg-surface p-4">
                <h3 className="text-sm font-semibold text-ink">Recommended Diagnostic Steps</h3>
                <ul className="mt-2.5 list-disc space-y-1.5 pl-4 text-xs text-muted">
                  {matchedDiagnosis.proposedActions.map((act) => (
                    <li key={act} className="text-ink">
                      {act}
                    </li>
                  ))}
                </ul>
              </div>
            </div>
          </div>
        )}

        {/* Section 3: Interactive Stress Toggles (FR-087) */}
        <div className="rounded-xl border border-border bg-surface p-4 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-semibold text-ink">What-If Stress Tests &amp; Demand-Growth Scenarios (FR-087)</h3>
              <p className="text-xs text-muted">
                Compare prolonged low-weather sensitivity (P-LOAN-WORST) and 2028 +25% demand growth without modifying the installed baseline.
              </p>
            </div>
            <div className="flex flex-wrap gap-2">
              <Button
                size="sm"
                variant={showLowWeather ? 'primary' : 'secondary'}
                icon={<CloudRain size={14} />}
                onClick={() => {
                  const next = !showLowWeather;
                  setShowLowWeather(next);
                  if (next) simulateLowWeatherStress(0.8);
                }}
              >
                Prolonged -20% low weather (P-LOAN-WORST)
              </Button>
              <Button
                size="sm"
                variant={showDemandGrowth ? 'primary' : 'secondary'}
                icon={<TrendingUp size={14} />}
                onClick={() => {
                  const next = !showDemandGrowth;
                  setShowDemandGrowth(next);
                  if (next) simulateDemandGrowth(1_500_000, [0, 50, 100]);
                }}
              >
                +25% demand growth (1.5 GWh)
              </Button>
            </div>
          </div>

          {showLowWeather && (
            <div className="rounded-xl border border-[#bcd3fb] bg-info-soft/40 p-4 text-xs">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-2">
                  <Badge tone="info">{activeStressCase.scenarioId}</Badge>
                  <Badge tone="sim">{activeStressCase.source.replace(/_/g, ' ')}</Badge>
                  <span className="font-semibold text-ink">
                    Prolonged {activeStressCase.persistentYieldDeltaPct}% yield stress ({activeStressCase.capacityKwp} kWp)
                  </span>
                </div>
                <span className="text-[11px] text-muted">Baseline SNAP-C-001 unchanged</span>
              </div>
              <dl className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-4">
                <div className="rounded-lg bg-surface p-2.5 border border-border">
                  <dt className="text-[11px] text-muted">Year 1 Annual Net</dt>
                  <dd className="mt-0.5 font-semibold tabular-nums text-ink">{fmtRm(activeStressCase.annualNetRm)}</dd>
                  <dd className="text-[11px] text-danger">Delta: {fmtRm(activeStressCase.annualNetDeltaRm)}</dd>
                </div>
                <div className="rounded-lg bg-surface p-2.5 border border-border">
                  <dt className="text-[11px] text-muted">25-Year NPV</dt>
                  <dd className="mt-0.5 font-semibold tabular-nums text-ink">{fmtRm(activeStressCase.npvRm)}</dd>
                  <dd className="text-[11px] text-danger">Delta: {fmtRm(activeStressCase.npvDeltaRm)}</dd>
                </div>
                <div className="rounded-lg bg-surface p-2.5 border border-border">
                  <dt className="text-[11px] text-muted">Payback / Equity IRR</dt>
                  <dd className="mt-0.5 font-semibold tabular-nums text-ink">
                    {activeStressCase.paybackYears ? `${activeStressCase.paybackYears.toFixed(2)} yrs` : 'N/A'} /{' '}
                    {activeStressCase.irRPercent ? `${activeStressCase.irRPercent.toFixed(2)}%` : 'N/A'}
                  </dd>
                </div>
                <div className="rounded-lg bg-surface p-2.5 border border-border">
                  <dt className="text-[11px] text-muted">Year 1 Self-Use / Grid Import</dt>
                  <dd className="mt-0.5 font-semibold tabular-nums text-ink">
                    {NUM.format(activeStressCase.year1SelfUseKwh)} / {NUM.format(activeStressCase.year1GridImportKwh)} kWh
                  </dd>
                </div>
              </dl>
              <p className="mt-2 text-[11px] text-muted">{activeStressCase.disclaimer}</p>
            </div>
          )}

          {showDemandGrowth && (
            <div className="rounded-xl border border-border p-4 text-xs">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-2">
                  <Badge tone="accent">2028 Demand Growth (+{activeExpansionCases.demandGrowthPct}%)</Badge>
                  <span className="font-semibold text-ink">
                    Annual Demand: {NUM.format(activeExpansionCases.annualDemandKwh)} kWh/yr (Installed: {activeExpansionCases.installedCapacityKwp} kWp)
                  </span>
                </div>
                <Badge tone="warning">Automatic expansion: Disabled</Badge>
              </div>

              <div className="mt-3 overflow-x-auto">
                <table className="w-full border-collapse text-left text-xs">
                  <thead>
                    <tr className="border-b border-border bg-surface-sunken text-muted">
                      <th className="px-2.5 py-2 font-medium">Option</th>
                      <th className="px-2.5 py-2 text-right font-medium">Nameplate</th>
                      <th className="px-2.5 py-2 text-right font-medium">Self-Use (kWh)</th>
                      <th className="px-2.5 py-2 text-right font-medium">RE Share</th>
                      <th className="px-2.5 py-2 text-right font-medium">Incremental CAPEX</th>
                      <th className="px-2.5 py-2 text-right font-medium">Incremental Net/yr</th>
                      <th className="px-2.5 py-2 text-right font-medium">Simple Payback</th>
                      <th className="px-2.5 py-2 font-medium">Policy Gate</th>
                    </tr>
                  </thead>
                  <tbody>
                    {activeExpansionCases.cases.map((c) => (
                      <tr key={c.newKwp} className="border-b border-border/60 last:border-b-0">
                        <td className="px-2.5 py-2 font-semibold text-ink">
                          {c.newKwp === 0 ? 'Maintain (0 kWp)' : `Expand +${c.newKwp} kWp`}
                        </td>
                        <td className="px-2.5 py-2 text-right tabular-nums">{c.nameplateKwp} kWp</td>
                        <td className="px-2.5 py-2 text-right tabular-nums">{NUM.format(c.selfUseKwh)}</td>
                        <td className="px-2.5 py-2 text-right tabular-nums font-semibold">{c.renewableSharePct.toFixed(2)}%</td>
                        <td className="px-2.5 py-2 text-right tabular-nums">{fmtRm(c.incrementalCapexRm)}</td>
                        <td className="px-2.5 py-2 text-right tabular-nums">{fmtRm(c.incrementalAnnualNetRm)}</td>
                        <td className="px-2.5 py-2 text-right tabular-nums">
                          {c.simpleIncrementalPaybackYears !== null ? `${c.simpleIncrementalPaybackYears.toFixed(2)} yrs` : 'N/A'}
                        </td>
                        <td className="px-2.5 py-2">
                          <Badge tone={c.policyReviewRequired ? 'warning' : 'success'}>
                            {c.policyReviewRequired ? 'Policy review required' : 'No new permit'}
                          </Badge>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              <ul className="mt-2.5 list-disc space-y-0.5 pl-4 text-[11px] text-muted">
                {activeExpansionCases.limitations.map((lim) => (
                  <li key={lim}>{lim}</li>
                ))}
              </ul>
            </div>
          )}
        </div>

        {/* Section 4: Mandatory 7 Non-Expansion Alternatives (FR-088) */}
        <div className="rounded-xl border border-border bg-surface p-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-semibold text-ink">Mandatory Non-Expansion Alternatives (FR-088)</h3>
              <p className="text-xs text-muted">
                MaiCoalJiakSun never defaults to upselling additional panels. Evaluate these 7 non-expansion pathways before committing new CAPEX.
              </p>
            </div>
            <Badge tone="neutral">{activeExpansionCases.alternatives.length} alternatives</Badge>
          </div>

          <div className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {activeExpansionCases.alternatives.map((alt) => (
              <div key={alt.id} className="rounded-lg border border-border bg-surface-sunken/40 p-3 text-xs">
                <div className="flex items-start justify-between gap-2">
                  <p className="font-semibold text-ink">{alt.title}</p>
                  {alt.recommended && <Badge tone="success">Suggested first</Badge>}
                </div>
                <p className="mt-1 text-muted">{alt.summary}</p>
                <div className="mt-2 flex flex-wrap gap-1.5">
                  <Badge tone="neutral">CAPEX: {fmtRm(alt.incrementalCapexRm)}</Badge>
                  {alt.policyReviewRequired && <Badge tone="warning">Policy check</Badge>}
                </div>
              </div>
            ))}
          </div>
        </div>

        {/* Section 5: Studio Handoff (FR-089) & Human Review Actions (FR-090) */}
        {matchedRevision && (
          <div className="rounded-xl border border-border bg-surface p-4 space-y-4">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <Badge tone="accent">{matchedRevision.id}</Badge>
                  <Badge tone="info">Proposed +{matchedRevision.proposedAdditionalKwp} kWp (Total {matchedRevision.proposedTotalKwp} kWp)</Badge>
                  <Badge tone="dark" icon={<Lock size={11} />}>
                    Actual installed stays {matchedRevision.actualInstalledKwp} kWp
                  </Badge>
                </div>
                <h3 className="mt-2 text-sm font-semibold text-ink">
                  Human Revision Decision &amp; Studio Draft Handoff (FR-089, FR-090)
                </h3>
                <p className="mt-0.5 text-xs text-muted">
                  Opening a proposed revision in Energy Studio creates a non-mutating draft. Even internal approval never changes installed capacity ({matchedRevision.actualInstalledKwp} kWp) until verified commissioning evidence is recorded.
                </p>
              </div>
              <div className="flex flex-wrap gap-2">
                <Button
                  variant="secondary"
                  icon={<Compass size={15} />}
                  onClick={() =>
                    navigate(
                      `/app/projects/${studioProjectId}/studio?revisionEvent=${encodeURIComponent(matchedRevision.id)}&additionalKwp=${matchedRevision.proposedAdditionalKwp}&baseline=${encodeURIComponent(matchedRevision.parentSnapshotId)}`,
                    )
                  }
                >
                  Open Proposed Revision in Studio
                </Button>
                <Button
                  variant="secondary"
                  icon={<BellOff size={15} />}
                  disabled={!canApprove && !canMutate}
                  onClick={() => setSnoozeOpen((v) => !v)}
                >
                  Snooze with reason
                </Button>
                <Button
                  variant="secondary"
                  disabled={!canApprove}
                  onClick={() => {
                    setModifiedKwp(String(matchedRevision.proposedAdditionalKwp));
                    setModifyOpen((v) => !v);
                  }}
                >
                  Modify (+kWp)
                </Button>
                <Button
                  variant="secondary"
                  disabled={!canApprove}
                  onClick={handleProfessionalReviewRequest}
                >
                  Request professional review
                </Button>
                <Button
                  variant="primary"
                  icon={<ShieldCheck size={15} />}
                  disabled={!canApprove}
                  onClick={() => setApprovalOpen(true)}
                >
                  Record human review decision
                </Button>
              </div>
            </div>

            <SimulationBanner kind="conditional">
              <strong>Governance invariants:</strong> Approving for internal review sets <code>acceptChangesInstalledState = false</code> (actual installed stays <strong>{matchedRevision.actualInstalledKwp} kWp</strong> until commissioning evidence). Declining preserves original approved baseline <strong>{matchedRevision.parentSnapshotId}</strong>.
            </SimulationBanner>

            {modifyOpen && (
              <div className="flex flex-wrap items-end gap-2 rounded-lg border border-border bg-surface-sunken/60 p-3 text-xs">
                <div>
                  <label htmlFor="rev-modify-kwp" className="block font-semibold text-ink">
                    Proposed additional kWp
                  </label>
                  <input
                    id="rev-modify-kwp"
                    type="number"
                    min={0}
                    max={300}
                    step={5}
                    value={modifiedKwp}
                    onChange={(e) => setModifiedKwp(e.target.value)}
                    className="mt-1 w-32 rounded-md border border-border-strong bg-surface px-2.5 py-1.5 text-xs text-ink"
                  />
                </div>
                <div className="min-w-[220px] flex-1">
                  <label htmlFor="rev-modify-reason" className="block font-semibold text-ink">
                    Modification rationale
                  </label>
                  <input
                    id="rev-modify-reason"
                    type="text"
                    value={modifyReason}
                    onChange={(e) => setModifyReason(e.target.value)}
                    placeholder="e.g. Right-size expansion to match transformer headroom"
                    className="mt-1 w-full rounded-md border border-border-strong bg-surface px-2.5 py-1.5 text-xs text-ink"
                  />
                </div>
                <Button size="sm" variant="primary" onClick={handleModifySubmit}>
                  Apply kWp edit
                </Button>
              </div>
            )}

            {matchedRevision.status === 'APPROVED_DEMO' && (
              <div className="rounded-lg border border-[#bbf0cc] bg-success-soft/40 p-3 text-xs space-y-2">
                <div className="font-semibold text-ink">Record Verified Commissioning Evidence (Updates Installed kWp)</div>
                <div className="grid gap-2 sm:grid-cols-4 items-end">
                  <div className="sm:col-span-2">
                    <label htmlFor="rev-comm-ref" className="block font-medium text-ink">Commissioning evidence reference</label>
                    <input
                      id="rev-comm-ref"
                      type="text"
                      value={commRef}
                      onChange={(e) => setCommRef(e.target.value)}
                      className="mt-1 w-full rounded-md border border-border-strong bg-surface px-2.5 py-1.5 text-xs text-ink"
                    />
                  </div>
                  <div>
                    <label htmlFor="rev-comm-kwp" className="block font-medium text-ink">Verified total kWp</label>
                    <input
                      id="rev-comm-kwp"
                      type="number"
                      min={1}
                      value={commTotalKwp}
                      onChange={(e) => setCommTotalKwp(e.target.value)}
                      className="mt-1 w-full rounded-md border border-border-strong bg-surface px-2.5 py-1.5 text-xs text-ink"
                    />
                  </div>
                  <div>
                    <label htmlFor="rev-comm-date" className="block font-medium text-ink">Commissioned date</label>
                    <input
                      id="rev-comm-date"
                      type="date"
                      value={commDate}
                      onChange={(e) => setCommDate(e.target.value)}
                      className="mt-1 w-full rounded-md border border-border-strong bg-surface px-2.5 py-1.5 text-xs text-ink"
                    />
                  </div>
                </div>
                <Button size="sm" variant="primary" disabled={!canMutate || !commRef.trim()} onClick={handleRecordCommissioning}>
                  Record commissioning evidence
                </Button>
              </div>
            )}

            {/* Required Approvals & Audit Log */}
            <div className="grid gap-3 md:grid-cols-2">
              <div className="rounded-lg border border-border p-3 text-xs">
                <h4 className="font-semibold text-ink">Required External Approvals Before Installation</h4>
                <ul className="mt-1.5 list-disc space-y-1 pl-4 text-muted">
                  {matchedRevision.requiredApproval.map((req) => (
                    <li key={req} className="text-ink">
                      {req}
                    </li>
                  ))}
                </ul>
              </div>
              <div className="rounded-lg border border-border p-3 text-xs">
                <h4 className="font-semibold text-ink">Revision Review Audit Trail ({revisionAuditLog.length})</h4>
                {revisionAuditLog.length === 0 ? (
                  <p className="mt-1.5 text-muted">No human review decisions recorded yet for {matchedRevision.id}.</p>
                ) : (
                  <ul className="mt-1.5 space-y-1.5">
                    {revisionAuditLog.slice(0, 4).map((entry) => (
                      <li key={entry.id} className="rounded bg-surface-sunken px-2 py-1.5">
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-semibold text-ink">{entry.action}</span>
                          <span className="text-[10px] text-muted">{entry.at.slice(0, 16).replace('T', ' ')}</span>
                        </div>
                        <p className="text-[11px] text-muted">
                          {entry.actorName} ({entry.actorRole}) · Installed: {entry.actualInstalledKwp} kWp · {entry.reason}
                        </p>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            </div>

            <ApprovalDialog
              open={approvalOpen}
              onClose={() => setApprovalOpen(false)}
              scenarioId={`${matchedRevision.id} (+${matchedRevision.proposedAdditionalKwp} kWp draft)`}
              scenarioRevision={baseline.revision}
              calculationVersion="p04-monitoring-1.0.0"
              policyVersionIds={['ATAP-2026', 'TARIFF-2025']}
              reviewerRole={role}
              assumptions={[
                `Parent approved baseline: ${matchedRevision.parentSnapshotId} (${matchedRevision.actualInstalledKwp} kWp installed, immutable)`,
                `Proposed additional capacity: +${matchedRevision.proposedAdditionalKwp} kWp (incremental CAPEX ${fmtRm(matchedRevision.incrementalCapexRm)})`,
                'Approving for internal review does NOT change installed capacity until verified commissioning evidence is recorded.',
              ]}
              risksAndBlockers={matchedRevision.requiredApproval}
              doNothingBaselineSummary={`Maintain current ${matchedRevision.actualInstalledKwp} kWp installed system (${baseline.id}) with RM 0 incremental CAPEX and observe additional periods or complete equipment inspection first.`}
              onSubmitDecision={handleApprovalDecision}
            />
          </div>
        )}
      </div>
    </Page>
  );
}
