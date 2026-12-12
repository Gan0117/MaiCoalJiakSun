import type { Screening, ProjectMode, Ownership, ConsentState } from '@/contracts/domain';
import type { FixtureSource } from '@/contracts/fixture';

export type PolicyVerificationState = 'SOURCE_CHECKED_PARTIAL' | 'MANUAL_REVIEW' | 'LEGACY_REVIEW' | 'DRAFT' | 'DEMO_HYPOTHETICAL';
export type PolicyRuleStatus = 'PASS' | 'FAIL' | 'UNKNOWN' | 'CONDITIONAL';

export interface PolicyVersionRecord {
  id: string;
  ruleSetId?: string;
  programme: string;
  authority: string;
  jurisdiction: string | null;
  sourceUrl: string | null;
  sourceId: string | null;
  effectiveFrom: string | null;
  effectiveTo: string | null;
  published: string | null;
  verificationState: PolicyVerificationState;
  ruleSummaries: string[];
}

export interface PolicyRuleTrace {
  ruleId: string;
  versionId: string;
  status: PolicyRuleStatus;
  actual: string;
  expected: string;
  explanation: string;
  authority: string;
  sourceUrl: string | null;
  evidenceIds: string[];
  requiredEvidence: string[];
}

export interface PolicyEvaluationInput {
  projectMode: ProjectMode;
  directTnbAccount: boolean | null;
  multiTenant: boolean | null;
  ownership: Ownership;
  consent: ConsentState;
  leaseEnd: string | null;
  implementationDate: string | null;
  requestedContractYears: number | null;
  acCapacityKw: number | null;
  meanOrDeclaredDemandKw: number | null;
  networkCapKwac: number | null;
  installationType: 'ROOFTOP' | 'CARPARK' | 'WALKWAY' | 'GROUND' | 'UNKNOWN';
  existingSolarProgramme: string | null;
  connectionStudyVerified: boolean | null;
  propertyRightsVerified: boolean | null;
  officialApprovalVerified: boolean | null;
  financingArranged: boolean | null;
  budgetFeasible: boolean | null;
  getQuotaVerified: boolean | null;
  certificateRightsVerified: boolean | null;
}

export interface PolicyEvaluationResult {
  policyId: string;
  screening: Screening;
  readyToCommit: boolean;
  officialApproval: 'NOT_ASSERTED' | 'EVIDENCE_RECORDED';
  ruleTrace: PolicyRuleTrace[];
  requiredEvidence: string[];
  blockers: string[];
  limitations: string[];
}

export interface PolicyCompatibilityConflict {
  policyIds: string[];
  explanation: string;
}

export interface PolicyCompatibilityResult {
  status: Screening;
  conflicts: PolicyCompatibilityConflict[];
  unknowns: string[];
}

const AUTHORITY_BY_ID: Record<string, { authority: string; sourceId: string; programme: string }> = {
  'ATAP-2026': { authority: 'Sustainable Energy Development Authority Malaysia (SEDA)', sourceId: 'S-ATAP', programme: 'Solar ATAP' },
  'SELCO-2026': { authority: 'Energy Commission of Malaysia (ST)', sourceId: 'S-SELCO', programme: 'SELCO' },
  'GET-2025': { authority: 'Tenaga Nasional Berhad (TNB)', sourceId: 'S-GET', programme: 'GET / Greenpath' },
  'CRESS-2026': { authority: 'Energy Commission of Malaysia (ST)', sourceId: 'S-CRESS', programme: 'CRESS' },
  'GITA-2024': { authority: 'MGTC / MIDA', sourceId: 'S-GITA', programme: 'GITA / GITE' },
  'NEM-LEGACY': { authority: 'Sustainable Energy Development Authority Malaysia (SEDA)', sourceId: '', programme: 'Legacy NEM' },
  'PPA-ATAP': { authority: 'Sustainable Energy Development Authority Malaysia (SEDA)', sourceId: 'S-ATAP', programme: 'PPA / Leasing' },
  'GTFS-REVIEW': { authority: 'MGTC / Bank Negara Malaysia / participating banks', sourceId: '', programme: 'GTFS / green financing' },
  'FIT-REVIEW': { authority: 'Sustainable Energy Development Authority Malaysia (SEDA)', sourceId: '', programme: 'Feed-in Tariff' },
  'PBT-REVIEW': { authority: 'Relevant local authority / IRDA context', sourceId: 'S-IRDA-AREA', programme: 'Planning and local authority review' },
};

