/**
 * Interactive Adoption Workstream Drawer covering all 9 §6.09 workstreams:
 * 1) INTERNAL_APPROVAL (FR-068) — merges canonical SNAP-A-001 + live useSnapshots() & reviews
 * 2) PROPERTY_CONSENT (FR-069, FR-070) — LAND-A 5-yr lease/PPA gap, redaction, GET fallback, revocable share
 * 3) SITE_INSPECTION — request → scheduled → pass/conditional/fail linked to BL-SITE
 * 4) RFQ (FR-071, FR-072) — scope, SEDA public vs fictional demo providers, redaction preview, handoff
 * 5) FINANCING — summary & link to Finance Hub
 * 6) REGULATORY — SEDA ATAP / ST SELCO / TNB technical study; external proof required
 * 7) CONTRACT (FR-078) — commercial terms & evidenced signature record (explicit non-e-signature notice)
 * 8) INSTALLATION (FR-079) — asset kWp / date / inverter / meter proof → SIMULATED_INSTALLED
 * 9) VERIFICATION — bridge to Energy Monitor
 */
import { useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  AlertTriangle,
  ArrowUpRight,
  CheckCircle2,
  Download,
  ExternalLink,
  FileCheck2,
  FileSignature,
  Lock,
  Send,
  Share2,
  ShieldAlert,
  Wrench,
  X,
  XCircle,
} from 'lucide-react';
import type { Blocker, Role, ScenarioResult } from '@/contracts/domain';
import type {
  AdoptionWorkstream,
  ApprovalDecision,
  ApprovalRecord,
  FinanceApplication,
  LandlordProposal,
  ProviderDirectoryEntry,
  RfqDraft,
  ShareGrant,
  WorkstreamStatus,
} from '@/contracts/p04';
import { buildReportRecord } from '@/domain/adoption/reports';
import { evaluateApprovalStaleness } from '@/domain/adoption/workflow';
import { downloadHtml, useSnapshots } from '@/features/studio/snapshots';
import { canApproveInternal, canMutateProject, roleReadOnlyNotice } from '@/features/auth/permissions';
import { emit } from '@/stores/events';
import { Badge } from '@/components/ui/Badge';
import { Button, ButtonLink } from '@/components/ui/Button';
import { ApprovalDialog } from '@/components/p04/ApprovalDialog';
import { ConfirmShareDialog, type ConfirmSharePayload } from '@/components/p04/ConfirmShareDialog';
import { SimulationBanner } from '@/components/evidence/SimulationBanner';

export interface WorkstreamDrawerProps {
  workstream: AdoptionWorkstream | null;
  onClose: () => void;
  projectId: string;
  scenarioId: string;
  scenarioRevision: number;
  scenarioResult: ScenarioResult | null;
  calculationVersion: string;
  policyVersionIds: string[];
  role: Role;
  blockers: Blocker[];
  approvals: ApprovalRecord[];
  landlordProposal: LandlordProposal | null;
  rfqDraft: RfqDraft | null;
  financeApplication: FinanceApplication | null;
  providers: ProviderDirectoryEntry[];
  grants: ShareGrant[];
  onRecordInternalApproval: (decision: ApprovalDecision, reason: string, snapshotId: string) => void;
  onTransitionWorkstream: (
    targetStatus: WorkstreamStatus,
    opts: { hasExternalProof?: boolean; note?: string },
  ) => { ok: boolean; error?: string };
  onSaveRfqDraft: (draft: RfqDraft) => void;
  onCreateShareGrant: (payload: ConfirmSharePayload, templateId: 'LANDLORD' | 'RFQ') => ShareGrant;
  onRevokeShareGrant: (grantId: string) => void;
}

const LANDLORD_SHARE_FIELDS = [
  { key: 'siteSchematic', label: 'Schematic roof installation zones (GEOM-A)' },
  { key: 'capacity', label: 'Proposed system capacity (200 kWp DC)' },
  { key: 'proposalDates', label: 'Lease expiry (2031-12-31) vs PPA term (2036-12-31)' },
  { key: 'responsibilities', label: 'Access, maintenance, insurance & restoration terms' },
  { key: 'leaseGapTerms', label: '5-year lease/PPA gap resolution options' },
  { key: 'bankStatements', label: 'Company bank statements', sensitive: true },
  { key: 'rawBills', label: 'Raw TNB electricity bills', sensitive: true },
  { key: 'availableCashRm', label: 'Internal available cash & operating reserve', sensitive: true },
];

