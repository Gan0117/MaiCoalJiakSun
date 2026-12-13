/**
 * Memory-only Zustand store for Scoped ShareGrants & Consent Receipts
 * (§6.12, FR-097, FR-098, FR-099, NFR-022, NFR-024).
 * Prototype share URLs are local simulated links; revoking a grant closes
 * future demo access and emits CONSENT_CHANGED.
 */
import { create } from 'zustand';
import type { Role } from '@/contracts/domain';
import type {
  AuditEntry,
  ReportTemplateId,
  ShareGrant,
  ShareRecipientRole,
} from '@/contracts/p04';
import { emit, subscribe } from './events';
import { registerReset } from './reset';

export interface CreateShareGrantInput {
  projectId: string;
  scenarioId: string;
  scenarioRevision: number;
  templateId?: ReportTemplateId;
  recipientRole: ShareRecipientRole;
  recipientLabel: string;
  purpose: string;
  includedFields: string[];
  excludedFields: string[];
  expiresInDays?: number;
  grantedByRole: Role;
  staticExportDisclaimerAccepted: boolean;
}

interface P04SharingState {
  grants: ShareGrant[];
  auditLog: AuditEntry[];
  createShareGrant: (input: CreateShareGrantInput) => ShareGrant;
  revokeShareGrant: (grantId: string, actorRole: Role) => void;
  getGrant: (shareId: string) => ShareGrant | undefined;
  listProjectGrants: (projectId: string) => ShareGrant[];
}

const SEEDED_LANDLORD_GRANT: ShareGrant = {
  id: 'SHARE-LAND-A',
  projectId: 'PROJ-A',
  scenarioId: 'P-PPA',
  scenarioRevision: 1,
  templateId: 'LANDLORD',
  recipientRole: 'LANDLORD',
  recipientLabel: 'Demo Property Landlord (fictional)',
  purpose: 'Review rooftop installation zones, responsibilities and 5-year lease/PPA gap',
  includedFields: ['siteSchematic', 'capacity', 'proposalDates', 'responsibilities', 'leaseGapTerms'],
  excludedFields: ['bankStatements', 'rawBills', 'availableCashRm', 'accountNumber'],
  status: 'ACTIVE_DEMO',
  createdAt: '2026-12-05T09:00:00Z',
  expiresAt: '2027-01-31T23:59:59Z',
  shareUrl: '/shared/SHARE-LAND-A',
  isSimulatedLink: true,
  consentReceipt: {
    id: 'RCPT-LAND-A',
    grantedAt: '2026-12-05T09:00:00Z',
    grantedByRole: 'BUSINESS',
    recipientRole: 'LANDLORD',
    recipientLabel: 'Demo Property Landlord (fictional)',
    purpose: 'Review rooftop installation zones, responsibilities and 5-year lease/PPA gap',
    includedFields: ['siteSchematic', 'capacity', 'proposalDates', 'responsibilities', 'leaseGapTerms'],
    excludedFields: ['bankStatements', 'rawBills', 'availableCashRm', 'accountNumber'],
    expiresAt: '2027-01-31T23:59:59Z',
    staticExportDisclaimerAccepted: true,
  },
};

let grantSeq = 0;