type UnknownRecord = Record<string, unknown>;

function asRecord(value: unknown): UnknownRecord | null {
  return value !== null && typeof value === 'object' && !Array.isArray(value) ? value as UnknownRecord : null;
}

function stringOrNull(value: unknown): string | null {
  return typeof value === 'string' && value.trim() ? value : null;
}

function stringArray(value: unknown): string[] {
  return Array.isArray(value) ? value.filter((item): item is string => typeof item === 'string') : [];
}

/** Maps the frozen canonical records into P02's searchable policy contract. */
export function buildCanonicalPolicyRegistry(policyVersions: unknown, sourceRecords: FixtureSource[]): PolicyVersionRecord[] {
  if (!Array.isArray(policyVersions)) throw new TypeError('Canonical policyVersions must be an array.');
  const sources = new Map<string, string>();
  for (const rawSource of sourceRecords) sources.set(rawSource.id, rawSource.url);

  return policyVersions.map((raw: unknown) => {
    const item = asRecord(raw);
    const id = stringOrNull(item?.id);
    if (!item || !id) throw new TypeError('Each canonical policy version must have an id.');
    const metadata = AUTHORITY_BY_ID[id] ?? { authority: 'Authority not identified in canonical source register', sourceId: '', programme: id };
    const status = stringOrNull(item.status);
    const verificationState: PolicyVerificationState = status === 'SOURCE_CHECKED_PARTIAL' || status === 'MANUAL_REVIEW' || status === 'LEGACY_REVIEW'
      ? status
      : 'MANUAL_REVIEW';
    return {
      id,
      ruleSetId: id,
      programme: metadata.programme,
      authority: metadata.authority,
      jurisdiction: stringOrNull(item.scope),
      sourceUrl: stringOrNull(item.source) ?? sources.get(metadata.sourceId) ?? null,
      sourceId: metadata.sourceId || null,
      effectiveFrom: stringOrNull(item.effectiveFrom),
      effectiveTo: stringOrNull(item.effectiveTo),
      published: stringOrNull(item.published),
      verificationState,
      ruleSummaries: stringArray(item.rules),
    };
  });
}

function trace(policy: PolicyVersionRecord, ruleId: string, status: PolicyRuleStatus, actual: string, expected: string, explanation: string, requiredEvidence: string[] = []): PolicyRuleTrace {
  return {
    ruleId,
    versionId: policy.id,
    status,
    actual,
    expected,
    explanation,
    authority: policy.authority,
    sourceUrl: policy.sourceUrl,
    evidenceIds: policy.sourceId ? [policy.sourceId] : [],
    requiredEvidence,
  };
}

function propertyTrace(input: PolicyEvaluationInput, policy: PolicyVersionRecord): PolicyRuleTrace {
  if (input.ownership === 'UNKNOWN') {
    return trace(policy, 'PROPERTY', 'UNKNOWN', 'Ownership is unknown', 'Verified property rights for the proposed term', 'Ownership and site rights are not evidenced.', ['Ownership/title or lease evidence']);
  }
  if (input.ownership === 'RENTED') {
    if (input.consent === 'DECLINED') {
      return trace(policy, 'PROPERTY', 'CONDITIONAL', 'Owner consent is declined', 'Written owner consent or a viable alternative', 'This site cannot proceed on the current consent state; this is not a universal renter exclusion.', ['Written property-owner consent or documented alternative']);
    }
    if (input.consent === 'PENDING') {
      return trace(policy, 'PROPERTY', 'CONDITIONAL', 'Owner consent is pending', 'Written property-owner consent', 'Explore the design, but do not treat consent as granted.', ['Written property-owner consent']);
    }
    if (input.consent === 'UNKNOWN') {
      return trace(policy, 'PROPERTY', 'UNKNOWN', 'Consent evidence is unavailable', 'Written property-owner consent', 'No consent state is evidenced.', ['Written property-owner consent']);
    }
    return input.propertyRightsVerified === true
      ? trace(policy, 'PROPERTY', 'PASS', 'Rented site rights verified', 'Verified rights for the proposed term', 'Recorded property evidence covers the proposed installation.')
      : trace(policy, 'PROPERTY', 'CONDITIONAL', 'Consent is marked granted but rights evidence is not verified', 'Verified rights for the proposed term', 'A simulated or unverified grant is not sufficient for commitment.', ['Lease and property-rights evidence']);
  }
  return input.propertyRightsVerified === true
    ? trace(policy, 'PROPERTY', 'PASS', 'Owned site rights verified', 'Verified property rights', 'Recorded evidence supports site rights.')
    : trace(policy, 'PROPERTY', 'CONDITIONAL', 'Ownership is assumed or unverified', 'Verified property rights', 'The demo ownership state is not title evidence.', ['Title or other property-rights evidence']);
}

