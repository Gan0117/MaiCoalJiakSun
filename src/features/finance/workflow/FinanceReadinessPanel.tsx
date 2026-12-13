/**
 * Financing Readiness Checklist & Consent-Gated Bank Pack Export (§6.08, FR-075).
 * - 7-item configurable FIN-A checklist (3/7 received, 4 missing initially)
 * - Non-universal bank disclaimer
 * - Attach mock evidence / toggle document status
 * - Consent-gated Bank Pack export via ConfirmShareDialog (sensitive raw docs excluded unless explicitly ticked)
 */
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { CheckCircle2, FileCheck2, FileWarning, Lock, Share2, Upload, XCircle } from 'lucide-react';
import type { Role } from '@/contracts/domain';
import type { FinanceApplication, FinanceDocumentState, ShareGrant } from '@/contracts/p04';
import { canMutateProject } from '@/features/auth/permissions';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { ConfirmShareDialog, type ConfirmSharePayload } from '@/components/p04/ConfirmShareDialog';
import { SimulationBanner } from '@/components/evidence/SimulationBanner';

export interface FinanceReadinessPanelProps {
  projectId: string;
  application: FinanceApplication;
  role: Role;
  grants: ShareGrant[];
  onUpdateDocument: (
    docId: string,
    patch: { state?: FinanceDocumentState; sharedWithLender?: boolean; note?: string },
  ) => void;
  onCreateBankShare: (payload: ConfirmSharePayload) => ShareGrant;
  onRevokeGrant: (grantId: string) => void;
}

const BANK_PACK_FIELDS = [
  { key: 'projectSummary', label: 'Project & scenario summary (P-LOAN)' },
  { key: 'selectedQuote', label: 'Normalised EPC quote summary' },
  { key: 'energyAndCashflow', label: 'Modelled energy & equity cashflow summary' },
  { key: 'readinessChecklist', label: 'Document readiness checklist status' },
  { key: 'rawBills', label: 'Raw TNB utility bills (12 months)', sensitive: true },
  { key: 'bankStatements', label: 'Company bank statements & audited financials', sensitive: true },
  { key: 'availableCashRm', label: 'Internal cash & operating reserve figures', sensitive: true },
];

