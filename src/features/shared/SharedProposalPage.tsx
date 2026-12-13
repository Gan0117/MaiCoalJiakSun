/**
 * Scoped Stakeholder Proposal & Review Page (§6.12, FR-070, FR-097–099).
 * - Route: /shared/:shareId
 * - Enforces ShareGrant validity, expiry, live revocation (FR-098), and strict field redaction
 * - Tailored response forms for:
 *   * LANDLORD: GRANTED_DEMO / CHANGES_REQUESTED_DEMO / DECLINED_DEMO bound to exact scenario version
 *   * PROVIDER: Redacted RFQ view & indicative quote submission
 *   * FINANCE: Consented Bank Pack & indicative offer / decline
 *   * APPROVER: Version-bound internal review
 */
import { useEffect, useState } from 'react';
import { useParams } from 'react-router-dom';
import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  Lock,
  Send,
  ShieldAlert,
  ShieldOff,
  XCircle,
} from 'lucide-react';
import type { ApprovalDecision, LandlordConsentStatus } from '@/contracts/p04';
import { useSnapshots } from '@/features/studio/snapshots';
import { useP04Sharing } from '@/stores/p04Sharing';
import { useP04Adoption } from '@/stores/p04Adoption';
import { Page } from '@/components/layout/Page';
import { Badge } from '@/components/ui/Badge';
import { Button, ButtonLink } from '@/components/ui/Button';
import { EmptyState, LoadingBlock } from '@/components/feedback/States';
import { SimulationBanner } from '@/components/evidence/SimulationBanner';

const PRIVATE_SENSITIVE_KEYS = new Set([
  'bankStatements',
  'rawBills',
  'availableCashRm',
  'accountNumber',
  'competingQuotes',
]);