export const useP04Sharing = create<P04SharingState>((set, get) => ({
  grants: [SEEDED_LANDLORD_GRANT],
  auditLog: [],

  createShareGrant(input) {
    grantSeq += 1;
    const now = new Date();
    const expiresAt = new Date(now.getTime() + (input.expiresInDays ?? 30) * 86400000).toISOString();
    const id = `SHARE-${input.recipientRole}-${Date.now()}-${grantSeq}`;
    const grantedAt = now.toISOString();
    const grant: ShareGrant = {
      id,
      projectId: input.projectId,
      scenarioId: input.scenarioId,
      scenarioRevision: input.scenarioRevision,
      templateId: input.templateId,
      recipientRole: input.recipientRole,
      recipientLabel: input.recipientLabel,
      purpose: input.purpose,
      includedFields: [...input.includedFields],
      excludedFields: [...input.excludedFields],
      status: 'ACTIVE_DEMO',
      createdAt: grantedAt,
      expiresAt,
      shareUrl: `/shared/${id}`,
      isSimulatedLink: true,
      consentReceipt: {
        id: `RCPT-${id}`,
        grantedAt,
        grantedByRole: input.grantedByRole,
        recipientRole: input.recipientRole,
        recipientLabel: input.recipientLabel,
        purpose: input.purpose,
        includedFields: [...input.includedFields],
        excludedFields: [...input.excludedFields],
        expiresAt,
        staticExportDisclaimerAccepted: input.staticExportDisclaimerAccepted,
      },
    };
    set((state) => ({
      grants: [grant, ...state.grants],
      auditLog: [
        {
          id: `SAUD-${Date.now()}-${grantSeq}`,
          at: grantedAt,
          actorRole: input.grantedByRole,
          actorName: `${input.grantedByRole} user`,
          action: 'SHARE_GRANT_CREATED',
          targetId: id,
          versionRef: `${input.scenarioId} rev ${input.scenarioRevision}`,
          detail: `Shared with ${input.recipientLabel} (${input.recipientRole}) for: ${input.purpose}`,
        },
        ...state.auditLog,
      ],
    }));
    emit({ type: 'CONSENT_CHANGED', projectId: input.projectId });
    return grant;
  },

  revokeShareGrant(grantId, actorRole) {
    const existing = get().grants.find((g) => g.id === grantId);
    if (!existing || existing.status === 'REVOKED') return;
    const revokedAt = new Date().toISOString();
    set((state) => ({
      grants: state.grants.map((g) => (g.id === grantId ? { ...g, status: 'REVOKED', revokedAt } : g)),
      auditLog: [
        {
          id: `SAUD-REV-${Date.now()}`,
          at: revokedAt,
          actorRole,
          actorName: `${actorRole} user`,
          action: 'SHARE_GRANT_REVOKED',
          targetId: grantId,
          versionRef: `${existing.scenarioId} rev ${existing.scenarioRevision}`,
          detail: `Revoked share access for ${existing.recipientLabel}. Static previously downloaded files cannot be recalled.`,
        },
        ...state.auditLog,
      ],
    }));
    emit({ type: 'CONSENT_CHANGED', projectId: existing.projectId });
  },

  getGrant(shareId) {
    return get().grants.find((g) => g.id === shareId);
  },

  listProjectGrants(projectId) {
    return get().grants.filter((g) => g.projectId === projectId);
  },
}));

// Keep expired check fresh when consent changes, and revoke regional grants on REGIONAL_CONSENT_REVOKED (§9.4, FR-098)
subscribe((event) => {
  if (event.type === 'CONSENT_CHANGED') {
    const nowIso = new Date().toISOString();
    useP04Sharing.setState((state) => ({
      grants: state.grants.map((g) =>
        g.status === 'ACTIVE_DEMO' && g.expiresAt < nowIso ? { ...g, status: 'EXPIRED' } : g,
      ),
    }));
    return;
  }
  if (event.type === 'REGIONAL_CONSENT_REVOKED') {
    useP04Sharing.setState((state) => {
      const revokedGrants = state.grants.filter(
        (g) => g.status === 'ACTIVE_DEMO' && (g.templateId === 'REGIONAL' || g.projectId === 'REGIONAL-AGGREGATE' || g.recipientRole === 'REGIONAL'),
      );
      if (revokedGrants.length === 0) return state;
      const newAudits: AuditEntry[] = revokedGrants.map((g, idx) => ({
        id: `SAUD-REGREV-${Date.now()}-${idx}`,
        at: event.at,
        actorRole: 'BUSINESS',
        actorName: 'Privacy Gateway',
        action: 'SHARE_GRANT_REVOKED',
        targetId: g.id,
        versionRef: `${g.scenarioId} rev ${g.scenarioRevision}`,
        detail: `Auto-revoked regional share grant (${g.recipientLabel}) following REGIONAL_CONSENT_REVOKED.`,
      }));
      return {
        grants: state.grants.map((g) =>
          revokedGrants.some((r) => r.id === g.id) ? { ...g, status: 'REVOKED', revokedAt: event.at } : g,
        ),
        auditLog: [...newAudits, ...state.auditLog],
      };
    });
  }
});

registerReset('p04:sharing', () => {
  useP04Sharing.setState({ grants: [SEEDED_LANDLORD_GRANT], auditLog: [] });
});