export function FinanceReadinessPanel({
  projectId,
  application,
  role,
  grants,
  onUpdateDocument,
  onCreateBankShare,
  onRevokeGrant,
}: FinanceReadinessPanelProps) {
  const [shareOpen, setShareOpen] = useState(false);
  const [lastGrant, setLastGrant] = useState<ShareGrant | null>(null);

  const receivedCount = application.documents.filter((d) => d.state !== 'MISSING').length;
  const totalCount = application.documents.length;
  const missingCount = totalCount - receivedCount;

  const financeGrants = grants.filter((g) => g.projectId === projectId && g.recipientRole === 'FINANCE');

  const handleAttachMock = (docId: string, docName: string) => {
    onUpdateDocument(docId, {
      state: 'RECEIVED_DEMO',
      note: `Mock evidence attached for "${docName}" (${new Date().toISOString().slice(0, 10)}) — demo only.`,
    });
  };

  const handleConfirmShare = (payload: ConfirmSharePayload) => {
    const grant = onCreateBankShare(payload);
    setLastGrant(grant);
  };

  return (
    <div className="space-y-4">
      <SimulationBanner kind="warning">
        <strong>Non-universal bank checklist (FR-075):</strong> Lender documentation requirements vary by Malaysian bank, credit committee, and facility structure. This {totalCount}-item checklist is a configurable readiness aid — never universal bank eligibility or pre-approval.
      </SimulationBanner>

      {/* Readiness summary bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border bg-surface p-4">
        <div className="space-y-1">
          <div className="flex flex-wrap items-center gap-2">
            <h3 className="text-sm font-semibold text-ink">
              Financing Readiness Checklist ({application.id})
            </h3>
            <Badge tone={missingCount === 0 ? 'success' : 'warning'}>
              {receivedCount} / {totalCount} received
            </Badge>
            <Badge tone="neutral">Lender: {application.lenderDisplay}</Badge>
          </div>
          <p className="text-xs text-muted">
            {missingCount > 0
              ? `${missingCount} required item(s) still missing before the application can move to READY_FOR_SUBMISSION.`
              : 'All required checklist items are recorded in demo. Review sensitive exclusions before creating a Bank Pack.'}
          </p>
        </div>

        <Button
          variant="primary"
          size="sm"
          icon={<Share2 size={14} />}
          onClick={() => setShareOpen(true)}
          disabled={!canMutateProject(role)}
        >
          Export / Share Bank Pack (consent-gated)
        </Button>
      </div>

      {/* Checklist table */}
      <div className="overflow-x-auto rounded-xl border border-border bg-surface">
        <table className="w-full min-w-[720px] border-collapse text-left text-xs">
          <thead>
            <tr className="border-b border-border bg-surface-sunken text-[11px] uppercase tracking-wide text-muted">
              <th className="px-3 py-2.5 font-semibold">Document item</th>
              <th className="px-3 py-2.5 font-semibold">Owner role</th>
              <th className="px-3 py-2.5 font-semibold">Status</th>
              <th className="px-3 py-2.5 font-semibold">Lender share</th>
              <th className="px-3 py-2.5 font-semibold">Next action / note</th>
              <th className="px-3 py-2.5 font-semibold text-right">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-border">
            {application.documents.map((doc) => {
              const isMissing = doc.state === 'MISSING';
              const canMutate = canMutateProject(role);
              return (
                <tr key={doc.id} className="hover:bg-surface-sunken/40">
                  <td className="px-3 py-2.5 font-medium text-ink">
                    <div className="flex items-center gap-2">
                      {isMissing ? (
                        <FileWarning size={14} className="shrink-0 text-warning" />
                      ) : (
                        <FileCheck2 size={14} className="shrink-0 text-success" />
                      )}
                      <span>{doc.name}</span>
                    </div>
                  </td>
                  <td className="px-3 py-2.5">
                    <Badge tone="neutral">{doc.ownerRole}</Badge>
                  </td>
                  <td className="px-3 py-2.5">
                    <Badge tone={isMissing ? 'danger' : doc.state === 'VERIFIED_DEMO' ? 'success' : 'info'}>
                      {doc.state}
                    </Badge>
                  </td>
                  <td className="px-3 py-2.5">
                    <label className="inline-flex cursor-pointer items-center gap-1.5 text-[11px] text-muted">
                      <input
                        type="checkbox"
                        checked={doc.sharedWithLender}
                        disabled={isMissing || !canMutate}
                        onChange={(e) =>
                          onUpdateDocument(doc.id, { sharedWithLender: e.target.checked })
                        }
                      />
                      <span>{doc.sharedWithLender ? 'Opted in' : 'Excluded'}</span>
                    </label>
                  </td>
                  <td className="px-3 py-2.5 text-muted">
                    {doc.note ?? doc.nextAction}
                  </td>
                  <td className="px-3 py-2.5 text-right">
                    <div className="inline-flex items-center gap-1.5">
                      {isMissing ? (
                        <Button
                          size="sm"
                          variant="secondary"
                          icon={<Upload size={12} />}
                          disabled={!canMutate}
                          onClick={() => handleAttachMock(doc.id, doc.name)}
                        >
                          Attach mock evidence
                        </Button>
                      ) : (
                        <>
                          {doc.state !== 'VERIFIED_DEMO' && (
                            <Button
                              size="sm"
                              variant="secondary"
                              icon={<CheckCircle2 size={12} />}
                              disabled={!canMutate}
                              onClick={() =>
                                onUpdateDocument(doc.id, {
                                  state: 'VERIFIED_DEMO',
                                  note: 'Marked verified in demo.',
                                })
                              }
                            >
                              Verify (demo)
                            </Button>
                          )}
                          <Button
                            size="sm"
                            variant="ghost"
                            disabled={!canMutate}
                            onClick={() =>
                              onUpdateDocument(doc.id, {
                                state: 'MISSING',
                                sharedWithLender: false,
                                note: undefined,
                              })
                            }
                          >
                            Reset
                          </Button>
                        </>
                      )}
                    </div>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      {/* Created share link feedback & active finance share grants */}
      {lastGrant && (
        <div className="rounded-xl border border-success/40 bg-success-soft p-3.5 text-xs text-ink">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <strong className="text-success">Scoped Bank Pack link created (DEMO):</strong>{' '}
              <Link to={lastGrant.shareUrl} className="font-mono underline text-accent-strong">
                {lastGrant.shareUrl}
              </Link>
              <p className="mt-0.5 text-muted">
                Consent receipt {lastGrant.consentReceipt.id} · Excluded sensitive fields:{' '}
                {lastGrant.excludedFields.join(', ') || 'None'}.
              </p>
            </div>
            <Link
              to={lastGrant.shareUrl}
              className="rounded-md border border-border-strong bg-surface px-2.5 py-1 text-xs font-medium text-ink hover:bg-surface-sunken"
            >
              Preview lender view
            </Link>
          </div>
        </div>
      )}

      {financeGrants.length > 0 && (
        <div className="rounded-xl border border-border bg-surface p-4 space-y-2">
          <div className="flex items-center gap-2">
            <Lock size={14} className="text-muted" />
            <h4 className="text-xs font-semibold uppercase tracking-wide text-muted">
              Active &amp; Historical Bank Pack Share Grants
            </h4>
          </div>
          <div className="space-y-2">
            {financeGrants.map((g) => (
              <div
                key={g.id}
                className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border p-2.5 text-xs"
              >
                <div>
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="font-medium text-ink">{g.recipientLabel}</span>
                    <Badge tone={g.status === 'ACTIVE_DEMO' ? 'success' : 'danger'}>{g.status}</Badge>
                    <Link to={g.shareUrl} className="font-mono text-[11px] text-accent-strong underline">
                      {g.shareUrl}
                    </Link>
                  </div>
                  <p className="mt-0.5 text-[11px] text-muted">
                    Included: {g.includedFields.join(', ')} · Excluded: {g.excludedFields.join(', ') || 'none'}
                  </p>
                </div>
                {g.status === 'ACTIVE_DEMO' && (
                  <Button
                    size="sm"
                    variant="danger"
                    icon={<XCircle size={12} />}
                    disabled={!canMutateProject(role)}
                    onClick={() => onRevokeGrant(g.id)}
                  >
                    Revoke link
                  </Button>
                )}
              </div>
            ))}
          </div>
        </div>
      )}

      <ConfirmShareDialog
        open={shareOpen}
        onClose={() => setShareOpen(false)}
        defaultRecipientRole="FINANCE"
        defaultRecipientLabel={application.lenderDisplay}
        defaultPurpose="Financing readiness review for solar equipment loan (demo)"
        availableFields={BANK_PACK_FIELDS}
        defaultIncluded={['projectSummary', 'selectedQuote', 'energyAndCashflow', 'readinessChecklist']}
        onConfirmShare={handleConfirmShare}
      />
    </div>
  );
}
