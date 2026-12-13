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
    <h2>{ms ? 'Perkongsian pihak berkepentingan' : 'Stakeholder access'}</h2>
    <p>{ms ? 'Pembatalan tidak menarik balik fail yang dimuat turun.' : 'Revoking access closes the link. Previously downloaded files stay with the recipient.'}</p>
    {own.map(g => {
      const active = g.status === 'ACTIVE_DEMO' && Date.parse(g.expiresAt) > Date.now();
      const fields = g.includedFields.filter(key => !g.excludedFields.includes(key));
      return <details key={g.id} className="mt-4">
        <summary className="cursor-pointer font-semibold">{g.recipientLabel} · {active ? (ms ? 'Aktif' : 'Active') : g.status === 'REVOKED' ? (ms ? 'Dibatalkan' : 'Revoked') : (ms ? 'Tamat' : 'Expired')}</summary>
        <p>{g.purpose}</p>
        <p>{ms ? 'Dibenarkan' : 'Allowed'} · {fields.join(', ') || '—'}</p>
        <p>{ms ? 'Dikecualikan' : 'Excluded'} · {g.excludedFields.join(', ') || '—'}</p>
        <p>{ms ? 'Tamat' : 'Expires'} · {date(g.expiresAt)}</p>
        <p>{role} · {date(g.createdAt)} · {g.scenarioId} v{g.scenarioRevision}</p>
        {auditLog.filter(a => a.targetId === g.id && a.action !== 'SHARE_GRANT_CREATED').map(a =>
          <p key={a.id}>{a.action} · {a.actorName} · {date(a.at)} · {a.versionRef}</p>)}
        {active && <button className="privacy-button mt-3" onClick={() => revokeShareGrant(g.id, role)}>{ms ? 'Batalkan akses' : 'Revoke link access'}</button>}
      </details>;
    })}
  </section>;
}
