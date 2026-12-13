/**
 * Scoped Sharing & Consent Receipt Confirmation Dialog (§5.2, §6.12, FR-097–099, NFR-024).
 * Requires explicit recipient, purpose, expiry, included vs excluded field preview,
 * and acknowledgment that static exported files cannot be recalled.
 */
import { useEffect, useState } from 'react';
import { AlertTriangle, Lock, Share2 } from 'lucide-react';
import type { ShareRecipientRole } from '@/contracts/p04';
import { Dialog } from '@/components/ui/Dialog';
import { Button } from '@/components/ui/Button';
import { Badge } from '@/components/ui/Badge';

export interface ConfirmSharePayload {
  recipientRole: ShareRecipientRole;
  recipientLabel: string;
  purpose: string;
  expiresInDays: number;
  includedFields: string[];
  excludedFields: string[];
  staticExportDisclaimerAccepted: boolean;
}

export interface ConfirmShareDialogProps {
  open: boolean;
  onClose: () => void;
  defaultRecipientRole: ShareRecipientRole;
  defaultRecipientLabel: string;
  defaultPurpose: string;
  availableFields: { key: string; label: string; sensitive?: boolean }[];
  defaultIncluded: string[];
  onConfirmShare: (payload: ConfirmSharePayload) => void;
}