function leaseTermTrace(input: PolicyEvaluationInput, policy: PolicyVersionRecord): PolicyRuleTrace | null {
  if (input.ownership !== 'RENTED') return null;
  if (input.leaseEnd === null || input.implementationDate === null || input.requestedContractYears === null) {
    return trace(policy, 'PROPERTY-TERM', 'UNKNOWN', 'Lease end, implementation date or contract term is unknown', 'Property rights cover the full contract term', 'The lease and proposed contract duration cannot be compared.', ['Lease end date and proposed contract term']);
  }
  const leaseEnd = Date.parse(`${input.leaseEnd}T00:00:00Z`);
  const start = new Date(`${input.implementationDate}T00:00:00Z`);
  if (!Number.isFinite(leaseEnd) || Number.isNaN(start.getTime())) {
    return trace(policy, 'PROPERTY-TERM', 'UNKNOWN', 'Lease or implementation date is invalid', 'Valid lease and implementation dates', 'Correct the date evidence before comparing contract terms.', ['Verified lease and implementation dates']);
  }
  start.setUTCFullYear(start.getUTCFullYear() + input.requestedContractYears);
  if (input.requestedContractYears > 0) start.setUTCDate(start.getUTCDate() - 1);
  const contractEnd = start.toISOString().slice(0, 10);
  return leaseEnd < Date.parse(`${contractEnd}T00:00:00Z`)
    ? trace(policy, 'PROPERTY-TERM', 'CONDITIONAL', `Lease ends ${input.leaseEnd}; contract ends ${contractEnd}`, 'Lease covers the full contract term or has a documented extension/termination arrangement', 'The current lease leaves a term gap that must be resolved before signing.', ['Lease extension, break clause or contract termination arrangement'])
    : trace(policy, 'PROPERTY-TERM', 'PASS', `Lease ends ${input.leaseEnd}; contract ends ${contractEnd}`, 'Lease covers the full contract term', 'The modeled lease term covers the proposed contract dates.');
}

function sourceCoverageTrace(policy: PolicyVersionRecord): PolicyRuleTrace | null {
  if (policy.verificationState === 'SOURCE_CHECKED_PARTIAL') {
    return trace(policy, 'SOURCE-COVERAGE', 'UNKNOWN', 'Canonical source checking is partial', 'Complete current clause and applicability review', 'The supplied policy record is a partial source review, not a complete executable rule pack.', ['Current clause-level legal and programme review']);
  }
  return trace(policy, 'SOURCE-COVERAGE', 'UNKNOWN', policy.verificationState, 'Reviewed current programme requirements', 'This policy record remains manual or legacy review.', ['Current source and applicability verification']);
}