export function WorkstreamDrawer({
  workstream,
  onClose,
  projectId,
  scenarioId,
  scenarioRevision,
  scenarioResult,
  calculationVersion,
  policyVersionIds,
  role,
  blockers,
  approvals,
  landlordProposal,
  rfqDraft,
  financeApplication,
  providers,
  grants,
  onRecordInternalApproval,
  onTransitionWorkstream,
  onSaveRfqDraft,
  onCreateShareGrant,
  onRevokeShareGrant,
}: WorkstreamDrawerProps) {
  const studioSnapshots = useSnapshots((s) => s.snapshots);
  const studioReviews = useSnapshots((s) => s.reviews);

  const [approvalOpen, setApprovalOpen] = useState(false);
  const [selectedSnapshotId, setSelectedSnapshotId] = useState('SNAP-A-001');
  const [shareOpen, setShareOpen] = useState(false);
  const [noDirectAccountDemo, setNoDirectAccountDemo] = useState(false);
  const [feedback, setFeedback] = useState<{ tone: 'success' | 'error' | 'info'; text: string } | null>(null);
  const closeBtnRef = useRef<HTMLButtonElement>(null);
  const previousFocusRef = useRef<HTMLElement | null>(null);
  const canMutate = canMutateProject(role);
  const canApprove = canApproveInternal(role);

  // Regulatory / Contract / Installation proof inputs
  const [regProofRef, setRegProofRef] = useState('SEDA-ATAP-REF-DEMO-2026');
  const [contractRef, setContractRef] = useState('EPC-SIGNED-EVIDENCE-DEMO-01');
  const [installKwp, setInstallKwp] = useState('200');
  const [installDate, setInstallDate] = useState('2027-03-15');
  const [inverterSerial, setInverterSerial] = useState('INV-DEMO-180KW-001');
  const [meterProofRef, setMeterProofRef] = useState('TNB-BIDIR-METER-DEMO-01');

  // Local editable RFQ scope
  const [rfqScope, setRfqScope] = useState(rfqDraft?.technicalScope ?? '');
  const [rfqDeadline, setRfqDeadline] = useState(rfqDraft?.quoteDeadline ?? '2027-01-15');
  const [rfqSelectedProviders, setRfqSelectedProviders] = useState<string[]>(
    rfqDraft?.selectedProviderIds ?? ['PROV-DEMO-A', 'PROV-DEMO-B', 'PROV-DEMO-C'],
  );

  useEffect(() => {
    if (!workstream) {
      const prev = previousFocusRef.current;
      if (prev && prev.isConnected) {
        prev.focus();
        previousFocusRef.current = null;
      }
      return;
    }
    previousFocusRef.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const focusTimer = window.setTimeout(() => closeBtnRef.current?.focus(), 40);
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !approvalOpen && !shareOpen) {
        onClose();
      }
    };
    document.addEventListener('keydown', onKeyDown);
    return () => {
      window.clearTimeout(focusTimer);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [workstream, approvalOpen, shareOpen, onClose]);

  useEffect(() => {
    setFeedback(null);
  }, [workstream?.id]);

  useEffect(() => {
    if (rfqDraft) {
      setRfqScope(rfqDraft.technicalScope);
      setRfqDeadline(rfqDraft.quoteDeadline);
      setRfqSelectedProviders(rfqDraft.selectedProviderIds);
    }
  }, [rfqDraft]);

  // Merge canonical SNAP-A-001 + live Studio snapshots for this project
  const mergedSnapshots = useMemo(() => {
    const projectStudioSnaps = studioSnapshots
      .filter((s) => s.projectId === projectId)
      .map((s) => ({
        id: s.id,
        label: `${s.name} (${s.scenarioId} rev ${s.revision})`,
        scenarioId: s.scenarioId,
        revision: s.revision,
        hasReviewDraft: studioReviews.some((r) => r.snapshotId === s.id),
        isCanonical: false,
      }));
    const canonical = {
      id: 'SNAP-A-001',
      label: `Canonical Baseline SNAP-A-001 (${scenarioId} rev 1)`,
      scenarioId,
      revision: 1,
      hasReviewDraft: false,
      isCanonical: true,
    };
    return [canonical, ...projectStudioSnaps];
  }, [studioSnapshots, studioReviews, projectId, scenarioId]);

  const latestApproval = approvals[0] ?? null;
  const approvalDiff = useMemo(() => {
    if (!latestApproval) return null;
    return evaluateApprovalStaleness(latestApproval, {
      scenarioId,
      revision: scenarioRevision,
      calculationVersion,
      policyVersionIds,
      capacityKwp: scenarioResult?.capacityKwp.value ?? 200,
      upfrontRm: scenarioResult?.upfrontRm.value ?? 120000,
      screening: scenarioResult?.screening ?? 'CONDITIONAL',
    });
  }, [latestApproval, scenarioId, scenarioRevision, calculationVersion, policyVersionIds, scenarioResult]);

  if (!workstream) return null;

  const runTransition = (target: WorkstreamStatus, opts: { hasExternalProof?: boolean; note?: string } = {}) => {
    setFeedback(null);
    const res = onTransitionWorkstream(target, opts);
    if (!res.ok) {
      setFeedback({ tone: 'error', text: res.error ?? 'Transition blocked.' });
    } else {
      setFeedback({ tone: 'success', text: `${workstream.title} updated to ${target}.` });
    }
  };

  const landlordGrants = grants.filter((g) => g.projectId === projectId && g.recipientRole === 'LANDLORD');
  const openBlockers = blockers.filter((b) => b.status !== 'RESOLVED');

  return (
    <div className="fixed inset-0 z-[90] flex justify-end" role="presentation">
      <div className="absolute inset-0 bg-ink/35 backdrop-blur-[1px]" onClick={onClose} aria-hidden="true" />
      <aside
        role="dialog"
        aria-modal="true"
        aria-label={workstream.title}
        className="relative flex h-full w-full max-w-2xl flex-col bg-surface shadow-[var(--shadow-pop)]"
      >
        {/* Header */}
        <div className="flex items-start justify-between gap-3 border-b border-border px-5 py-4">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-base font-semibold text-ink">{workstream.title}</h2>
              <Badge tone={workstream.status === 'APPROVED_DEMO' || workstream.status === 'COMPLETED_DEMO' ? 'success' : workstream.status === 'DECLINED_DEMO' ? 'danger' : 'info'}>
                {workstream.status}
              </Badge>
              <Badge tone="neutral">Owner: {workstream.ownerRole}</Badge>
            </div>
            <p className="mt-1 text-xs text-muted">{workstream.notes}</p>
          </div>
          <button
            ref={closeBtnRef}
            type="button"
            onClick={onClose}
            aria-label="Close workstream drawer"
            className="rounded-lg p-1.5 text-muted hover:bg-surface-sunken"
          >
            <X size={18} />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto px-5 py-4 space-y-4 text-xs">
          {!canMutate && (
            <SimulationBanner kind="conditional">
              {roleReadOnlyNotice(role)}
            </SimulationBanner>
          )}
          {feedback && (
            <div
              role={feedback.tone === 'error' ? 'alert' : 'status'}
              className={
                feedback.tone === 'error'
                  ? 'flex items-start gap-2 rounded-lg border border-danger/40 bg-danger-soft p-3 text-danger'
                  : feedback.tone === 'success'
                    ? 'flex items-start gap-2 rounded-lg border border-success/40 bg-success-soft p-3 text-success'
                    : 'flex items-start gap-2 rounded-lg border border-info/40 bg-info-soft p-3 text-info'
              }
            >
              {feedback.tone === 'error' ? <ShieldAlert size={15} className="mt-0.5 shrink-0" /> : <CheckCircle2 size={15} className="mt-0.5 shrink-0" />}
              <span>{feedback.text}</span>
            </div>
          )}

          {/* 1. INTERNAL APPROVAL (FR-068) */}
          {workstream.id === 'INTERNAL_APPROVAL' && (
            <div className="space-y-4">
              <SimulationBanner kind="demo">
                <strong>Version-bound approval (FR-068):</strong> Approvals bind to an exact snapshot ID, revision, calculation version, and policy versions. Any material edit invalidates draft approval and requires a fresh review.
              </SimulationBanner>

              <div className="rounded-xl border border-border p-3.5 space-y-2">
                <label className="block font-semibold text-ink">
                  Select scenario version / snapshot to review (canonical + live Studio snapshots)
                </label>
                <select
                  aria-label="Select snapshot version"
                  value={selectedSnapshotId}
                  onChange={(e) => setSelectedSnapshotId(e.target.value)}
                  className="w-full rounded-lg border border-border-strong bg-surface px-3 py-2 text-xs text-ink"
                >
                  {mergedSnapshots.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.label} {s.hasReviewDraft ? '· [Decision Review Draft]' : ''}
                    </option>
                  ))}
                </select>
                <div className="text-[11px] text-muted">
                  Live Studio snapshots available: {studioSnapshots.filter((s) => s.projectId === projectId).length} · Review drafts: {studioReviews.filter((r) => r.projectId === projectId).length}
                </div>
              </div>

              {approvalDiff?.isStale && (
                <div className="rounded-xl border border-warning/40 bg-warning-soft p-3.5 space-y-1.5">
                  <div className="flex items-center gap-1.5 font-semibold text-warning">
                    <AlertTriangle size={14} />
                    Prior approval is STALE — new review required
                  </div>
                  <ul className="list-disc pl-4 text-ink space-y-0.5">
                    {approvalDiff.reasons.map((r, i) => (
                      <li key={i}>{r}</li>
                    ))}
                  </ul>
                </div>
              )}

              <div className="grid gap-3 sm:grid-cols-2">
                <div className="rounded-xl border border-border p-3">
                  <div className="font-semibold text-ink">Financial &amp; Policy Impact</div>
                  <ul className="mt-1.5 space-y-1 text-muted">
                    <li>Scenario: <strong className="text-ink">{scenarioId} (rev {scenarioRevision})</strong></li>
                    <li>Screening: <strong className="text-ink">{scenarioResult?.screening ?? 'CONDITIONAL'}</strong></li>
                    <li>Upfront equity: <strong className="text-ink">RM {(scenarioResult?.upfrontRm.value ?? 120000).toLocaleString('en-MY')}</strong></li>
                    <li>Policies: <strong className="text-ink">{policyVersionIds.join(', ') || 'POL-ATAP-2026-01'}</strong></li>
                  </ul>
                </div>
                <div className="rounded-xl border border-border p-3">
                  <div className="font-semibold text-ink">Alternative: Do Nothing Baseline</div>
                  <p className="mt-1.5 text-muted">
                    Retain 100% grid electricity supply at baseline tariff (~RM 600,000/yr) with RM 0 upfront outlay, 0% on-site renewable share, and no landlord or loan obligation.
                  </p>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <Button variant="primary" size="sm" icon={<CheckCircle2 size={14} />} disabled={!canApprove} onClick={() => setApprovalOpen(true)}>
                  Open version-bound Approval Dialog
                </Button>
                <Button
                  variant="secondary"
                  size="sm"
                  disabled={!canMutate}
                  onClick={() => {
                    emit({
                      type: 'ASSESSMENT_INPUT_CHANGED',
                      projectId,
                      field: 'roofUsableAreaM2',
                      revision: scenarioRevision + 1,
                    });
                    setFeedback({
                      tone: 'info',
                      text: 'Simulated material input edit (ASSESSMENT_INPUT_CHANGED). Prior draft approvals are now marked stale.',
                    });
                  }}
                >
                  Simulate material edit (invalidates draft approval)
                </Button>
              </div>

              {approvals.length > 0 && (
                <div className="space-y-2">
                  <h4 className="font-semibold text-ink">Recorded Internal Decisions</h4>
                  {approvals.map((a) => (
                    <div key={a.id} className="rounded-lg border border-border p-3 space-y-1">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="font-medium text-ink">{a.snapshotId} · {a.scenarioId} rev {a.scenarioRevision}</span>
                        <div className="flex items-center gap-1.5">
                          <Badge tone={a.decision === 'APPROVED_DEMO' ? 'success' : a.decision === 'REJECTED_DEMO' ? 'danger' : 'warning'}>
                            {a.decision}
                          </Badge>
                          {a.isStale && <Badge tone="warning">STALE</Badge>}
                        </div>
                      </div>
                      <p className="text-muted"><strong>{a.reviewerRole}:</strong> {a.reason}</p>
                      {a.staleReason && <p className="text-[11px] text-warning">{a.staleReason}</p>}
                    </div>
                  ))}
                </div>
              )}

              <ApprovalDialog
                open={approvalOpen}
                onClose={() => setApprovalOpen(false)}
                scenarioId={scenarioId}
                scenarioRevision={scenarioRevision}
                calculationVersion={calculationVersion}
                policyVersionIds={policyVersionIds}
                reviewerRole={role}
                assumptions={[
                  `Snapshot bound: ${selectedSnapshotId}`,
                  `Capacity: ${scenarioResult?.capacityKwp.value ?? 200} kWp DC`,
                  `Upfront equity: RM ${(scenarioResult?.upfrontRm.value ?? 120000).toLocaleString('en-MY')}`,
                  `Policies: ${policyVersionIds.join(', ') || 'POL-ATAP-2026-01'}`,
                ]}
                risksAndBlockers={openBlockers.map((b) => `${b.id} (${b.category}): ${b.requiredEvidence.join('; ')}`)}
                doNothingBaselineSummary="Maintain current TNB supply with RM 0 solar CAPEX, 0% on-site solar share, and no landlord/financing commitments."
                diff={approvalDiff}
                onSubmitDecision={(decision, reason) => {
                  onRecordInternalApproval(decision, reason, selectedSnapshotId);
                  setFeedback({ tone: 'success', text: `Recorded internal decision ${decision} for ${selectedSnapshotId}.` });
                }}
              />
            </div>
          )}

          {/* 2. PROPERTY CONSENT (FR-069, FR-070) */}
          {workstream.id === 'PROPERTY_CONSENT' && (
            <div className="space-y-4">
              {landlordProposal ? (
                <>
                  <div className="rounded-xl border border-warning/40 bg-warning-soft p-3.5 space-y-1.5">
                    <div className="flex items-center justify-between">
                      <span className="font-semibold text-warning">
                        Lease / PPA Term Mismatch Highlight ({landlordProposal.id})
                      </span>
                      <Badge tone="warning">{landlordProposal.termGapYears}-year gap</Badge>
                    </div>
                    <p className="text-ink">
                      Current lease expires <strong>{landlordProposal.leaseEnd}</strong> ({landlordProposal.leaseYearsFrom2027} yrs from 2027), whereas the 10-year PPA term runs to <strong>{landlordProposal.ppaTermEnd}</strong>. Written renewal, buyout, or end-of-lease removal terms are required before commitment.
                    </p>
                  </div>

                  {/* Strict Field Minimisation Preview */}
                  <div className="grid gap-3 sm:grid-cols-2">
                    <div className="rounded-xl border border-border p-3">
                      <div className="font-semibold text-success">Shared with Landlord</div>
                      <ul className="mt-1.5 list-disc pl-4 space-y-1 text-ink">
                        {landlordProposal.shareFields.map((f) => (
                          <li key={f}>{f}</li>
                        ))}
                      </ul>
                    </div>
                    <div className="rounded-xl border border-border bg-surface-sunken/60 p-3">
                      <div className="flex items-center gap-1 font-semibold text-ink">
                        <Lock size={12} /> Strictly Excluded (Redacted)
                      </div>
                      <ul className="mt-1.5 list-disc pl-4 space-y-1 text-muted">
                        {landlordProposal.excludeFields.map((f) => (
                          <li key={f}>{f}</li>
                        ))}
                        <li>availableCashRm (never shared)</li>
                      </ul>
                    </div>
                  </div>

                  {/* TENANT_NO_DIRECT_ACCOUNT -> GET Greenpath fallback */}
                  <div className="rounded-xl border border-border p-3.5 space-y-2">
                    <label className="flex cursor-pointer items-center justify-between gap-2 font-medium text-ink">
                      <span>Simulate TENANT_NO_DIRECT_ACCOUNT (multi-tenant / landlord-held TNB meter)</span>
                      <input
                        type="checkbox"
                        checked={noDirectAccountDemo}
                        onChange={(e) => setNoDirectAccountDemo(e.target.checked)}
                      />
                    </label>
                    {noDirectAccountDemo && (
                      <div className="rounded-lg border border-info/40 bg-info-soft p-2.5 text-info">
                        <strong>Fallback pathway triggered:</strong> Without a direct TNB account, on-site ATAP/SELCO is blocked. Consider <strong>GET Greenpath (Green Electricity Tariff)</strong> contractual renewable procurement while negotiating landlord sub-metering or rooftop consent.
                      </div>
                    )}
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <Button variant="primary" size="sm" icon={<Share2 size={14} />} disabled={!canMutate} onClick={() => setShareOpen(true)}>
                      Create revocable landlord share link
                    </Button>
                  </div>

                  {/* Active & Revocable Landlord Share Links */}
                  <div className="space-y-2">
                    <h4 className="font-semibold text-ink">Landlord Scoped Share Links (/shared/:shareId)</h4>
                    {landlordGrants.map((g) => (
                      <div key={g.id} className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border p-2.5">
                        <div>
                          <div className="flex flex-wrap items-center gap-1.5">
                            <Link to={g.shareUrl} className="font-mono font-medium text-accent-strong underline">
                              {g.shareUrl}
                            </Link>
                            <Badge tone={g.status === 'ACTIVE_DEMO' ? 'success' : 'danger'}>{g.status}</Badge>
                          </div>
                          <div className="text-[11px] text-muted">
                            {g.recipientLabel} · Excluded: {g.excludedFields.join(', ')}
                          </div>
                        </div>
                        <div className="flex items-center gap-1.5">
                          <Link
                            to={g.shareUrl}
                            className="rounded-md border border-border-strong px-2 py-1 text-[11px] font-medium text-ink hover:bg-surface-sunken"
                          >
                            Open stakeholder view
                          </Link>
                          {g.status === 'ACTIVE_DEMO' && (
                            <Button size="sm" variant="danger" icon={<XCircle size={12} />} disabled={!canMutate} onClick={() => onRevokeShareGrant(g.id)}>
                              Revoke
                            </Button>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>

                  <ConfirmShareDialog
                    open={shareOpen}
                    onClose={() => setShareOpen(false)}
                    defaultRecipientRole="LANDLORD"
                    defaultRecipientLabel="Demo Property Landlord (fictional)"
                    defaultPurpose="Review rooftop installation zones, responsibilities and 5-year lease/PPA gap"
                    availableFields={LANDLORD_SHARE_FIELDS}
                    defaultIncluded={['siteSchematic', 'capacity', 'proposalDates', 'responsibilities', 'leaseGapTerms']}
                    onConfirmShare={(payload) => {
                      const grant = onCreateShareGrant(payload, 'LANDLORD');
                      setFeedback({ tone: 'success', text: `Created revocable landlord link ${grant.shareUrl}.` });
                    }}
                  />
                </>
              ) : (
                <p className="text-muted">No landlord proposal required for this project (owned site or future development).</p>
              )}
            </div>
          )}

          {/* 3. SITE INSPECTION */}
          {workstream.id === 'SITE_INSPECTION' && (
            <div className="space-y-4">
              <SimulationBanner kind="conditional">
                <strong>Linked to blocker BL-SITE:</strong> Physical structural roof load, waterproofing, and single-line electrical verification must be completed before installation commitment.
              </SimulationBanner>
              <div className="rounded-xl border border-border p-3.5 space-y-2">
                <div className="font-semibold text-ink">Inspection Progression: Request → Scheduled → Pass / Conditional / Fail</div>
                <p className="text-muted">Current state: <strong className="text-ink">{workstream.status}</strong></p>
                <div className="flex flex-wrap gap-2 pt-1">
                  {workstream.status === 'NOT_STARTED' && (
                    <Button size="sm" variant="primary" disabled={!canMutate} onClick={() => runTransition('PENDING', { note: 'Site inspection requested from EPC engineer.' })}>
                      1. Request site inspection
                    </Button>
                  )}
                  {workstream.status === 'PENDING' && (
                    <Button size="sm" variant="primary" disabled={!canMutate} onClick={() => runTransition('SCHEDULED', { note: 'Structural & electrical inspection scheduled (demo).' })}>
                      2. Mark scheduled
                    </Button>
                  )}
                  {(workstream.status === 'SCHEDULED' || workstream.status === 'CONDITIONAL') && (
                    <>
                      <Button
                        size="sm"
                        variant="primary"
                        disabled={!canMutate}
                        onClick={() =>
                          runTransition('COMPLETED_DEMO', {
                            hasExternalProof: true,
                            note: 'PE structural & electrical inspection PASSED (demo report attached).',
                          })
                        }
                      >
                        3a. Record PASS (with proof)
                      </Button>
                      <Button
                        size="sm"
                        variant="secondary"
                        disabled={!canMutate}
                        onClick={() =>
                          runTransition('CONDITIONAL', {
                            note: 'Conditional pass: minor purlin reinforcement required on Zone B.',
                          })
                        }
                      >
                        3b. Record CONDITIONAL
                      </Button>
                      <Button
                        size="sm"
                        variant="danger"
                        disabled={!canMutate}
                        onClick={() =>
                          runTransition('DECLINED_DEMO', {
                            note: 'Inspection FAILED: roof structure cannot support full 200 kWp load.',
                          })
                        }
                      >
                        3c. Record FAIL
                      </Button>
                    </>
                  )}
                </div>
              </div>
            </div>
          )}

          {/* 4. RFQ BUILDER (FR-071, FR-072) */}
          {workstream.id === 'RFQ' && (
            <div className="space-y-4">
              <SimulationBanner kind="demo">
                <strong>Provider separation (FR-071, FR-072):</strong> Official SEDA Malaysia public directory links are separated from fictional demo installers. Sensitive internal financials (bank statements, raw bills, available cash, competing quotes) are automatically redacted from RFQ packages.
              </SimulationBanner>

              <div className="space-y-3 rounded-xl border border-border p-3.5">
                <label className="block">
                  <span className="font-semibold text-ink">Technical scope</span>
                  <textarea
                    rows={3}
                    value={rfqScope}
                    onChange={(e) => setRfqScope(e.target.value)}
                    className="mt-1 w-full rounded-lg border border-border-strong bg-surface px-3 py-2 text-xs text-ink"
                  />
                </label>
                <label className="block">
                  <span className="font-semibold text-ink">Quote submission deadline</span>
                  <input
                    type="date"
                    value={rfqDeadline}
                    onChange={(e) => setRfqDeadline(e.target.value)}
                    className="mt-1 rounded-lg border border-border-strong bg-surface px-3 py-1.5 text-xs text-ink"
                  />
                </label>
              </div>

              {/* Provider directory */}
              <div className="space-y-2">
                <h4 className="font-semibold text-ink">Provider Directory (Verified Public Reference vs Fictional Demo)</h4>
                {providers.map((p) => {
                  const isDemo = p.kind === 'FICTIONAL_DEMO';
                  const checked = rfqSelectedProviders.includes(p.id);
                  return (
                    <div key={p.id} className="rounded-lg border border-border p-3 space-y-1">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex items-center gap-2">
                          {isDemo && (
                            <input
                              type="checkbox"
                              checked={checked}
                              onChange={() =>
                                setRfqSelectedProviders((prev) =>
                                  prev.includes(p.id) ? prev.filter((id) => id !== p.id) : [...prev, p.id],
                                )
                              }
                            />
                          )}
                          <span className="font-semibold text-ink">{p.name}</span>
                        </div>
                        <Badge tone={isDemo ? 'sim' : 'success'}>
                          {isDemo ? 'Fictional demo installer' : 'Verified public directory'}
                        </Badge>
                      </div>
                      <p className="text-muted">{p.scope}</p>
                      <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-subtle">
                        <span>{p.directorySource} · {p.sourceDate}</span>
                        {p.sourceUrl && (
                          <a href={p.sourceUrl} target="_blank" rel="noreferrer noopener" className="inline-flex items-center gap-1 text-accent-strong underline">
                            Open SEDA directory <ExternalLink size={11} />
                          </a>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>

              {/* Redaction Preview */}
              <div className="rounded-lg border border-border bg-surface-sunken/60 p-3">
                <div className="font-semibold text-ink">RFQ Redaction Preview</div>
                <p className="mt-1 text-muted">
                  <strong>Included:</strong> technicalScope, siteSummary, capacityRange, expectedGeneration, warrantyRequirements.
                </p>
                <p className="mt-0.5 text-muted">
                  <strong>Redacted:</strong> bankStatements, rawBills, availableCashRm, competingQuotes.
                </p>
              </div>

              <div className="flex flex-wrap gap-2">
                <Button
                  size="sm"
                  variant="secondary"
                  icon={<Download size={13} />}
                  disabled={!canMutate}
                  onClick={() => {
                    const updatedDraft = rfqDraft
                      ? {
                          ...rfqDraft,
                          technicalScope: rfqScope,
                          quoteDeadline: rfqDeadline,
                          selectedProviderIds: rfqSelectedProviders,
                          status: 'EXPORTED_DEMO' as const,
                          deliveryMode: 'DOWNLOAD' as const,
                        }
                      : null;
                    if (updatedDraft) {
                      onSaveRfqDraft(updatedDraft);
                    }
                    const pack = buildReportRecord({
                      templateId: 'RFQ',
                      projectId,
                      projectLabel: projectId,
                      scenarioResult,
                      scenarioStatus: 'DRAFT',
                      policyVersionIds,
                      recipientRole: 'PROVIDER',
                      purpose: 'Comparable redacted solar RFQ pack (internal bank statements & bills excluded).',
                      rfqDraft: updatedDraft,
                    });
                    const filename = `${projectId.toLowerCase()}-rfq-rev${scenarioRevision}.html`;
                    downloadHtml(filename, pack.htmlPreview);
                    setFeedback({ tone: 'success', text: `RFQ scope saved as EXPORTED_DEMO and downloaded ${filename}.` });
                  }}
                >
                  Save &amp; Download RFQ pack
                </Button>
                <Button
                  size="sm"
                  variant="primary"
                  icon={<Send size={13} />}
                  disabled={!canMutate}
                  onClick={() => {
                    if (rfqDraft) {
                      onSaveRfqDraft({
                        ...rfqDraft,
                        technicalScope: rfqScope,
                        quoteDeadline: rfqDeadline,
                        selectedProviderIds: rfqSelectedProviders,
                        status: 'SHARED_DEMO',
                        deliveryMode: 'SIMULATED_HANDOFF',
                        sentAt: new Date().toISOString(),
                      });
                    }
                    const grant = onCreateShareGrant(
                      {
                        recipientRole: 'PROVIDER',
                        recipientLabel: 'Selected Demo EPC Providers (fictional)',
                        purpose: 'Solicit comparable 200 kWp turnkey solar quotes',
                        expiresInDays: 30,
                        includedFields: ['technicalScope', 'siteSummary', 'capacityRange', 'expectedGeneration', 'warrantyRequirements'],
                        excludedFields: ['bankStatements', 'rawBills', 'availableCashRm', 'competingQuotes'],
                        staticExportDisclaimerAccepted: true,
                      },
                      'RFQ',
                    );
                    runTransition('IN_PROGRESS', { note: `RFQ shared via simulated handoff (${grant.shareUrl}).` });
                  }}
                >
                  Simulated handoff to selected demo providers
                </Button>
              </div>
            </div>
          )}

          {/* 5. FINANCING SUMMARY */}
          {workstream.id === 'FINANCING' && (
            <div className="space-y-4">
              <div className="rounded-xl border border-border p-4 space-y-2">
                <div className="flex items-center justify-between">
                  <span className="font-semibold text-ink">
                    Financing Execution ({financeApplication?.id ?? 'FIN-A'})
                  </span>
                  <Badge tone="info">{financeApplication?.state ?? 'MISSING_DOCUMENTS'}</Badge>
                </div>
                {financeApplication ? (
                  <div className="grid gap-2 pt-1 sm:grid-cols-2 text-muted">
                    <div>Requested loan: <strong className="text-ink">RM {financeApplication.requestedRm.toLocaleString('en-MY')}</strong></div>
                    <div>Equity outlay: <strong className="text-ink">RM {financeApplication.equityRm.toLocaleString('en-MY')}</strong></div>
                    <div>Checklist received: <strong className="text-ink">{financeApplication.documents.filter((d) => d.state !== 'MISSING').length} / {financeApplication.documents.length}</strong></div>
                    <div>Disbursement: <strong className="text-ink">{financeApplication.disbursementStatus}</strong></div>
                  </div>
                ) : (
                  <p className="text-muted">No financing application loaded for this project.</p>
                )}
                <div className="pt-2">
                  <ButtonLink to={`/app/projects/${projectId}/finance`} variant="primary" size="sm" icon={<ArrowUpRight size={14} />}>
                    Open Finance Hub (Quotes, Bank Pack &amp; 12-State Loan Workflow)
                  </ButtonLink>
                </div>
              </div>
            </div>
          )}

          {/* 6. REGULATORY */}
          {workstream.id === 'REGULATORY' && (
            <div className="space-y-4">
              <SimulationBanner kind="warning">
                <strong>External authority evidence required:</strong> SEDA Solar ATAP, Suruhanjaya Tenaga (ST) SELCO, and TNB technical study approvals are external regulatory decisions. No export permission is assumed until external proof is recorded.
              </SimulationBanner>
              <div className="rounded-xl border border-border p-3.5 space-y-3">
                <ul className="list-disc pl-4 space-y-1 text-ink">
                  <li>SEDA Solar ATAP quota / programme screening check</li>
                  <li>Suruhanjaya Tenaga (ST) SELCO / licensing check</li>
                  <li>TNB technical study &amp; bidirectional meter application</li>
                </ul>
                <label className="block">
                  <span className="font-semibold text-ink">External regulatory approval reference ID</span>
                  <input
                    type="text"
                    value={regProofRef}
                    onChange={(e) => setRegProofRef(e.target.value)}
                    className="mt-1 w-full rounded-lg border border-border-strong bg-surface px-3 py-1.5 text-xs text-ink"
                  />
                </label>
                <div className="flex flex-wrap gap-2">
                  {workstream.status === 'NOT_STARTED' && (
                    <Button size="sm" variant="secondary" disabled={!canMutate} onClick={() => runTransition('PENDING', { note: 'Regulatory submission drafted.' })}>
                      Start regulatory filing (demo)
                    </Button>
                  )}
                  <Button
                    size="sm"
                    variant="primary"
                    icon={<FileCheck2 size={14} />}
                    disabled={!canMutate || !regProofRef.trim()}
                    onClick={() =>
                      runTransition('APPROVED_DEMO', {
                        hasExternalProof: true,
                        note: `Recorded external regulatory reference ${regProofRef.trim()} (demo).`,
                      })
                    }
                  >
                    Record external approval evidence
                  </Button>
                </div>
              </div>
            </div>
          )}

          {/* 7. CONTRACT (FR-078) */}
          {workstream.id === 'CONTRACT' && (
            <div className="space-y-4">
              <SimulationBanner kind="warning">
                <strong>Not an e-signature service (FR-078):</strong> MaiCoalJiakSun does not execute binding legal contracts or electronic signatures. Upload or record an external signed-contract evidence reference once executed offline.
              </SimulationBanner>
              <div className="rounded-xl border border-border p-3.5 space-y-3">
                <div className="font-semibold text-ink">Commercial Terms Summary</div>
                <p className="text-muted">
                  Turnkey EPC contract for {scenarioResult?.capacityKwp.value ?? 200} kWp DC rooftop PV system under {scenarioId}. Performance warranty, O&amp;M scope, and lease-end restoration clauses must match approved scenario version.
                </p>
                <label className="block">
                  <span className="font-semibold text-ink">Signed contract evidence reference</span>
                  <input
                    type="text"
                    value={contractRef}
                    onChange={(e) => setContractRef(e.target.value)}
                    className="mt-1 w-full rounded-lg border border-border-strong bg-surface px-3 py-1.5 text-xs text-ink"
                  />
                </label>
                <div className="flex flex-wrap gap-2">
                  {workstream.status === 'NOT_STARTED' && (
                    <Button size="sm" variant="secondary" disabled={!canMutate} onClick={() => runTransition('DRAFT', { note: 'Commercial contract draft under legal review.' })}>
                      Move to Draft
                    </Button>
                  )}
                  {workstream.status === 'DRAFT' && (
                    <Button size="sm" variant="secondary" disabled={!canMutate} onClick={() => runTransition('PENDING', { note: 'Awaiting offline wet/external signature.' })}>
                      Move to Pending signature
                    </Button>
                  )}
                  <Button
                    size="sm"
                    variant="primary"
                    icon={<FileSignature size={14} />}
                    disabled={!canMutate || !contractRef.trim() || workstream.status === 'NOT_STARTED' || workstream.status === 'DRAFT'}
                    onClick={() =>
                      runTransition('APPROVED_DEMO', {
                        hasExternalProof: true,
                        note: `Offline signed contract evidence recorded: ${contractRef.trim()} (not an e-signature).`,
                      })
                    }
                  >
                    Record evidenced contract signature
                  </Button>
                </div>
              </div>
            </div>
          )}

          {/* 8. INSTALLATION & COMMISSIONING (FR-079) */}
          {workstream.id === 'INSTALLATION' && (
            <div className="space-y-4">
              <SimulationBanner kind="demo">
                <strong>Commissioning proof required (FR-079):</strong> Recording installed kWp, commissioning date, inverter serial, and meter proof marks this asset as <strong>SIMULATED_INSTALLED</strong> without fabricating live telemetry.
              </SimulationBanner>
              <div className="grid gap-3 rounded-xl border border-border p-3.5 sm:grid-cols-2">
                <label className="block">
                  <span className="font-medium text-ink">Commissioned capacity (kWp DC)</span>
                  <input
                    type="number"
                    value={installKwp}
                    onChange={(e) => setInstallKwp(e.target.value)}
                    className="mt-1 w-full rounded-lg border border-border-strong bg-surface px-2.5 py-1.5 text-xs text-ink"
                  />
                </label>
                <label className="block">
                  <span className="font-medium text-ink">Commissioning date</span>
                  <input
                    type="date"
                    value={installDate}
                    onChange={(e) => setInstallDate(e.target.value)}
                    className="mt-1 w-full rounded-lg border border-border-strong bg-surface px-2.5 py-1.5 text-xs text-ink"
                  />
                </label>
                <label className="block">
                  <span className="font-medium text-ink">Inverter serial / model proof</span>
                  <input
                    type="text"
                    value={inverterSerial}
                    onChange={(e) => setInverterSerial(e.target.value)}
                    className="mt-1 w-full rounded-lg border border-border-strong bg-surface px-2.5 py-1.5 text-xs text-ink"
                  />
                </label>
                <label className="block">
                  <span className="font-medium text-ink">Metering / export proof ref</span>
                  <input
                    type="text"
                    value={meterProofRef}
                    onChange={(e) => setMeterProofRef(e.target.value)}
                    className="mt-1 w-full rounded-lg border border-border-strong bg-surface px-2.5 py-1.5 text-xs text-ink"
                  />
                </label>
              </div>
              <div className="flex flex-wrap gap-2">
                {workstream.status === 'NOT_STARTED' && (
                  <Button size="sm" variant="secondary" icon={<Wrench size={13} />} disabled={!canMutate} onClick={() => runTransition('IN_PROGRESS', { note: 'Installation underway on factory roof (demo).' })}>
                    Mark installation underway
                  </Button>
                )}
                {workstream.status === 'IN_PROGRESS' && (
                  <Button
                    size="sm"
                    variant="primary"
                    icon={<CheckCircle2 size={14} />}
                    disabled={!canMutate || !installKwp || !inverterSerial.trim() || !meterProofRef.trim()}
                    onClick={() =>
                      runTransition('COMPLETED_DEMO', {
                        hasExternalProof: true,
                        note: `SIMULATED_INSTALLED: ${installKwp} kWp commissioned ${installDate}, inverter ${inverterSerial}, meter ${meterProofRef}.`,
                      })
                    }
                  >
                    Record commissioning proof (SIMULATED_INSTALLED)
                  </Button>
                )}
              </div>
            </div>
          )}

          {/* 9. VERIFICATION (Bridge to Energy Monitor) */}
          {workstream.id === 'VERIFICATION' && (
            <div className="space-y-4">
              <div className="rounded-xl border border-border p-4 space-y-2.5">
                <div className="font-semibold text-ink">Post-Installation Verification &amp; Energy Monitor Bridge</div>
                <p className="text-muted">
                  Once commissioning proof is recorded, import actual monthly bills or inverter CSV readings in Energy Monitor to compare performance against the immutable approved baseline snapshot.
                </p>
                <ButtonLink to={`/app/projects/${projectId}/monitor`} variant="primary" size="sm" icon={<ArrowUpRight size={14} />}>
                  Open Energy Monitor
                </ButtonLink>
              </div>
            </div>
          )}
        </div>
      </aside>
    </div>
  );
}
