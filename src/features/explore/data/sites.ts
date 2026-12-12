/**
 * Site details shown when a non-factory map feature (e.g. the scenario
 * neighbour on plot B) is selected. Values come from the canonical demo
 * fixture and are synthetic; public references are context only.
 */
import type { EvidenceInfo } from '@/components/evidence/EvidenceBadge';

export interface SiteFact<T> {
  value: T | null;
  evidence: EvidenceInfo;
}

export interface PublicReference {
  kind: 'company' | 'park';
  name: string;
  detail: string;
  source: string;
  disclaimer: string;
}

export interface SiteDetail {
  roofUsableAreaM2: SiteFact<number>;
  industry: SiteFact<string>;
  ownership: SiteFact<string>;
  relatedAuthority: string;
  publicReferences: PublicReference[];
  missingEvidence: string[];
}

const DEMO: EvidenceInfo = { quality: 'ASSUMED', origin: 'DEMO', sourceLabel: 'Synthetic fixture, not company records', date: '2026-12-05' };

const COMMON_MISSING = ['Engineering / land-use / flood approval (authorised GIS + professional review)', 'Bank offer and investor quotation', 'Tax / ESG certificate'];

export const SITE_DETAILS: Record<string, SiteDetail> = {
  'SITE-A': {
    roofUsableAreaM2: { value: 2760, evidence: DEMO },
    industry: { value: 'Precision components manufacturing', evidence: DEMO },
    ownership: { value: 'OWNED', evidence: DEMO },
    relatedAuthority: 'IRDA / Kulai area — verify local authority at plot level',
    publicReferences: [
      {
        kind: 'park',
        name: 'i-Park@Indahpura',
        detail: 'IRDA-listed industrial park; approximate park centre, not company site',
        source: 'https://irda.com.my/invest-work/',
        disclaimer: 'Verified public context for the park, not for the synthetic tenant.',
      },
      {
        kind: 'company',
        name: 'Beyonics',
        detail: 'precision engineering/manufacturing. 93, 95, 96, 97 & 98 Jalan iPark 1/10, Kawasan Perindustrian iPark, 81000 Bandar Indahpura, Kulai, Johor, Malaysia',
        source: 'https://www.beyonics.com/contact/',
        disclaimer:
          'Public industry reference only — not a participant. Bills, finance and ownership shown here are synthetic and are NOT this company’s data.',
      },
    ],
    missingEvidence: [...COMMON_MISSING, 'Confirm TNB account owner, tenancy and contracts'],
  },
  'SITE-B': {
    roofUsableAreaM2: { value: 4256, evidence: DEMO },
    industry: { value: 'Precision components manufacturing', evidence: DEMO },
    ownership: { value: 'UNKNOWN', evidence: DEMO },
    relatedAuthority: 'IRDA regional planning context; Kulai–Sedenak — verify PBT at plot level',
    publicReferences: [
      {
        kind: 'park',
        name: 'Eco Business Park 9, IBTEC, Sedenak',
        detail: 'JS-SEZ F (developer description); community-reported approximate site',
        source: 'https://industrialplatform.ecoworld.my/locations/eco-business-park-9/',
        disclaimer: 'Public developer context only. EcoWorld is not a partner; plot is simulated.',
      },
    ],
    missingEvidence: [...COMMON_MISSING, 'TNB account (none yet — future development)', 'Planning approval and land title'],
  },
};