function evaluateAtap(input: PolicyEvaluationInput, policy: PolicyVersionRecord): PolicyRuleTrace[] {
  const rules: PolicyRuleTrace[] = [];
  if (input.projectMode === 'FUTURE') {
    rules.push(trace(policy, 'ATAP-EXISTING', 'CONDITIONAL', 'Future development; no existing consumer is evidenced', 'Existing consumer and programme-specific application', 'Use as a planning pathway only; the future utility account and commissioning evidence are not present.', ['Future account and programme application evidence']));
  } else if (input.directTnbAccount === false || input.multiTenant === true) {
    rules.push(trace(policy, 'ATAP-EXISTING', 'FAIL', `direct account=${String(input.directTnbAccount)}, multi-tenant=${String(input.multiTenant)}`, 'Existing eligible consumer route', 'The supplied facts conflict with the canonical demo eligibility assumptions; assess another route.', ['Verified account and consumer arrangement']));
  } else if (input.directTnbAccount === null || input.multiTenant === null) {
    rules.push(trace(policy, 'ATAP-EXISTING', 'UNKNOWN', 'Account or tenancy evidence is missing', 'Existing eligible consumer route', 'Account type and tenancy applicability need review.', ['Utility account and tenancy evidence']));
  } else {
    rules.push(trace(policy, 'ATAP-EXISTING', 'PASS', 'Existing direct single-consumer route', 'Existing eligible consumer', 'Preliminary numeric screen only; this is not programme approval.'));
  }

  const knownCaps = [1000, input.networkCapKwac].filter((value): value is number => value !== null);
  if (input.meanOrDeclaredDemandKw !== null) knownCaps.push(input.meanOrDeclaredDemandKw);
  const knownCap = Math.min(...knownCaps);
  if (input.acCapacityKw === null || input.meanOrDeclaredDemandKw === null) {
    const exceedsKnownCap = input.acCapacityKw !== null && input.acCapacityKw > knownCap;
    rules.push(trace(policy, 'ATAP-AC', exceedsKnownCap ? 'FAIL' : 'UNKNOWN', input.acCapacityKw === null ? 'AC capacity unknown' : `${input.acCapacityKw} kWac`, 'At or below the applicable demand, programme and known network caps', exceedsKnownCap ? `AC capacity exceeds known cap ${knownCap} kWac.` : 'AC capacity or applicable demand evidence is incomplete.', ['Inverter nameplate and 12-month mean or declared maximum demand']));
  } else if (input.acCapacityKw > knownCap) {
    rules.push(trace(policy, 'ATAP-AC', 'FAIL', `${input.acCapacityKw} kWac`, `<= ${knownCap} kWac`, 'The modeled AC capacity exceeds a known programme, demand or network cap.', ['Revised capacity or verified exception evidence']));
  } else {
    rules.push(trace(policy, 'ATAP-AC', 'PASS', `${input.acCapacityKw} kWac`, `<= ${knownCap} kWac`, 'Numerical capacity check passes against currently known caps.'));
  }

  if (input.networkCapKwac !== null && input.connectionStudyVerified === true) {
    rules.push(trace(policy, 'ATAP-NETWORK', 'PASS', `${input.networkCapKwac} kWac network cap; connection study verified`, 'Verified network connection conditions', 'Network study evidence is recorded.'));
  } else if (input.connectionStudyVerified === false) {
    rules.push(trace(policy, 'ATAP-NETWORK', 'CONDITIONAL', input.networkCapKwac === null ? 'No network cap/study' : `Cap ${input.networkCapKwac} kWac; study incomplete`, 'Utility technical verification', 'No technical approval is inferred from the numerical screen.', ['Utility connection and engineering study']));
  } else {
    rules.push(trace(policy, 'ATAP-NETWORK', 'UNKNOWN', 'Network study or cap is unknown', 'Utility technical verification', 'A network constraint has not been confirmed.', ['Utility connection and engineering study']));
  }

  if (input.existingSolarProgramme === null) {
    rules.push(trace(policy, 'ATAP-EXISTING-SCHEME', 'UNKNOWN', 'Existing programme is unknown', 'Existing scheme and transition rules checked', 'An existing programme could affect eligibility or transition steps.', ['Existing scheme and contract evidence']));
  } else if (input.existingSolarProgramme !== 'NONE') {
    rules.push(trace(policy, 'ATAP-EXISTING-SCHEME', 'CONDITIONAL', input.existingSolarProgramme, 'Existing scheme exceptions and termination checked', 'The existing scheme requires a clause and contract review.', ['Existing programme contract and transition evidence']));
  } else {
    rules.push(trace(policy, 'ATAP-EXISTING-SCHEME', 'PASS', 'No existing solar programme recorded', 'Existing programme checked', 'No conflicting existing scheme is recorded in the scenario.'));
  }

  if (input.requestedContractYears === null) {
    rules.push(trace(policy, 'ATAP-TERM', 'UNKNOWN', 'Term unknown', 'No more than 10 years before compliant self-consumption', 'The modeled term has not been supplied.', ['Requested term and post-term operating plan']));
  } else if (input.requestedContractYears > 10) {
    rules.push(trace(policy, 'ATAP-TERM', 'FAIL', `${input.requestedContractYears} years`, '<= 10 years', 'The requested export arrangement exceeds the supplied canonical term assumption.', ['Revised term and applicable current scheme rules']));
  } else {
    rules.push(trace(policy, 'ATAP-TERM', 'PASS', `${input.requestedContractYears} years`, '<= 10 years before post-term self-consumption', 'The modeled term is within the supplied term assumption; later rules must be rechecked.'));
  }

  const validType = input.installationType === 'ROOFTOP' || input.installationType === 'CARPARK' || input.installationType === 'WALKWAY';
  rules.push(input.installationType === 'UNKNOWN'
    ? trace(policy, 'ATAP-TYPE', 'UNKNOWN', 'Installation type unknown', 'Rooftop or qualifying same-premise structure', 'Installation type and qualifying premises are not evidenced.', ['Site and installation type evidence'])
    : trace(policy, 'ATAP-TYPE', validType ? 'PASS' : 'FAIL', input.installationType, 'Rooftop or qualifying same-premise structure', validType ? 'The modeled type is within the supplied illustrative categories.' : 'Ground-mounted eligibility is not established by the supplied rule summary.', validType ? [] : ['Applicable scheme rule or alternative pathway evidence']));

  rules.push(propertyTrace(input, policy));
  const leaseRule = leaseTermTrace(input, policy);
  if (leaseRule) rules.push(leaseRule);
  return rules;
}