export default function SharedProposalPage() {
  const { shareId } = useParams();
  const grant = useP04Sharing((s) => (shareId ? s.grants.find((g) => g.id === shareId) : undefined));
  const loadProjectAdoption = useP04Adoption((s) => s.loadProjectAdoption);
  const slice = useP04Adoption((s) => (grant ? s.byProject[grant.projectId] : undefined));
  const loading = useP04Adoption((s) => s.loading);
  const respondToLandlordProposal = useP04Adoption((s) => s.respondToLandlordProposal);
  const addQuote = useP04Adoption((s) => s.addQuote);
  const transitionLoan = useP04Adoption((s) => s.transitionLoan);
  const recordInternalApproval = useP04Adoption((s) => s.recordInternalApproval);

  const [responderName, setResponderName] = useState('');
  const [note, setNote] = useState('');
  const [submittedMessage, setSubmittedMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  // Provider indicative quote fields
  const [providerCapex, setProviderCapex] = useState('615000');
  const [providerOm, setProviderOm] = useState('5500');
  const [providerValidity, setProviderValidity] = useState('2027-02-15');

  useEffect(() => {
    if (grant && !slice?.loaded) {
      void loadProjectAdoption(grant.projectId);
    }
  }, [grant, slice?.loaded, loadProjectAdoption]);

  // 1. Not found
  if (!shareId || !grant) {
    return (
      <Page title="Scoped Share Link">
        <EmptyState
          icon={<ShieldAlert size={28} />}
          title="Share link not found"
          body="This prototype share link does not exist in the current session or has been reset."
          action={
            <ButtonLink to="/app/adoption" variant="primary" size="sm">
              Return to Adoption Workspace
            </ButtonLink>
          }
        />
      </Page>
    );
  }

  // 2. Live revocation enforcement (FR-098)
  if (grant.status === 'REVOKED') {
    return (
      <Page title="Access Revoked">
        <EmptyState
          icon={<ShieldOff size={28} />}
          title="Access Revoked"
          body={`Share grant ${grant.id} for ${grant.recipientLabel} was revoked${grant.revokedAt ? ` on ${grant.revokedAt.slice(0, 10)}` : ''}. Future prototype link access is closed. Static files previously downloaded by the recipient cannot be recalled.`}
          action={
            <ButtonLink to="/app/adoption" variant="secondary" size="sm">
              Back to Adoption Workspace
            </ButtonLink>
          }
        />
      </Page>
    );
  }

  // 3. Expiry enforcement
  const isExpired = grant.status === 'EXPIRED' || new Date(grant.expiresAt).getTime() < Date.now();
  if (isExpired) {
    return (
      <Page title="Share Link Expired">
        <EmptyState
          icon={<Clock size={28} />}
          title="Share Link Expired"
          body={`Share grant ${grant.id} expired on ${grant.expiresAt.slice(0, 10)}. Ask the business owner to issue a new scoped share grant.`}
          action={
            <ButtonLink to="/app/adoption" variant="secondary" size="sm">
              Back to Adoption Workspace
            </ButtonLink>
          }
        />
      </Page>
    );
  }

  const isFieldIncluded = (key: string) =>
    grant.includedFields.includes(key) && !grant.excludedFields.includes(key);

  const landlordProposal = slice?.landlordProposal;
  const rfqDraft = slice?.rfqDraft;
  const financeApp = slice?.financeApplication;

  const isLandlordStale = Boolean(
    landlordProposal &&
      (landlordProposal.invalidatedByChange ||
        landlordProposal.scenarioRevision !== grant.scenarioRevision),
  );

  const isApproverStale = Boolean(
    slice?.staleNotice ||
      slice?.approvals.some(
        (a) => a.scenarioId === grant.scenarioId && a.scenarioRevision > grant.scenarioRevision,
      ),
  );

  const handleLandlordDecision = (status: LandlordConsentStatus) => {
    setError(null);
    setSubmittedMessage(null);
    if (!landlordProposal) {
      setError(`No landlord proposal is attached to project ${grant.projectId}; response was not saved.`);
      return;
    }
    if (status === 'GRANTED_DEMO' && isLandlordStale) {
      setError(
        `This share link is bound to revision ${grant.scenarioRevision}, which is stale or invalidated by a scenario change. Request an updated proposal before granting consent.`,
      );
      return;
    }
    const actor = responderName.trim() || grant.recipientLabel;
    const res = respondToLandlordProposal(grant.projectId, status, {
      actorRole: 'LANDLORD',
      actorName: actor,
      note: note.trim() || `Landlord responded ${status} on ${grant.scenarioId} rev ${grant.scenarioRevision}.`,
      expectedRevision: grant.scenarioRevision,
    });
    if (!res.ok) {
      setError(res.error ?? 'Could not record landlord response.');
      return;
    }
    setSubmittedMessage(
      status === 'DECLINED_DEMO'
        ? `Recorded DECLINED_DEMO for ${grant.scenarioId} rev ${grant.scenarioRevision}. The property consent blocker remains OPEN until resolved or an alternative pathway is selected.`
        : `Recorded landlord response ${status} bound to ${grant.scenarioId} rev ${grant.scenarioRevision}.`,
    );
  };

  const handleProviderSubmit = () => {
    setError(null);
    setSubmittedMessage(null);
    const capex = Number(providerCapex);
    const trimmedOm = providerOm.trim();
    const parsedOm = trimmedOm === '' ? null : Number(trimmedOm);
    if (!Number.isFinite(capex) || capex <= 0) {
      setError('Enter a valid indicative CAPEX in RM.');
      return;
    }
    if (parsedOm !== null && (!Number.isFinite(parsedOm) || parsedOm < 0)) {
      setError('Enter a valid non-negative annual O&M amount in RM, or leave blank if excluded.');
      return;
    }
    const providerName = responderName.trim() || grant.recipientLabel;
    const annualOm = parsedOm;
    const capacityKwp = rfqDraft?.capacityRangeKwp ? Math.round((rfqDraft.capacityRangeKwp[0] + rfqDraft.capacityRangeKwp[1]) / 2) : 200;
    const quoteId = `QUOTE-SHARE-${Date.now().toString(36).toUpperCase()}`;
    addQuote(
      grant.projectId,
      {
        id: quoteId,
        provider: `${providerName} (fictional)`,
        isDemoProvider: true,
        capacityKwp,
        equipment: 'Submitted via scoped RFQ portal (indicative)',
        capexRm: capex,
        taxesRm: null,
        includedOmYears: 0,
        annualOmAfterIncludedRm: annualOm,
        workmanshipYears: 5,
        performanceWarrantyYears: 25,
        paymentSchedule: 'Milestone-based (indicative)',
        exclusions: [],
        estimatedYieldKwhPerYr: capacityKwp * 1350,
        contractDurationYears: 10,
        expiryDate: providerValidity,
        modelType: 'CAPEX',
        status: annualOm === null ? 'MISSING_SCOPE' : 'INDICATIVE',
        tenYearNominalCapexPlusOmRm: annualOm !== null ? capex + annualOm * 10 : null,
        excerpt: note.trim() || `Submitted via share grant ${grant.id}`,
        evidence: {
          id: `EV-${quoteId}`,
          quality: 'ASSUMED',
          origin: 'DEMO',
          sourceLabel: `Scoped RFQ share grant ${grant.id}`,
          observedAt: new Date().toISOString(),
        },
      },
      'PROVIDER',
    );
    setSubmittedMessage(
      `Indicative quote ${quoteId} saved to ${grant.projectId} Quotation Comparison (DEMO) by ${providerName}: RM ${Math.round(capex).toLocaleString('en-MY')} CAPEX, RM ${annualOm != null ? Math.round(annualOm).toLocaleString('en-MY') : 'N/A'}/yr O&M, valid until ${providerValidity}.`,
    );
  };

  const handleFinanceDecision = (decision: 'INDICATIVE_OFFER_DEMO' | 'DECLINED_DEMO') => {
    setError(null);
    setSubmittedMessage(null);
    const actor = responderName.trim() || grant.recipientLabel;
    const res = transitionLoan(grant.projectId, decision, {
      actor: 'FINANCE',
      actorName: actor,
      declineReason:
        decision === 'DECLINED_DEMO'
          ? note.trim() || 'Declined via scoped lender review (demo).'
          : undefined,
    });
    if (!res.ok) {
      setError(res.error ?? `Cannot record ${decision} while loan workflow is in ${financeApp?.state ?? 'current'} state.`);
      return;
    }
    setSubmittedMessage(
      decision === 'DECLINED_DEMO'
        ? 'Recorded DECLINED_DEMO (FINANCE_DECLINED emitted). Blocker BL-LOAN remains OPEN.'
        : 'Recorded non-binding INDICATIVE_OFFER_DEMO. External approval evidence and business acceptance remain separate steps.',
    );
  };

  const handleApproverDecision = (decision: ApprovalDecision) => {
    setError(null);
    setSubmittedMessage(null);
    if (decision === 'APPROVED_DEMO' && isApproverStale) {
      setError(
        `Scenario ${grant.scenarioId} revision ${grant.scenarioRevision} is stale due to a newer revision or policy update. Refresh the proposal before approving.`,
      );
      return;
    }
    if (!note.trim()) {
      setError('Please enter a decision rationale before recording your review.');
      return;
    }
    const matchedSnap = useSnapshots
      .getState()
      .snapshots.filter((s) => s.projectId === grant.projectId && s.scenarioId === grant.scenarioId && s.revision === grant.scenarioRevision)
      .slice(-1)[0];
    const openBlockers = (slice?.lastBlockers ?? [])
      .filter((b) => b.status !== 'RESOLVED')
      .map((b) => b.id);
    recordInternalApproval(grant.projectId, {
      scenarioId: grant.scenarioId,
      scenarioRevision: grant.scenarioRevision,
      snapshotId: matchedSnap?.id ?? `SHARE-${grant.id}`,
      calculationVersion: matchedSnap?.calculationVersion ?? 'ENERPATH-FIXTURE-1.0.0',
      policyVersionIds: matchedSnap?.policyVersionIds ?? ['ATAP-2026', 'TARIFF-2025'],
      decision,
      reviewerRole: 'APPROVER',
      reviewerName: responderName.trim() || grant.recipientLabel,
      reason: note.trim(),
      doNothingBaselineSummary: 'Retain existing grid supply with RM 0 solar commitment.',
      assumptionsSnapshot: [
        `Bound to ${grant.scenarioId} rev ${grant.scenarioRevision}`,
        ...(matchedSnap ? [`Captured snapshot assumptions (${Object.keys(matchedSnap.assumptions).length} parameters)`] : []),
      ],
      remainingBlockers: openBlockers,
    });
    setSubmittedMessage(
      `Recorded version-bound approval decision ${decision} for ${grant.scenarioId} rev ${grant.scenarioRevision}.`,
    );
  };

  return (
    <Page title={`Scoped Proposal · ${grant.recipientRole}`}>
      <div className="mx-auto max-w-4xl space-y-5">
        <SimulationBanner kind="demo">
          <strong>Scoped Stakeholder View (FR-097–099):</strong> Simulated local share link <strong>{grant.id}</strong> bound to <strong>{grant.projectId} · {grant.scenarioId} rev {grant.scenarioRevision}</strong>. Only explicitly permitted fields are rendered below; excluded internal records are redacted.
        </SimulationBanner>

        {/* Consent Receipt Header */}
        <section className="rounded-2xl border border-border bg-surface p-5 space-y-3">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="text-base font-semibold text-ink">{grant.recipientLabel}</h2>
                <Badge tone="info">Role scope: {grant.recipientRole}</Badge>
                <Badge tone="success">{grant.status}</Badge>
              </div>
              <p className="mt-1 text-xs text-muted">
                <strong>Purpose:</strong> {grant.purpose}
              </p>
            </div>
            <div className="text-right text-[11px] text-subtle">
              <div>Receipt: {grant.consentReceipt.id}</div>
              <div>Expires: {grant.expiresAt.slice(0, 10)}</div>
            </div>
          </div>

          {/* Field Minimisation / Redaction Summary */}
          <div className="grid gap-3 pt-1 sm:grid-cols-2 text-xs">
            <div className="rounded-xl border border-border bg-surface-sunken/50 p-3">
              <div className="font-semibold text-success">Permitted Fields Included ({grant.includedFields.length})</div>
              <div className="mt-1.5 flex flex-wrap gap-1.5">
                {grant.includedFields.map((f) => (
                  <Badge key={f} tone={PRIVATE_SENSITIVE_KEYS.has(f) ? 'warning' : 'success'}>
                    {f}
                  </Badge>
                ))}
              </div>
            </div>
            <div className="rounded-xl border border-border bg-surface-sunken/50 p-3">
              <div className="flex items-center gap-1 font-semibold text-ink">
                <Lock size={12} /> Redacted / Excluded Fields ({grant.excludedFields.length})
              </div>
              <div className="mt-1.5 flex flex-wrap gap-1.5">
                {grant.excludedFields.length === 0 ? (
                  <span className="text-muted">None excluded</span>
                ) : (
                  grant.excludedFields.map((f) => (
                    <Badge key={f} tone="neutral" icon={<Lock size={10} />}>
                      {f}
                    </Badge>
                  ))
                )}
              </div>
            </div>
          </div>
        </section>

        {loading && !slice?.loaded ? (
          <LoadingBlock rows={3} label="Loading scoped proposal data" />
        ) : (
          <>
            {/* LANDLORD SCOPED VIEW (FR-070) */}
            {grant.recipientRole === 'LANDLORD' && (
              <section className="rounded-2xl border border-border bg-surface p-5 space-y-4 text-xs">
                <h3 className="text-sm font-semibold text-ink">
                  Property Consent Proposal ({landlordProposal?.id ?? 'LAND-A'})
                </h3>

                <div className="grid gap-3 sm:grid-cols-2">
                  {isFieldIncluded('capacity') && (
                    <div className="rounded-xl border border-border p-3">
                      <div className="font-semibold text-muted">Proposed Equipment &amp; Capacity</div>
                      <p className="mt-1 text-ink">
                        {landlordProposal?.proposedEquipmentSummary ?? '200 kWp DC rooftop PV array + 180 kWac inverter.'}
                      </p>
                    </div>
                  )}
                  {isFieldIncluded('siteSchematic') && (
                    <div className="rounded-xl border border-border p-3">
                      <div className="font-semibold text-muted">Installation Zones</div>
                      <p className="mt-1 text-ink">
                        {landlordProposal?.installationZones ?? 'Usable main factory roof zone (1,800 m²), clear of rooftop plant.'}
                      </p>
                    </div>
                  )}
                  {isFieldIncluded('responsibilities') && (
                    <div className="rounded-xl border border-border p-3 sm:col-span-2">
                      <div className="font-semibold text-muted">Access, Maintenance, Insurance &amp; Restoration</div>
                      <p className="mt-1 text-ink">{landlordProposal?.roofAccessTerms}</p>
                      <p className="mt-1 text-ink">{landlordProposal?.maintenanceAndInsurance}</p>
                      <p className="mt-1 text-muted">{landlordProposal?.expectedDisruptions}</p>
                    </div>
                  )}
                </div>

                {isFieldIncluded('proposalDates') && landlordProposal && (
                  <div className="rounded-xl border border-border p-3 space-y-1">
                    <div className="font-semibold text-muted">Proposal &amp; Lease Dates</div>
                    <p className="text-ink">
                      Lease end: <strong>{landlordProposal.leaseEnd}</strong> · Assumed PPA term end:{' '}
                      <strong>{landlordProposal.ppaTermEnd}</strong>
                    </p>
                  </div>
                )}

                {isFieldIncluded('leaseGapTerms') && landlordProposal && (
                  <div className="rounded-xl border border-warning/40 bg-warning-soft p-3.5 space-y-1">
                    <div className="flex items-center gap-1.5 font-semibold text-warning">
                      <AlertTriangle size={14} />
                      Lease / PPA Term Gap ({landlordProposal.termGapYears} years)
                    </div>
                    <p className="text-ink">
                      {landlordProposal.endOfLeaseRestoration}
                    </p>
                  </div>
                )}

                {isLandlordStale && (
                  <div role="alert" className="rounded-xl border border-warning/50 bg-warning-soft p-3 text-xs text-warning">
                    <strong>Stale proposal notice:</strong> This link is bound to revision {grant.scenarioRevision}, which has been invalidated or superseded by a newer draft. Granting consent is disabled until an updated proposal is shared.
                  </div>
                )}

                {/* Landlord Response Form */}
                <div className="rounded-xl border border-border bg-surface-sunken/40 p-4 space-y-3">
                  <div className="font-semibold text-ink">
                    Record Landlord Response (bound to {grant.scenarioId} rev {grant.scenarioRevision})
                  </div>
                  <div className="grid gap-3 sm:grid-cols-2">
                    <label className="block">
                      <span className="font-medium text-ink">Landlord / Authorised Signatory Name</span>
                      <input
                        type="text"
                        placeholder={grant.recipientLabel}
                        value={responderName}
                        onChange={(e) => setResponderName(e.target.value)}
                        className="mt-1 w-full rounded-lg border border-border-strong bg-surface px-3 py-1.5 text-xs text-ink"
                      />
                    </label>
                    <label className="block">
                      <span className="font-medium text-ink">Conditions / comments</span>
                      <input
                        type="text"
                        placeholder="e.g. Approved subject to lease renewal addendum and PE roof cert"
                        value={note}
                        onChange={(e) => setNote(e.target.value)}
                        className="mt-1 w-full rounded-lg border border-border-strong bg-surface px-3 py-1.5 text-xs text-ink"
                      />
                    </label>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    <Button
                      size="sm"
                      variant="primary"
                      icon={<CheckCircle2 size={14} />}
                      disabled={isLandlordStale || !landlordProposal}
                      onClick={() => handleLandlordDecision('GRANTED_DEMO')}
                    >
                      Grant Consent (GRANTED_DEMO)
                    </Button>
                    <Button size="sm" variant="secondary" onClick={() => handleLandlordDecision('CHANGES_REQUESTED_DEMO')}>
                      Request Changes (CHANGES_REQUESTED_DEMO)
                    </Button>
                    <Button size="sm" variant="danger" icon={<XCircle size={14} />} onClick={() => handleLandlordDecision('DECLINED_DEMO')}>
                      Decline (DECLINED_DEMO — keeps blocker open)
                    </Button>
                  </div>
                </div>
              </section>
            )}

            {/* PROVIDER SCOPED VIEW (RFQ) */}
            {grant.recipientRole === 'PROVIDER' && (
              <section className="rounded-2xl border border-border bg-surface p-5 space-y-4 text-xs">
                <h3 className="text-sm font-semibold text-ink">
                  Scoped RFQ Package ({rfqDraft?.id ?? `RFQ-${grant.projectId}`})
                </h3>
                <div className="grid gap-3 sm:grid-cols-2">
                  {isFieldIncluded('technicalScope') && (
                    <div className="rounded-xl border border-border p-3 sm:col-span-2">
                      <div className="font-semibold text-muted">Technical Scope</div>
                      <p className="mt-1 text-ink">{rfqDraft?.technicalScope ?? '200 kWp DC rooftop PV system.'}</p>
                    </div>
                  )}
                  {isFieldIncluded('siteSummary') && (
                    <div className="rounded-xl border border-border p-3">
                      <div className="font-semibold text-muted">Site Summary</div>
                      <p className="mt-1 text-ink">{rfqDraft?.siteSummary ?? 'Industrial factory roof, Kulai.'}</p>
                    </div>
                  )}
                  {isFieldIncluded('warrantyRequirements') && (
                    <div className="rounded-xl border border-border p-3">
                      <div className="font-semibold text-muted">Required Warranties</div>
                      <p className="mt-1 text-ink">{rfqDraft?.requiredWarranties ?? '5-yr workmanship, 25-yr linear performance.'}</p>
                    </div>
                  )}
                </div>

                {/* Provider Indicative Quote Form */}
                <div className="rounded-xl border border-border bg-surface-sunken/40 p-4 space-y-3">
                  <div className="font-semibold text-ink">Submit Indicative EPC Quotation (DEMO)</div>
                  <div className="grid gap-3 sm:grid-cols-3">
                    <label className="block">
                      <span className="font-medium text-ink">Indicative CAPEX (RM)</span>
                      <input
                        type="number"
                        value={providerCapex}
                        onChange={(e) => setProviderCapex(e.target.value)}
                        className="mt-1 w-full rounded-lg border border-border-strong bg-surface px-3 py-1.5 text-xs text-ink"
                      />
                    </label>
                    <label className="block">
                      <span className="font-medium text-ink">Annual O&amp;M after included yrs (RM/yr)</span>
                      <input
                        type="number"
                        value={providerOm}
                        onChange={(e) => setProviderOm(e.target.value)}
                        className="mt-1 w-full rounded-lg border border-border-strong bg-surface px-3 py-1.5 text-xs text-ink"
                      />
                    </label>
                    <label className="block">
                      <span className="font-medium text-ink">Quote validity date</span>
                      <input
                        type="date"
                        value={providerValidity}
                        onChange={(e) => setProviderValidity(e.target.value)}
                        className="mt-1 w-full rounded-lg border border-border-strong bg-surface px-3 py-1.5 text-xs text-ink"
                      />
                    </label>
                  </div>
                  <Button size="sm" variant="primary" icon={<Send size={13} />} onClick={handleProviderSubmit}>
                    Submit Indicative Quote (DEMO)
                  </Button>
                </div>
              </section>
            )}

            {/* FINANCE PARTNER SCOPED VIEW */}
            {grant.recipientRole === 'FINANCE' && (
              <section className="rounded-2xl border border-border bg-surface p-5 space-y-4 text-xs">
                <h3 className="text-sm font-semibold text-ink">
                  Consented Financing Readiness Pack ({financeApp?.id ?? 'FIN-A'})
                </h3>
                <div className="grid gap-3 sm:grid-cols-2">
                  {isFieldIncluded('projectSummary') && (
                    <div className="rounded-xl border border-border p-3">
                      <div className="font-semibold text-muted">Project &amp; Facility Request</div>
                      <p className="mt-1 text-ink">
                        Scenario: <strong>{grant.scenarioId}</strong> · Requested principal:{' '}
                        <strong>RM {(financeApp?.requestedRm ?? 480000).toLocaleString('en-MY')}</strong> · Equity:{' '}
                        <strong>RM {(financeApp?.equityRm ?? 120000).toLocaleString('en-MY')}</strong>
                      </p>
                    </div>
                  )}
                  {isFieldIncluded('readinessChecklist') && financeApp && (
                    <div className="rounded-xl border border-border p-3">
                      <div className="font-semibold text-muted">Checklist Readiness</div>
                      <p className="mt-1 text-ink">
                        {financeApp.documents.filter((d) => d.state !== 'MISSING').length} / {financeApp.documents.length} documents recorded in demo.
                      </p>
                    </div>
                  )}
                </div>

                {/* Finance Partner Response Form */}
                <div className="rounded-xl border border-border bg-surface-sunken/40 p-4 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="font-semibold text-ink">Record Lender Response (DEMO)</div>
                    {financeApp && (
                      <Badge tone="neutral">Workflow stage: {financeApp.state}</Badge>
                    )}
                  </div>
                  <label className="block">
                    <span className="font-medium text-ink">Credit officer note / indicative conditions</span>
                    <input
                      type="text"
                      value={note}
                      onChange={(e) => setNote(e.target.value)}
                      placeholder="Indicative terms subject to credit committee & landlord consent"
                      className="mt-1 w-full rounded-lg border border-border-strong bg-surface px-3 py-1.5 text-xs text-ink"
                    />
                  </label>
                  <div className="flex flex-wrap gap-2">
                    <Button size="sm" variant="primary" onClick={() => handleFinanceDecision('INDICATIVE_OFFER_DEMO')}>
                      Issue Indicative Offer (INDICATIVE_OFFER_DEMO)
                    </Button>
                    <Button size="sm" variant="danger" onClick={() => handleFinanceDecision('DECLINED_DEMO')}>
                      Decline Application (DECLINED_DEMO)
                    </Button>
                  </div>
                </div>
              </section>
            )}

            {/* APPROVER SCOPED VIEW */}
            {grant.recipientRole === 'APPROVER' && (
              <section className="rounded-2xl border border-border bg-surface p-5 space-y-4 text-xs">
                <h3 className="text-sm font-semibold text-ink">
                  Version-Bound Internal Review ({grant.scenarioId} · rev {grant.scenarioRevision})
                </h3>
                <p className="text-muted">
                  Approvals recorded here bind strictly to {grant.scenarioId} revision {grant.scenarioRevision}. Any material input change will invalidate draft approval and require a new review.
                </p>
                <div className="rounded-xl border border-border bg-surface-sunken/40 p-4 space-y-3">
                  <label className="block">
                    <span className="font-medium text-ink">Decision rationale (required)</span>
                    <textarea
                      rows={3}
                      value={note}
                      onChange={(e) => setNote(e.target.value)}
                      placeholder="Record rationale for approving, requesting changes, or rejecting this exact version..."
                      className="mt-1 w-full rounded-lg border border-border-strong bg-surface px-3 py-2 text-xs text-ink"
                    />
                  </label>
                  <div className="flex flex-wrap gap-2">
                    <Button
                      size="sm"
                      variant="primary"
                      disabled={isApproverStale}
                      onClick={() => handleApproverDecision('APPROVED_DEMO')}
                    >
                      Approve exact version (APPROVED_DEMO)
                    </Button>
                    <Button size="sm" variant="secondary" onClick={() => handleApproverDecision('CHANGES_REQUESTED')}>
                      Request changes
                    </Button>
                    <Button size="sm" variant="danger" onClick={() => handleApproverDecision('REJECTED_DEMO')}>
                      Reject (keep current state)
                    </Button>
                  </div>
                </div>
              </section>
            )}
          </>
        )}

        {error && (
          <div role="alert" className="rounded-xl border border-danger/40 bg-danger-soft p-3 text-xs text-danger">
            {error}
          </div>
        )}

        {submittedMessage && (
          <div role="status" className="flex items-start gap-2 rounded-xl border border-success/40 bg-success-soft p-3.5 text-xs text-success">
            <CheckCircle2 size={15} className="mt-0.5 shrink-0" />
            <span>{submittedMessage}</span>
          </div>
        )}
      </div>
    </Page>
  );
}
