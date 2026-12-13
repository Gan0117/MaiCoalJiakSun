import { InfoTip } from '@/components/ui/InfoTip';
import { Link2 } from 'lucide-react';
import { useP04Sharing } from '@/stores/p04Sharing';
import { useSession } from '@/stores/session';

export function GrantHistory() {
  const role = useSession(s => s.role);
  const ms = useSession(s => s.lang) === 'ms';
  const { grants, auditLog, revokeShareGrant } = useP04Sharing();
  const own = grants.filter(g => g.consentReceipt.grantedByRole === role);
  if (!own.length) return null;
  const date = (iso: string) => new Date(iso).toLocaleString(ms ? 'ms-MY' : 'en-MY');
  return <section className="privacy-card privacy-history">
    <header className="privacy-card-heading">
      <span className="privacy-icon"><Link2 size={20} aria-hidden="true" /></span>
      <div>
        <h2 className="flex items-center gap-1.5">{ms ? 'Perkongsian pihak berkepentingan' : 'Stakeholder access'}<InfoTip>{ms ? 'Pembatalan tidak menarik balik fail yang dimuat turun.' : 'Revoking closes the link. Downloaded files stay with the recipient.'}</InfoTip></h2>
      </div>
    </header>
    {own.map(g => {
      const active = g.status === 'ACTIVE_DEMO' && Date.parse(g.expiresAt) > Date.now();
      const fields = g.includedFields.filter(key => !g.excludedFields.includes(key));
      return <details key={g.id} className="mt-3 rounded-lg border border-border px-3 py-2 text-[12.5px] text-muted [&>p]:mt-1">
        <summary className="flex cursor-pointer items-center gap-2 text-[13px] font-semibold text-ink">
          {g.recipientLabel.replace(/\s*\(fictional\)/i, '')}
          <span className={`ml-auto rounded-full px-2 py-0.5 text-[11px] font-medium ${active ? 'bg-accent-soft text-accent' : 'bg-surface-sunken text-muted'}`}>
            {active ? (ms ? 'Aktif' : 'Active') : g.status === 'REVOKED' ? (ms ? 'Dibatalkan' : 'Revoked') : (ms ? 'Tamat' : 'Expired')}
          </span>
        </summary>
        <p>{g.purpose}</p>
        <p>{ms ? 'Dibenarkan' : 'Allowed'} · {fields.join(', ') || '—'}</p>
        <p>{ms ? 'Dikecualikan' : 'Excluded'} · {g.excludedFields.join(', ') || '—'}</p>
        <p>{ms ? 'Tamat' : 'Expires'} · {date(g.expiresAt)}</p>
        <p>{role} · {date(g.createdAt)} · {g.scenarioId} v{g.scenarioRevision}</p>
        {auditLog.filter(a => a.targetId === g.id && a.action !== 'SHARE_GRANT_CREATED').map(a =>
          <p key={a.id}>{a.action} · {a.actorName} · {date(a.at)} · {a.versionRef}</p>)}
        {active && <button className="privacy-button privacy-secondary mt-3" onClick={() => revokeShareGrant(g.id, role)}>{ms ? 'Batalkan akses' : 'Revoke link access'}</button>}
      </details>;
    })}
  </section>;
}