function evaluateSelco(input: PolicyEvaluationInput, policy: PolicyVersionRecord): PolicyRuleTrace[] {
  const rules = [trace(policy, 'SELCO-ZERO', 'PASS', 'Export arrangement is zero-export', 'No export to the grid', 'Surplus is curtailed in the energy model; this is not a technical approval.')];
  if (input.acCapacityKw !== null && input.acCapacityKw > 72 && input.connectionStudyVerified === false) {
    rules.push(trace(policy, 'SELCO-AC', 'CONDITIONAL', `${input.acCapacityKw} kWac`, 'Connection assessment above 72 kWac', 'A connection assessment is required under the supplied partial source summary.', ['Connection assessment and applicable technical evidence']));
  } else if (input.acCapacityKw !== null && input.acCapacityKw > 72 && input.connectionStudyVerified === null) {
    rules.push(trace(policy, 'SELCO-AC', 'UNKNOWN', `${input.acCapacityKw} kWac`, 'Connection assessment above 72 kWac', 'The required assessment evidence is not available.', ['Connection assessment evidence']));
  } else if (input.acCapacityKw === null) {
    rules.push(trace(policy, 'SELCO-AC', 'UNKNOWN', 'AC capacity unknown', 'Applicable connection assessment', 'Inverter capacity is required to determine the connection-study condition.', ['Inverter nameplate evidence']));
  } else {
    rules.push(trace(policy, 'SELCO-AC', 'PASS', `${input.acCapacityKw} kWac`, 'Applicable connection assessment', 'No >72 kWac trigger is identified from the supplied partial rule summary.'));
  }
  rules.push(propertyTrace(input, policy));
  const leaseRule = leaseTermTrace(input, policy);
  if (leaseRule) rules.push(leaseRule);
  return rules;
}

function evaluateGet(input: PolicyEvaluationInput, policy: PolicyVersionRecord): PolicyRuleTrace[] {
  const accountRule = input.directTnbAccount === true
    ? trace(policy, 'GET-ACCOUNT', 'PASS', 'Direct utility account recorded', 'Applicable direct account or verified alternative route', 'The direct route is only a preliminary screen.')
    : trace(policy, 'GET-ACCOUNT', 'UNKNOWN', input.directTnbAccount === false ? 'Non-direct account' : 'Account type unknown', 'Applicable direct account or verified alternative route', 'The Greenpath/non-direct route requires programme-specific verification.', ['Utility account and route eligibility evidence']);
  const rightsPass = input.getQuotaVerified === true && input.certificateRightsVerified === true;
  const rightsFail = input.getQuotaVerified === false || input.certificateRightsVerified === false;
  const rightsRule = trace(policy, 'GET-RIGHTS', rightsPass ? 'PASS' : rightsFail ? 'FAIL' : 'UNKNOWN', `quota=${String(input.getQuotaVerified)}, certificate=${String(input.certificateRightsVerified)}`, 'Verified subscription/quota and certificate rights', rightsPass ? 'Subscription and certificate-rights evidence are recorded.' : rightsFail ? 'The current route lacks a confirmed quota or certificate right.' : 'Quota, contract and mREC/certificate rights remain unverified.', rightsPass ? [] : ['Current quota/subscription contract and certificate-rights evidence']);
  return [accountRule, rightsRule];
}

function evaluateManualReview(policy: PolicyVersionRecord): PolicyRuleTrace[] {
  return [trace(policy, 'PROGRAM-REVIEW', 'UNKNOWN', policy.verificationState, 'Current programme eligibility and complete clause review', 'The canonical record does not contain a complete executable rule set; manual review is required.', ['Current programme terms and applicability evidence'])];
}