export function ConfirmShareDialog({
  open,
  onClose,
  defaultRecipientRole,
  defaultRecipientLabel,
  defaultPurpose,
  availableFields,
  defaultIncluded,
  onConfirmShare,
}: ConfirmShareDialogProps) {
  const [recipientRole, setRecipientRole] = useState<ShareRecipientRole>(defaultRecipientRole);
  const [recipientLabel, setRecipientLabel] = useState(defaultRecipientLabel);
  const [purpose, setPurpose] = useState(defaultPurpose);
  const [expiresInDays, setExpiresInDays] = useState(30);
  const [included, setIncluded] = useState<string[]>(defaultIncluded);
  const [ackStatic, setAckStatic] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Reset form state every time the dialog opens or defaults change (e.g. template switch)
  const defaultIncludedKey = defaultIncluded.join(',');
  useEffect(() => {
    if (!open) return;
    setRecipientRole(defaultRecipientRole);
    setRecipientLabel(defaultRecipientLabel);
    setPurpose(defaultPurpose);
    setExpiresInDays(30);
    setIncluded(defaultIncluded);
    setAckStatic(false);
    setError(null);
  }, [open, defaultRecipientRole, defaultRecipientLabel, defaultPurpose, defaultIncludedKey]);

  const toggleField = (key: string) => {
    setIncluded((prev) => (prev.includes(key) ? prev.filter((k) => k !== key) : [...prev, key]));
  };

  const handleConfirm = () => {
    if (!recipientLabel.trim() || !purpose.trim()) {
      setError('Recipient label and sharing purpose are required.');
      return;
    }
    if (included.length === 0) {
      setError('Select at least one field to include in the shared view.');
      return;
    }
    if (!ackStatic) {
      setError('Please acknowledge the static-export non-recall notice before creating a share grant.');
      return;
    }
    const excludedFields = availableFields.map((f) => f.key).filter((k) => !included.includes(k));
    setError(null);
    onConfirmShare({
      recipientRole,
      recipientLabel: recipientLabel.trim(),
      purpose: purpose.trim(),
      expiresInDays,
      includedFields: included,
      excludedFields,
      staticExportDisclaimerAccepted: ackStatic,
    });
    onClose();
  };

  return (
    <Dialog
      open={open}
      onClose={onClose}
      size="lg"
      title="Confirm Scoped Share & Consent Receipt"
      description="Preview exact included vs excluded fields before generating a local prototype share link. You can revoke future link access at any time."
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button variant="primary" icon={<Share2 size={15} />} onClick={handleConfirm}>
            Create scoped share (DEMO)
          </Button>
        </>
      }
    >
      <div className="space-y-4 text-sm">
        <div className="grid gap-3 sm:grid-cols-2">
          <div>
            <label htmlFor="share-role" className="block text-xs font-semibold text-ink">
              Recipient role scope
            </label>
            <select
              id="share-role"
              value={recipientRole}
              onChange={(e) => setRecipientRole(e.target.value as ShareRecipientRole)}
              className="mt-1 w-full rounded-lg border border-border-strong bg-surface px-3 py-2 text-sm text-ink"
            >
              <option value="LANDLORD">Landlord (property proposal only)</option>
              <option value="PROVIDER">EPC / RE Provider (RFQ technical scope)</option>
              <option value="FINANCE">Finance Partner (readiness pack)</option>
              <option value="APPROVER">Internal Business Approver</option>
            </select>
          </div>
          <div>
            <label htmlFor="share-expiry" className="block text-xs font-semibold text-ink">
              Link expiry (days)
            </label>
            <input
              id="share-expiry"
              type="number"
              min={1}
              max={180}
              value={expiresInDays}
              onChange={(e) => setExpiresInDays(Math.max(1, Number(e.target.value) || 30))}
              className="mt-1 w-full rounded-lg border border-border-strong bg-surface px-3 py-2 text-sm text-ink"
            />
          </div>
        </div>

        <div className="grid gap-3 sm:grid-cols-2">
          <div>
            <label htmlFor="share-recipient" className="block text-xs font-semibold text-ink">
              Recipient name / organisation
            </label>
            <input
              id="share-recipient"
              type="text"
              value={recipientLabel}
              onChange={(e) => setRecipientLabel(e.target.value)}
              className="mt-1 w-full rounded-lg border border-border-strong bg-surface px-3 py-2 text-sm text-ink"
            />
          </div>
          <div>
            <label htmlFor="share-purpose" className="block text-xs font-semibold text-ink">
              Sharing purpose
            </label>
            <input
              id="share-purpose"
              type="text"
              value={purpose}
              onChange={(e) => setPurpose(e.target.value)}
              className="mt-1 w-full rounded-lg border border-border-strong bg-surface px-3 py-2 text-sm text-ink"
            />
          </div>
        </div>

        {/* Field minimisation checkboxes */}
        <div className="rounded-lg border border-border p-3">
          <div className="flex items-center justify-between">
            <h4 className="text-xs font-semibold uppercase tracking-wide text-muted">
              Data Minimisation — Included vs Excluded Fields
            </h4>
            <Badge tone="info">{included.length} included</Badge>
          </div>
          <div className="mt-2 grid gap-2 sm:grid-cols-2">
            {availableFields.map((f) => {
              const checked = included.includes(f.key);
              return (
                <label
                  key={f.key}
                  className="flex cursor-pointer items-center justify-between gap-2 rounded-md border border-border/70 px-2.5 py-1.5 text-xs hover:bg-surface-sunken"
                >
                  <span className="flex items-center gap-2">
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={() => toggleField(f.key)}
                      className="rounded border-border-strong"
                    />
                    <span className="text-ink">{f.label}</span>
                  </span>
                  {f.sensitive ? (
                    <Badge tone={checked ? 'warning' : 'neutral'} icon={<Lock size={10} />}>
                      {checked ? 'Sensitive included' : 'Redacted'}
                    </Badge>
                  ) : (
                    <Badge tone={checked ? 'success' : 'neutral'}>{checked ? 'Shared' : 'Excluded'}</Badge>
                  )}
                </label>
              );
            })}
          </div>
        </div>

        {/* Static export non-recall warning */}
        <div className="rounded-lg border border-warning/40 bg-warning-soft p-3 text-xs text-ink">
          <div className="flex items-start gap-2">
            <AlertTriangle size={15} className="mt-0.5 shrink-0 text-warning" />
            <div>
              <p className="font-semibold text-warning">Simulated link &amp; static-file notice</p>
              <p className="mt-0.5">
                Prototype share URLs are local simulated links and do not provide server-enforced external delivery. Any static report file downloaded by a recipient cannot be recalled after download even if you revoke this link.
              </p>
              <label className="mt-2 flex cursor-pointer items-center gap-2 font-medium">
                <input
                  type="checkbox"
                  checked={ackStatic}
                  onChange={(e) => {
                    setAckStatic(e.target.checked);
                    if (error) setError(null);
                  }}
                />
                <span>I understand that static exported files cannot be recalled after download.</span>
              </label>
            </div>
          </div>
        </div>

        {error && <p className="text-xs text-danger">{error}</p>}
      </div>
    </Dialog>
  );
}
