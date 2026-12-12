import type { Blocker, Role } from '@/contracts/domain';
import { calculateFinance, type FinanceInput, type FinanceResult, type FinancingModel } from '@/domain/finance/calculations';
import type { PanelLayoutValidation } from '@/domain/geometry/layout';
import type { SpatialEvidenceResult } from '@/domain/geometry/spatialEvidence';
import { evaluatePolicy, type PolicyCompatibilityResult, type PolicyEvaluationInput, type PolicyEvaluationResult, type PolicyVersionRecord } from '@/domain/policy/evaluation';

export interface P02Blocker extends Blocker {
  reason: string;
  dependencies: string[];
  supportedAlternatives: string[];
}

export interface BlockerEvaluationInput {
  projectId: string;
  scenarioId: string;
  revision: number;
  financingModel: FinancingModel;
  financeInput: FinanceInput;
  finance: FinanceResult;
  policyInput: PolicyEvaluationInput;
  policy: PolicyEvaluationResult;
  compatibility: PolicyCompatibilityResult;
  layout: PanelLayoutValidation | null;
  spatial: SpatialEvidenceResult | null;
}

export type CounterfactualChange =
  | { type: 'CONSENT_GRANTED' }
  | { type: 'CAPACITY'; capacityKwp: number; acCapacityKw: number }
  | { type: 'FINANCING_MODEL'; financingModel: FinancingModel }
  | { type: 'NETWORK_CAP'; networkCapKwac: number | null };

export interface CounterfactualResult {
  simulationId: string;
  counterfactual: true;
  change: CounterfactualChange;
  actualState: {
    revision: number;
    consent: PolicyEvaluationInput['consent'];
    capacityKwp: number | null;
    financingModel: FinancingModel;
    policyVersionId: string;
    blockerIds: string[];
  };
  simulatedPolicyInput: PolicyEvaluationInput;
  simulatedFinanceInput: FinanceInput;
  policyResult: PolicyEvaluationResult;
  financeResult: FinanceResult;
  simulatedBlockers: P02Blocker[];
  explanation: string;
  limitations: string[];
}

function slug(value: string): string {
  return value.toUpperCase().replace(/[^A-Z0-9]+/g, '-').replace(/^-|-$/g, '');
}