function screeningFromRules(rules: PolicyRuleTrace[]): Screening {
  if (rules.some((rule) => rule.status === 'FAIL')) return 'INELIGIBLE';
  if (rules.some((rule) => rule.status === 'CONDITIONAL')) return 'CONDITIONAL';
  if (rules.some((rule) => rule.status === 'UNKNOWN')) return 'INSUFFICIENT_EVIDENCE';
  return 'ELIGIBLE';
}

/** Evaluates a single canonical program while keeping screening separate from commitment readiness. */
export function evaluatePolicy(input: PolicyEvaluationInput, policy: PolicyVersionRecord): PolicyEvaluationResult {
  const ruleSet = policy.ruleSetId ?? policy.id;
  const rules = ruleSet === 'ATAP-2026' ? evaluateAtap(input, policy)
    : ruleSet === 'SELCO-2026' ? evaluateSelco(input, policy)
      : ruleSet === 'GET-2025' ? evaluateGet(input, policy)
        : evaluateManualReview(policy);
  const sourceTrace = sourceCoverageTrace(policy);
  if (sourceTrace) rules.push(sourceTrace);
  const screening = screeningFromRules(rules);
  const requiredEvidence = [...new Set(rules.flatMap((rule) => rule.requiredEvidence))];
  const prerequisites = [input.propertyRightsVerified, input.connectionStudyVerified, input.officialApprovalVerified, input.financingArranged, input.budgetFeasible];
  const readyToCommit = screening === 'ELIGIBLE' && prerequisites.every((value) => value === true) &&
    (input.ownership !== 'RENTED' || input.consent === 'GRANTED');
  return {
    policyId: policy.id,
    screening,
    readyToCommit,
    officialApproval: input.officialApprovalVerified === true ? 'EVIDENCE_RECORDED' : 'NOT_ASSERTED',
    ruleTrace: rules,
    requiredEvidence,
    blockers: rules.filter((rule) => rule.status === 'FAIL' || rule.status === 'CONDITIONAL' || rule.status === 'UNKNOWN').map((rule) => rule.ruleId),
    limitations: [
      'Screening is an illustrative preliminary evaluation, not a government or utility approval.',
      'Canonical policy sources are partial or marked for manual review; current clauses and site-specific requirements need human verification.',
    ],
  };
}

/** Detects explicit incompatibilities while preserving combinations with no reviewed rule as unknown. */
export function evaluateProgrammeCompatibility(policyIds: string[], registry: PolicyVersionRecord[]): PolicyCompatibilityResult {
  const selected = [...new Set(policyIds.map(id => registry.find(policy => policy.id === id)?.ruleSetId ?? id))];
  const conflicts: PolicyCompatibilityConflict[] = [];
  const unknowns: string[] = [];
  const knownIds = new Set(registry.map((policy) => policy.ruleSetId ?? policy.id));
  selected.filter((id) => !knownIds.has(id)).forEach((id) => unknowns.push(`No reviewed compatibility rule is available for ${id}.`));
  if (selected.includes('ATAP-2026') && selected.includes('SELCO-2026')) {
    conflicts.push({ policyIds: ['ATAP-2026', 'SELCO-2026'], explanation: 'ATAP export-enabled settlement and SELCO zero-export operation are alternative arrangements in this scenario model.' });
  }
  if (selected.includes('CRESS-2026') && selected.length > 1) {
    unknowns.push('CRESS compatibility with the selected programmes has not been reviewed in the canonical source record.');
  }
  if (selected.includes('ATAP-2026') && selected.includes('GET-2025')) {
    unknowns.push('ATAP and GET hybrid scheme/certificate compatibility is not verified for this scenario.');
  }
  if (selected.includes('ATAP-2026') && selected.includes('PPA-ATAP')) {
    unknowns.push('ATAP export rights and PPA investor/contract compatibility require case-specific review.');
  }
  if (selected.includes('NEM-LEGACY') && selected.includes('ATAP-2026')) {
    unknowns.push('Existing NEM contract and ATAP transition/termination conditions require case-specific review.');
  }
  const status: Screening = conflicts.length ? 'INELIGIBLE' : unknowns.length ? 'INSUFFICIENT_EVIDENCE' : 'ELIGIBLE';
  return { status, conflicts, unknowns };
}
