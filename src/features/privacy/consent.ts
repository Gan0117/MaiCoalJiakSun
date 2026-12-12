export const CONTRIBUTION_FIELDS = ['zoneId', 'period', 'stage', 'capacityKwp', 'barrierCategory'] as const;
export type ContributionField = (typeof CONTRIBUTION_FIELDS)[number];

export const CONSENT_VERSION = 'regional-contribution-v1';
export const MIN_GROUP_SIZE = 5;

export interface RegionalContribution {
  zoneId: string;
  period: string;
  stage: 'ASSESSED' | 'FEASIBLE' | 'RFQ' | 'FINANCED' | 'SIGNED' | 'IMPLEMENTED';
  capacityKwp: number;
  barrierCategory: readonly ('FINANCE' | 'LANDLORD' | 'POLICY' | 'TECHNICAL')[];
}

export interface ConsentReceipt {
  version: typeof CONSENT_VERSION;
  recipient: 'IRDA_DEMO';
  purpose: 'REGIONAL_PLANNING';
  grantedAt: string;
  fields: readonly ContributionField[];
}

export function createConsentReceipt(fields: readonly ContributionField[], grantedAt: string): ConsentReceipt {
  const selectedFields = CONTRIBUTION_FIELDS.filter((field) => fields.includes(field));
  if (!selectedFields.length) throw new Error('Select at least one contribution category.');
  return {
    version: CONSENT_VERSION,
    recipient: 'IRDA_DEMO',
    purpose: 'REGIONAL_PLANNING',
    grantedAt,
    fields: selectedFields,
  };
}

/** Used for the preview and, with receipt.fields, by the future aggregation adapter. */
export function projectContribution(source: RegionalContribution, fields: readonly ContributionField[] = []): Partial<RegionalContribution> | null {
  if (!CONTRIBUTION_FIELDS.some((field) => fields.includes(field))) return null;
  return {
    ...(fields.includes('zoneId') && { zoneId: source.zoneId }),
    ...(fields.includes('period') && { period: source.period }),
    ...(fields.includes('stage') && { stage: source.stage }),
    ...(fields.includes('capacityKwp') && { capacityKwp: Math.round(source.capacityKwp) }),
    ...(fields.includes('barrierCategory') && { barrierCategory: [...source.barrierCategory] }),
  };
}