function rm(value: number): string {
  return value.toLocaleString('en-MY', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

function makeBlocker(
  context: BlockerEvaluationInput,
  code: string,
  category: string,
  reason: string,
  severity: Blocker['severity'],
  ownerRole: Role,
  requiredEvidence: string[],
  nextActions: string[],
  supportedAlternatives: string[],
  dependencies: string[] = [],
): P02Blocker {
  return {
    id: `BL-P02-${slug(code)}-${context.projectId}-${context.scenarioId}`,
    category,
    severity,
    status: 'OPEN',
    ownerRole,
    requiredEvidence: requiredEvidence.length ? [...new Set(requiredEvidence)] : ['Review current scenario evidence'],
    nextActions,
    affectedScenarioIds: [context.scenarioId],
    reason,
    dependencies,
    supportedAlternatives,
  };
}

/** Derives current blockers from scenario prerequisites; fixture blocker arrays are not used as truth. */
export function deriveScenarioBlockers(context: BlockerEvaluationInput): P02Blocker[] {
  const blockers: P02Blocker[] = [];
  const finance = context.finance;
  const policy = context.policy;
  const facts = context.policyInput;
  const policyRules = new Map(policy.ruleTrace.map((rule) => [rule.ruleId, rule]));

  if ((finance.fundingGapRm !== null && finance.fundingGapRm > 0) || finance.budgetFeasible === false) {
    const gap = finance.fundingGapRm ?? finance.upfrontRm;
    blockers.push(makeBlocker(context, 'BUDGET', 'Affordability',
      `The upfront requirement exceeds deployable capital${gap === null ? '' : ` by RM ${rm(gap)}`}.`,
      'BLOCKING', 'BUSINESS', ['Available cash, minimum operating reserve and approved investment budget'],
      ['Confirm available funds and reserve.', 'Reduce the system size or compare a different financing pathway.'],
      ['Compare a smaller system or PPA pathway.', 'Adjust investment timing or approved budget.'], ['financeInput']))
  }

  const propertyRule = policyRules.get('PROPERTY');
  if (propertyRule && propertyRule.status !== 'PASS') {
    const rented = facts.ownership === 'RENTED';
    blockers.push(makeBlocker(context, 'PROPERTY', 'Property rights and consent',
      propertyRule.explanation,
      propertyRule.status === 'UNKNOWN' ? 'REVIEW' : 'BLOCKING', rented ? 'LANDLORD' : 'BUSINESS', propertyRule.requiredEvidence,
      rented ? ['Request written owner consent.', 'Confirm lease duration, access, insurance and removal terms.'] : ['Verify title or other property-rights evidence.'],
      ['Simulate consent without changing the real consent record.', 'Explore a procurement-only or other non-installation route.'], ['propertyRights', 'consent']))
  }

  const leaseTermRule = policyRules.get('PROPERTY-TERM');
  if (leaseTermRule && leaseTermRule.status !== 'PASS') {
    blockers.push(makeBlocker(context, 'PROPERTY-TERM', 'Lease and contract term', leaseTermRule.explanation,
      leaseTermRule.status === 'UNKNOWN' ? 'REVIEW' : 'BLOCKING', 'LANDLORD', leaseTermRule.requiredEvidence,
      ['Confirm the lease end date and compare it with implementation and contract dates.', 'Document any extension, break clause or termination arrangement.'],
      ['Compare a shorter contract term or an alternative without site installation.'], ['leaseTerm', 'requestedContractYears']));
  }

  if ((context.financingModel === 'LOAN' || context.financingModel === 'MIXED') && facts.financingArranged !== true) {
    blockers.push(makeBlocker(context, 'FINANCE', 'Financing approval',
      'Illustrative loan economics are not a bank offer or confirmed financing arrangement.',
      'BLOCKING', 'FINANCE', ['Indicative or confirmed financing terms and lender review'],
      ['Request an indicative finance offer.', 'Review required documents and confirm terms with the finance provider.'],
      ['Compare PPA or cash alternatives.', 'Compare a smaller or staged installation.'], ['financingModel', 'systemCapex']))
  } else if (context.financingModel === 'PPA' && facts.financingArranged !== true) {
    blockers.push(makeBlocker(context, 'PPA-CONTRACT', 'PPA contract and investor terms',
      'PPA price, investor eligibility, export rights and contract terms remain illustrative.',
      'BLOCKING', 'PROVIDER', ['Investor and provider terms, contract, maintenance scope and end-of-term treatment'],
      ['Request a scoped provider proposal.', 'Review the contract term against lease and site rights.'],
      ['Compare a loan-funded SELCO option.', 'Retain procurement as a no-installation alternative.'], ['financingModel', 'propertyRights']))
  }

  if (context.compatibility.conflicts.length) {
    blockers.push(makeBlocker(context, 'POLICY-COMPATIBILITY', 'Policy compatibility',
      context.compatibility.conflicts.map((item) => item.explanation).join(' '),
      'BLOCKING', 'POLICY_ADMIN', ['Applicable programme compatibility and transition evidence'],
      ['Select one compatible export arrangement or obtain a reviewed compatibility decision.'],
      ['Compare ATAP and SELCO as separate alternatives.'], ['policyVersions']))
  } else if (context.compatibility.unknowns.length) {
    blockers.push(makeBlocker(context, 'POLICY-COMPATIBILITY', 'Policy compatibility',
      context.compatibility.unknowns.join(' '),
      'REVIEW', 'POLICY_ADMIN', ['Current programme compatibility evidence'],
      ['Request a clause-level compatibility review before commitment.'],
      ['Evaluate each programme as a separate scenario.'], ['policyVersions']))
  }

  const technicalRules = ['ATAP-NETWORK', 'SELCO-AC'].map((id) => policyRules.get(id)).filter((rule) => rule && rule.status !== 'PASS');
  if (technicalRules.length) {
    blockers.push(makeBlocker(context, 'TECHNICAL', 'Technical and grid study',
      technicalRules.map((rule) => rule!.explanation).join(' '),
      'BLOCKING', 'PROVIDER', technicalRules.flatMap((rule) => rule!.requiredEvidence),
      ['Obtain the relevant utility connection and professional engineering study.', 'Reevaluate the proposed AC capacity and export arrangement.'],
      ['Test a lower-capacity layout.', 'Compare a zero-export SELCO scenario where applicable.'], ['technicalStudy', 'acCapacity']))
  }

  const failedPolicyRules = ['ATAP-EXISTING', 'ATAP-AC', 'ATAP-TYPE'].map((id) => policyRules.get(id)).filter((rule) => rule?.status === 'FAIL');
  if (failedPolicyRules.length && !context.compatibility.conflicts.length) {
    blockers.push(makeBlocker(context, 'POLICY-ELIGIBILITY', 'Policy screening',
      failedPolicyRules.map((rule) => rule!.explanation).join(' '),
      'BLOCKING', 'POLICY_ADMIN', failedPolicyRules.flatMap((rule) => rule!.requiredEvidence),
      ['Review the applicable rule and input evidence.', 'Reevaluate after a supported alternative is selected.'],
      ['Assess a different programme or installation type.'], ['policyScreening']))
  }

  const certificateRule = policyRules.get('GET-RIGHTS');
  if (certificateRule && certificateRule.status !== 'PASS') {
    blockers.push(makeBlocker(context, 'CERTIFICATE', 'GET quota and certificate rights', certificateRule.explanation,
      'BLOCKING', 'BUSINESS', certificateRule.requiredEvidence,
      ['Verify subscription quota and certificate allocation with the relevant provider.'],
      ['Compare physical on-site pathways without a contractual claim.'], ['procurement', 'certificateRights']))
  }

  const sourceRule = policyRules.get('SOURCE-COVERAGE') ?? policyRules.get('PROGRAM-REVIEW');
  if (sourceRule && sourceRule.status !== 'PASS') {
    blockers.push(makeBlocker(context, 'POLICY-SOURCE', 'Policy source review', sourceRule.explanation,
      'REVIEW', 'POLICY_ADMIN', sourceRule.requiredEvidence,
      ['Verify the current source, clause and applicability with a qualified reviewer.'],
      ['Keep the pathway exploratory until the review is recorded.'], ['policySource']))
  }

  const capacityKwp = context.financeInput.energy.generation.capacityKwp;
  const geometryApplicable = capacityKwp === null || capacityKwp > 0;
  if (geometryApplicable && (context.layout === null || !context.layout.valid)) {
    blockers.push(makeBlocker(context, 'GEOMETRY', 'Layout geometry',
      context.layout === null ? 'No proposed layout is available for bounds and obstacle validation.' : `${context.layout.conflicts.length} layout conflict(s) need correction.`,
      context.layout === null ? 'REVIEW' : 'BLOCKING', 'PROVIDER',
      context.layout === null ? ['Proposed metre-based layout and geometry reference'] : context.layout.conflicts.map((conflict) => `${conflict.kind}: ${conflict.panelIds.join(', ')} (${conflict.geometryRef})`),
      context.layout === null ? ['Provide a proposed layout for validation.'] : ['Move or remove the affected panel(s), then rerun geometry validation.'],
      ['Reduce capacity or reposition panels within the safe roof bounds.'], ['geometry']))
  }

  if (geometryApplicable && context.spatial === null) {
    blockers.push(makeBlocker(context, 'SPATIAL-UNKNOWN', 'Spatial evidence', 'Building, land-use, hazard and authority layers have not been evaluated.',
      'REVIEW', 'PROVIDER', ['Applicable building, zoning, land-use and hazard evidence'],
      ['Request authorised spatial layers and professional site review.'], ['Continue with a clearly labeled planning-only scenario.'], ['spatialEvidence']));
  } else if (geometryApplicable && context.spatial) {
    for (const layer of context.spatial.layers.filter((item) => item.commitmentEffect !== 'NONE')) {
      const severity: Blocker['severity'] = layer.commitmentEffect === 'BLOCK' ? 'BLOCKING' : 'REVIEW';
      const owner: Role = ['FLOOD', 'ZONING', 'LAND_USE', 'HAZARD'].includes(layer.kind) ? 'DEVELOPER' : 'PROVIDER';
      blockers.push(makeBlocker(context, `SPATIAL-${layer.id}`, `Spatial ${layer.kind.toLowerCase()} evidence`, layer.explanation,
        severity, owner, [layer.sourceLabel, ...(layer.evidenceIds.length ? layer.evidenceIds : ['Applicable verified spatial evidence'])],
        severity === 'BLOCKING' ? ['Resolve the verified spatial conflict with a qualified reviewer.'] : ['Obtain or verify this spatial evidence; unknown is not a clear result.'],
        ['Explore alternative geometry or a different site only after evidence review.'], ['spatialEvidence', layer.id]));
    }
  }

  return blockers;
}

/** Runs a fresh draft evaluation against copied hypothetical inputs; actual facts and blocker records are never mutated. */
export function simulateCounterfactual(
  context: BlockerEvaluationInput,
  policyVersion: PolicyVersionRecord,
  change: CounterfactualChange,
): CounterfactualResult {
  let simulatedPolicyInput: PolicyEvaluationInput = { ...context.policyInput };
  let simulatedFinanceInput: FinanceInput = {
    ...context.financeInput,
    energy: { ...context.financeInput.energy, generation: { ...context.financeInput.energy.generation } },
    assumptions: { ...context.financeInput.assumptions },
  };
  let explanation = '';
  if (change.type === 'CONSENT_GRANTED') {
    simulatedPolicyInput = { ...simulatedPolicyInput, consent: 'GRANTED', propertyRightsVerified: true };
    explanation = 'Simulated written consent and property-rights evidence for this draft only; actual consent remains unchanged.';
  } else if (change.type === 'CAPACITY') {
    if (![change.capacityKwp, change.acCapacityKw].every(Number.isFinite) || change.capacityKwp < 0 || change.acCapacityKw < 0) {
      throw new RangeError('Counterfactual capacities must be finite and non-negative.');
    }
    simulatedPolicyInput = { ...simulatedPolicyInput, acCapacityKw: change.acCapacityKw };
    simulatedFinanceInput = {
      ...simulatedFinanceInput,
      systemCapexRm: undefined,
      energy: {
        ...simulatedFinanceInput.energy,
        inverterCapacityKwac: change.acCapacityKw,
        generation: { ...simulatedFinanceInput.energy.generation, capacityKwp: change.capacityKwp },
      },
    };
    explanation = `Recomputed a hypothetical ${change.capacityKwp} kWp DC / ${change.acCapacityKw} kWac pathway; saved capacity and layout remain unchanged.`;
  } else if (change.type === 'FINANCING_MODEL') {
    simulatedFinanceInput = {
      ...simulatedFinanceInput,
      financingModel: change.financingModel,
      energy: { ...simulatedFinanceInput.energy, exportArrangement: change.financingModel === 'PPA' ? 'SELCO' : simulatedFinanceInput.energy.exportArrangement },
    };
    explanation = `Recomputed with ${change.financingModel} terms as a draft; no financing or provider agreement is recorded.`;
  } else {
    if (change.networkCapKwac !== null && (!Number.isFinite(change.networkCapKwac) || change.networkCapKwac < 0)) {
      throw new RangeError('Network capacity must be null or finite and non-negative.');
    }
    simulatedPolicyInput = { ...simulatedPolicyInput, networkCapKwac: change.networkCapKwac };
    explanation = `Re-screened with a hypothetical ${change.networkCapKwac === null ? 'unknown' : `${change.networkCapKwac} kWac`} network cap; the policy draft and saved evaluation remain unchanged.`;
  }

  const policyResult = evaluatePolicy(simulatedPolicyInput, policyVersion);
  const financeResult = calculateFinance(simulatedFinanceInput);
  const simulatedContext: BlockerEvaluationInput = {
    ...context,
    revision: context.revision + 1,
    financingModel: simulatedFinanceInput.financingModel,
    financeInput: simulatedFinanceInput,
    finance: financeResult,
    policyInput: simulatedPolicyInput,
    policy: policyResult,
    layout: change.type === 'CAPACITY' ? null : context.layout,
  };
  const actualBlockers = deriveScenarioBlockers(context);
  return {
    simulationId: `SIM-${context.projectId}-${context.scenarioId}-${context.revision + 1}-${slug(change.type)}`,
    counterfactual: true,
    change,
    actualState: {
      revision: context.revision,
      consent: context.policyInput.consent,
      capacityKwp: context.financeInput.energy.generation.capacityKwp,
      financingModel: context.financingModel,
      policyVersionId: context.policy.policyId,
      blockerIds: actualBlockers.map((blocker) => blocker.id),
    },
    simulatedPolicyInput,
    simulatedFinanceInput,
    policyResult,
    financeResult,
    simulatedBlockers: deriveScenarioBlockers(simulatedContext),
    explanation,
    limitations: [
      'Counterfactual results are isolated draft simulations; no actual consent, contract, policy version, installed asset or historical blocker is changed.',
      'A simulated alternative remains conditional until its real evidence and approvals are recorded.',
    ],
  };
}
