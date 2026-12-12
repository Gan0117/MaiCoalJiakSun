import type { Blocker, Datum, ScenarioResult } from '@/contracts/domain';
import type { CanonicalFixture } from '@/contracts/fixture';
import { calculateEnergyBalance, calculatePhysicalEmissions, calculateTariffSettlement, type ExportArrangement } from '@/domain/energy/calculations';
import { calculateFinance, calculateFinanceSensitivities, type FinanceAssumptions, type FinanceInput, type FinancingModel } from '@/domain/finance/calculations';
import { deriveScenarioBlockers } from '@/domain/blockers/engine';
import { adaptFutureGeometry, calculatePanelGridCapacity, generatePanelGrid, validatePanelLayout, type PanelLayoutGeometry, type PanelLayoutValidation } from '@/domain/geometry/layout';
import { evaluateSpatialEvidence, type SpatialEvidenceResult } from '@/domain/geometry/spatialEvidence';
import { buildCanonicalPolicyRegistry, evaluatePolicy, evaluateProgrammeCompatibility, type PolicyEvaluationResult, type PolicyVersionRecord } from '@/domain/policy/evaluation';
import { rankPathways, type CandidateDimension, type DecisionCandidate, type RankingObjective } from '@/domain/optimisation/ranking';
import type { ScenarioDraftInput, ScenarioEvaluationBundle, PathwayEvaluationContext } from '@/services/contracts/ServiceAdapter';

interface CanonicalAssetInput {
  capacityKwp?: number;
  acCapacityKw?: number;
  state?: 'INSTALLED' | 'PROPOSED' | 'DECOMMISSION_PROPOSED';
}

interface CanonicalScenarioInput {
  projectId: string;
  siteId: string;
  scenarioId: string;
  mode: 'EXISTING' | 'FUTURE';
  assets: CanonicalAssetInput[];
  objective: string;
  financingModel: FinancingModel;
  policyVersionIds: string[];
  overrides: { weatherFactor?: number; includeHypotheticalCredits?: boolean; procurementAnnualKwh?: number; systemCapexRm?: number | null };
  horizonYears: number;
  implementationDate: string | null;
}

type ProjectionFixture = Pick<CanonicalFixture, 'sites' | 'sources' | 'geometry' | 'geometryFuture' | 'tariffVersion' | 'futureDemandCases'> & {
  assumptions: {
    annualSpecificYield: number;
    monthlySpecificYield: number[];
    avoidableRateRmPerKwh: number;
    nonAvoidableMonthlyRm: number;
    hypotheticalSmpRmPerKwh: number;
    getPremiumRmPerKwh: number;
    ppaRmPerKwh: number;
    capexRmPerKwp: number;
    omFraction: number;
    degradationFraction: number;
    discountRate: number;
    loanFraction: number;
    loanAnnualRate: number;
    loanMonths: number;
    atapYears: number;
    ppaYears: number;
    getYears: number;
    getRenewalScenario: boolean;
    gridFactorKgPerKwh: number;
    replacementYear: number;
    replacementRmPerKwp: number;
    moduleW: number;
    yearHorizon: number;
  };
  policyVersions: unknown[];
  scenarioInputs: CanonicalScenarioInput[];
  scenarioSnapshots: { id?: string; input: CanonicalScenarioInput; result: ScenarioResult; status?: string; simulated?: boolean }[];
  monthlyByScenario: Record<string, { demandKwh: number }[]>;
  siteContext: Record<string, { directTnbAccount: boolean | null; multiTenant: boolean | null; existingSolarProgramme?: string | null; actualEngineeringVerified: boolean; leaseEnd?: string | null; implementationDate?: string }>;
  futureDemandCases: CanonicalFixture['futureDemandCases'];
};

const fixtureView = (fixture: CanonicalFixture): ProjectionFixture => fixture as unknown as ProjectionFixture;

function canonicalInput(fixture: ProjectionFixture, projectId: string, scenarioId: string): CanonicalScenarioInput | null {
  const fromCollection = fixture.scenarioInputs.find((item) => item.projectId === projectId && item.scenarioId === scenarioId);
  if (fromCollection) return fromCollection;
  // C-ORIGINAL is intentionally resolved from SNAP-C-001, not a flat financial scenario row.
  return fixture.scenarioSnapshots.find((item) => item.input.projectId === projectId && item.input.scenarioId === scenarioId)?.input ?? null;
}

function exportArrangement(input: CanonicalScenarioInput): ExportArrangement {
  if (input.policyVersionIds.includes('SELCO-2026') || input.financingModel === 'PPA') return 'SELCO';
  if (input.policyVersionIds.includes('ATAP-2026')) return 'ATAP';
  return 'NO_EXPORT';
}

function policyFacts(fixture: ProjectionFixture, input: CanonicalScenarioInput): ScenarioDraftInput['policyInput'] {
  const site = fixture.sites.find((item) => item.id === input.siteId);
  const context = fixture.siteContext[input.siteId];
  if (!site) throw new RangeError(`No site found for ${input.siteId}.`);
  const num = site.maxDemandKw.value;
  const ownership = site.ownership.value ?? 'UNKNOWN';
  const consent = site.consent.value ?? 'UNKNOWN';
  return {
    projectMode: input.mode,
    directTnbAccount: context?.directTnbAccount ?? null,
    multiTenant: context?.multiTenant ?? null,
    ownership,
    consent,
    leaseEnd: context?.leaseEnd ?? site.leaseEnd.value,
    implementationDate: input.implementationDate ?? context?.implementationDate ?? null,
    requestedContractYears: input.financingModel === 'PPA' ? fixture.assumptions.ppaYears : fixture.assumptions.atapYears,
    acCapacityKw: input.assets.find((asset) => asset.acCapacityKw !== undefined)?.acCapacityKw ?? 0,
    meanOrDeclaredDemandKw: num,
    networkCapKwac: null,
    installationType: 'ROOFTOP',
    existingSolarProgramme: context?.existingSolarProgramme ?? null,
    connectionStudyVerified: context ? context.actualEngineeringVerified : null,
    propertyRightsVerified: false,
    officialApprovalVerified: false,
    financingArranged: false,
    budgetFeasible: null,
    getQuotaVerified: null,
    certificateRightsVerified: null,
  };
}

/** Projects frozen canonical input records into P02's editable domain contract. */
export function projectCanonicalScenario(fixtureInput: CanonicalFixture, projectId: string, scenarioId: string): ScenarioDraftInput | null {
  const fixture = fixtureView(fixtureInput);
  const record = canonicalInput(fixture, projectId, scenarioId);
  if (!record) return null;
  const site = fixture.sites.find((item) => item.id === record.siteId);
  if (!site) return null;
  const assumptions = fixture.assumptions;
  const pv = record.assets.find((asset) => asset.capacityKwp !== undefined);
  const capacityKwp = pv?.capacityKwp ?? 0;
  const monthly = fixture.monthlyByScenario[scenarioId];
  let annualDemand = site.annualDemandKwh.value;
  if (record.mode === 'FUTURE') {
    annualDemand = fixture.futureDemandCases.find((item) => item.demandKwh === annualDemand)?.demandKwh ?? fixture.futureDemandCases[1]?.demandKwh ?? annualDemand;
  }
  const monthlyDemand = monthly?.map((item) => item.demandKwh) ?? (annualDemand === null ? null : Array(12).fill(annualDemand / 12));
  const financeInput: FinanceInput = {
    energy: {
      annualDemandKwh: annualDemand,
      monthlyDemandKwh: monthlyDemand,
      renewableTargetPct: site.renewableTargetPct.value,
      inverterCapacityKwac: pv?.acCapacityKw ?? 0,
      roofConstraints: { usableRoofAreaM2: site.roofUsableAreaM2.value, minimumAreaM2PerKwp: null },
      generation: {
        capacityKwp,
        method: 'SPECIFIC_YIELD',
        monthlySpecificYieldKwhPerKwp: [...assumptions.monthlySpecificYield],
        annualSpecificYieldKwhPerKwp: assumptions.annualSpecificYield,
        weatherFactor: record.overrides.weatherFactor ?? 1,
        degradationFraction: assumptions.degradationFraction,
        operatingPeriodYears: record.horizonYears,
      },
      exportArrangement: exportArrangement(record),
      yearIndex: 1,
      calendarYear: record.mode === 'FUTURE' ? 2029 : 2027,
      atapTermYears: assumptions.atapYears,
    },
    financingModel: record.financingModel,
    systemCapexRm: record.overrides.systemCapexRm,
    financingCashRm: site.availableCashRm.value,
    operatingReserveRm: site.reserveRm.value,
    approvedEquityBudgetRm: site.budgetRm.value,
    assumptions: {
      capexRmPerKwp: assumptions.capexRmPerKwp,
      annualOmFraction: assumptions.omFraction,
      annualDegradationFraction: assumptions.degradationFraction,
      discountRate: assumptions.discountRate,
      loanFraction: assumptions.loanFraction,
      loanAnnualRate: assumptions.loanAnnualRate,
      loanMonths: assumptions.loanMonths,
      replacementYear: assumptions.replacementYear,
      replacementRmPerKwp: assumptions.replacementRmPerKwp,
      avoidableRateRmPerKwh: fixture.tariffVersion.avoidableRate,
      nonAvoidableMonthlyRm: fixture.tariffVersion.otherMonthly,
      hypotheticalSmpRmPerKwh: assumptions.hypotheticalSmpRmPerKwh,
      ppaRateRmPerKwh: assumptions.ppaRmPerKwh,
      ppaTermYears: assumptions.ppaYears,
      procurementPremiumRmPerKwh: assumptions.getPremiumRmPerKwh,
      procurementAnnualKwh: record.overrides.procurementAnnualKwh ?? 0,
      procurementTermYears: assumptions.getYears,
      procurementRenews: assumptions.getRenewalScenario,
      horizonYears: record.horizonYears,
      atapTermYears: assumptions.atapYears,
      tariffVersionId: fixture.tariffVersion.id,
    } satisfies FinanceAssumptions,
    includeHypotheticalCredits: record.overrides.includeHypotheticalCredits ?? false,
  };
  return {
    identity: { projectId, scenarioId },
    projectMode: record.mode,
    objective: record.objective === 'low_upfront' ? 'LOW_UPFRONT' : record.objective === 'no_installation' ? 'TARGET' : 'LIFECYCLE_VALUE',
    financeInput,
    policyInput: policyFacts(fixture, record),
    policyVersionIds: [...record.policyVersionIds],
    spatialLayers: [
      { id: 'PBT-ZONING', kind: 'ZONING', dataState: 'UNKNOWN', quality: 'MISSING', sourceLabel: 'Authorised PBT zoning GIS not supplied', evidenceIds: [] },
      { id: 'FLOOD', kind: 'FLOOD', dataState: 'UNKNOWN', quality: 'MISSING', sourceLabel: 'Verified flood layer not supplied', evidenceIds: [] },
    ],
  };
}

function mapGeometry(fixture: ProjectionFixture, mode: 'EXISTING' | 'FUTURE'): PanelLayoutGeometry {
  if (mode === 'FUTURE') return adaptFutureGeometry(fixture.geometryFuture);
  const geometry = fixture.geometry;
  return {
    id: geometry.id,
    units: geometry.units,
    usableRoofRectXZ: [...geometry.usableRoofRectXZ],
    roofY: geometry.roofY,
    panelWidthM: geometry.panelWidthM,
    panelLengthM: geometry.panelLengthM,
    pitchX: geometry.pitchX,
    pitchZ: geometry.pitchZ,
    columns: geometry.columns,
    rows: geometry.rows,
    obstacleRectsXZ: [...geometry.obstacleRectsXZ],
  };
}

function makeLayout(fixture: ProjectionFixture, input: ScenarioDraftInput): { geometry: PanelLayoutGeometry | null; layout: PanelLayoutValidation | null } {
  const capacity = input.financeInput.energy.generation.capacityKwp;
  if (capacity === null || capacity <= 0) return { geometry: null, layout: null };
  const geometry = mapGeometry(fixture, input.projectMode);
  const count = Math.ceil(capacity * 1000 / fixture.assumptions.moduleW);
  let layout: PanelLayoutValidation;
  if (input.layoutDraft) {
    const supplied = input.layoutDraft;
    if (supplied.geometryId !== geometry.id || supplied.moduleW !== fixture.assumptions.moduleW || Math.abs(supplied.panels.length * supplied.moduleW / 1000 - capacity) > 1e-6) {
      throw new RangeError('Layout geometry, panel rating/count and evaluated capacity must agree.');
    }
    layout = validatePanelLayout(geometry, supplied.panels);
  } else {
    const max = calculatePanelGridCapacity(geometry, fixture.assumptions.moduleW).maxPanels;
    if (count > max) return { geometry, layout: { geometryRef: geometry.id, valid: false, checkedPanels: 0, conflicts: [{ kind: 'ROOF_AREA_CAPACITY', panelIds: [], geometryRef: geometry.id, detail: 'Requested capacity exceeds the supported roof grid.' }] } };
    layout = validatePanelLayout(geometry, generatePanelGrid(geometry, count, `PV-${input.projectMode}`));
  }
  const available = input.financeInput.energy.roofConstraints?.usableRoofAreaM2;
  const occupied = count * geometry.panelWidthM * geometry.panelLengthM;
  if (available != null && occupied > available) {
    layout.valid = false;
    layout.conflicts.push({ kind: 'ROOF_AREA_CAPACITY', panelIds: [], geometryRef: geometry.id, detail: `Panel surface area ${occupied} m² exceeds the supplied usable roof ${available} m²; revised geometry and engineering evidence are required.` });
  }
  return { geometry, layout };
}

function statusRank(status: PolicyEvaluationResult['screening']): number {
  return status === 'INELIGIBLE' ? 4 : status === 'INSUFFICIENT_EVIDENCE' ? 3 : status === 'CONDITIONAL' ? 2 : 1;
}

function mergePolicyResults(results: PolicyEvaluationResult[]): PolicyEvaluationResult {
  if (!results.length) return {
    policyId: 'NO-PROGRAMME-SELECTED', screening: 'INSUFFICIENT_EVIDENCE', readyToCommit: false, officialApproval: 'NOT_ASSERTED',
    ruleTrace: [], requiredEvidence: ['Select and verify an applicable policy/programme'], blockers: ['POLICY-UNSELECTED'],
    limitations: ['No programme was selected; policy screening is unavailable.'],
  };
  const worst = [...results].sort((a, b) => statusRank(b.screening) - statusRank(a.screening))[0];
  return {
    ...worst,
    policyId: results.map((item) => item.policyId).join('+'),
    readyToCommit: results.every((item) => item.readyToCommit),
    ruleTrace: results.flatMap((item) => item.ruleTrace),
    requiredEvidence: [...new Set(results.flatMap((item) => item.requiredEvidence))],
    blockers: [...new Set(results.flatMap((item) => item.blockers))],
    limitations: [...new Set(results.flatMap((item) => item.limitations))],
  };
}

function datum<T>(value: T | null, unit: string, label: string): Datum<T> {
  return {
    value,
    unit,
    evidence: { id: value === null ? 'E-P02-MISSING' : 'E-P02-MODEL', quality: value === null ? 'MISSING' : 'ASSUMED', origin: value === null ? 'DEMO' : 'MODEL', sourceLabel: value === null ? 'No sufficient value supplied' : label, assumptions: value === null ? undefined : ['Synthetic demo inputs; model output is illustrative.'] },
  };
}

function scenarioChanges(fixture: CanonicalFixture, projectId: string, scenarioId: string, draft: ScenarioDraftInput, finance: ReturnType<typeof calculateFinance>): string[] {
  const canonical = projectCanonicalScenario(fixture, projectId, scenarioId);
  if (!canonical) return ['No canonical input is available for comparison.'];
  function differences(before: unknown, after: unknown, path = ''): string[] {
    if (JSON.stringify(before) === JSON.stringify(after)) return [];
    if (before && after && typeof before === 'object' && typeof after === 'object' && !Array.isArray(before) && !Array.isArray(after)) {
      const b = before as Record<string, unknown>, a = after as Record<string, unknown>;
      return [...new Set([...Object.keys(b), ...Object.keys(a)])].flatMap(key => differences(b[key], a[key], path ? `${path}.${key}` : key));
    }
    const display = (value: unknown) => value === null ? 'Unknown' : value === undefined ? 'Derived/default' : Array.isArray(value) ? `array (${value.length} entries)` : String(value);
    return [`${path}: ${display(before)} → ${display(after)}.`];
  }
  const edits = differences({ energy: canonical.financeInput.energy, assumptions: canonical.financeInput.assumptions, financingModel: canonical.financeInput.financingModel, availableCashRm: canonical.financeInput.financingCashRm, operatingReserveRm: canonical.financeInput.operatingReserveRm, approvedBudgetRm: canonical.financeInput.approvedEquityBudgetRm, policy: canonical.policyInput, policyVersionIds: canonical.policyVersionIds },
    { energy: draft.financeInput.energy, assumptions: draft.financeInput.assumptions, financingModel: draft.financeInput.financingModel, availableCashRm: draft.financeInput.financingCashRm, operatingReserveRm: draft.financeInput.operatingReserveRm, approvedBudgetRm: draft.financeInput.approvedEquityBudgetRm, policy: draft.policyInput, policyVersionIds: draft.policyVersionIds });
  if (!edits.length && !draft.layoutDraft) return ['Canonical numerical assumptions are unchanged; evidence and revision remain attached to this evaluation.'];
  const base = calculateFinance(canonical.financeInput);
  const money = (value: number | null) => value === null ? 'Unknown' : `RM ${value.toFixed(2)}`;
  return [...edits, ...(draft.layoutDraft ? [`Validated the supplied ${draft.layoutDraft.panels.length}-panel layout rather than an automatic fixture grid.`] : []),
    `Year-one net benefit: ${money(base.yearOneNetBenefitRm)} → ${money(finance.yearOneNetBenefitRm)}; NPV: ${money(base.npvRm)} → ${money(finance.npvRm)}. Changes are compared with canonical scenario inputs, not an approved commitment.`];
}

/** Runs the single deterministic P02 bundle used by all application screens. */
export function evaluateP02Scenario(
  fixtureInput: CanonicalFixture,
  projectId: string,
  scenarioId: string,
  revision: number,
  inputHash: string,
  draft: ScenarioDraftInput,
  additionalPolicyVersions: PolicyVersionRecord[] = [],
): ScenarioEvaluationBundle {
  const fixture = fixtureView(fixtureInput);
  const energy = (awaitlessEnergy(draft));
  const finance = calculateFinance(draft.financeInput);
  const sensitivities = calculateFinanceSensitivities(draft.financeInput);
  const tariff = calculateTariffSettlement(energy, {
    versionId: draft.financeInput.assumptions.tariffVersionId ?? fixture.tariffVersion.id,
    avoidableEnergyRateRmPerKwh: draft.financeInput.assumptions.avoidableRateRmPerKwh,
    nonAvoidableMonthlyRm: draft.financeInput.assumptions.nonAvoidableMonthlyRm,
    inverterCapacityKwac: draft.financeInput.energy.inverterCapacityKwac,
    hypotheticalSmpRmPerKwh: draft.financeInput.assumptions.hypotheticalSmpRmPerKwh,
    verifiedCreditEvidenceConfirmed: draft.financeInput.assumptions.verifiedCreditEvidenceConfirmed,
    verifiedExportRateRmPerKwh: draft.financeInput.assumptions.verifiedExportRateRmPerKwh,
    creditMode: draft.financeInput.includeHypotheticalCredits ? 'HYPOTHETICAL_SENSITIVITY' : 'BASE',
  });
  const emissions = calculatePhysicalEmissions(energy.annualSelfUseKwh, fixture.assumptions.gridFactorKgPerKwh);
  const registry = [...buildCanonicalPolicyRegistry(fixture.policyVersions, fixture.sources), ...additionalPolicyVersions];
  const policyVersions = draft.policyVersionIds.map((id) => registry.find((item) => item.id === id)).filter((item): item is PolicyVersionRecord => !!item);
  const policyResults = policyVersions.map((version) => evaluatePolicy({ ...draft.policyInput, budgetFeasible: finance.budgetFeasible }, version));
  const policy = mergePolicyResults(policyResults);
  const compatibility = evaluateProgrammeCompatibility(draft.policyVersionIds, registry);
  const { geometry, layout } = makeLayout(fixture, draft);
  const spatial: SpatialEvidenceResult | null = draft.financeInput.energy.generation.capacityKwp && draft.financeInput.energy.generation.capacityKwp > 0
    ? evaluateSpatialEvidence(layout, draft.spatialLayers)
    : null;
  const blockerContext = {
    projectId, scenarioId, revision, financingModel: finance.financingModel, financeInput: draft.financeInput, finance,
    policyInput: { ...draft.policyInput, budgetFeasible: finance.budgetFeasible }, policy, compatibility, layout, spatial,
  };
  const blockers = deriveScenarioBlockers(blockerContext);
  const snapshot = fixture.scenarioSnapshots.find((item) => item.input.projectId === projectId && item.input.scenarioId === scenarioId);
  const combinedScreening = compatibility.status === 'INELIGIBLE' ? 'INELIGIBLE'
    : statusRank(policy.screening) >= statusRank(compatibility.status) ? policy.screening : compatibility.status;
  const readyToCommit = policy.readyToCommit && compatibility.status === 'ELIGIBLE' && blockers.every((blocker) => blocker.severity !== 'BLOCKING');
  const limitations = [...new Set([
    ...(draft.inputLimitations ?? []),
    ...energy.limitations,
    ...tariff.creditLimitations,
    ...finance.limitations,
    ...policy.limitations,
    ...compatibility.unknowns,
    ...(spatial?.limitations ?? []),
    'Policy screening is not a government or utility approval; technical and property evidence remain site-specific.',
  ])];
  const ruleChecks = policy.ruleTrace.map((trace) => ({
    ruleId: trace.ruleId,
    versionId: trace.versionId,
    status: trace.status as 'PASS' | 'FAIL' | 'UNKNOWN' | 'CONDITIONAL',
    actual: trace.actual,
    expected: trace.expected,
    explanation: trace.explanation,
    evidenceIds: [...trace.evidenceIds],
  }));
  const result: ScenarioResult = {
    projectId,
    scenarioId,
    revision,
    evaluatedAt: new Date().toISOString(),
    calculationVersion: 'p02-decision-1.0.0',
    screening: combinedScreening,
    readyToCommit,
    budgetFeasible: finance.budgetFeasible ?? undefined,
    capacityKwp: datum(draft.financeInput.energy.generation.capacityKwp, 'kWp', 'P02 energy model'),
    annualGenerationKwh: datum(energy.annualDeliveredGenerationKwh, 'kWh', 'P02 energy model'),
    potentialGenerationKwh: datum(energy.annualPotentialGenerationKwh, 'kWh', 'P02 energy model'),
    selfUseKwh: datum(energy.annualSelfUseKwh, 'kWh', 'P02 energy model'),
    exportKwh: datum(energy.annualExportKwh, 'kWh', 'P02 energy model'),
    curtailmentKwh: datum(energy.annualCurtailmentKwh, 'kWh', 'P02 energy model'),
    gridImportKwh: datum(energy.annualGridImportKwh, 'kWh', 'P02 energy model'),
    renewableSharePct: datum(energy.renewableSharePct, '%', 'P02 physical on-site energy model'),
    contractualClaimPct: datum(energy.annualDemandKwh === null || energy.annualDemandKwh === 0 ? null : Math.min(100, (finance.timeline[0]?.conditionalProcurementKwh ?? 0) / energy.annualDemandKwh * 100), '%', 'Conditional procurement claim; certificate and quota rights require review'),
    upfrontRm: datum(finance.upfrontRm, 'MYR', 'P02 lifecycle finance model'),
    monthlyDebtRm: datum(finance.monthlyDebtRm, 'MYR/month', 'P02 amortization model'),
    annualNetRm: datum(finance.yearOneNetBenefitRm, 'MYR/year', 'P02 lifecycle finance model'),
    npvRm: datum(finance.npvRm, 'MYR', 'P02 lifecycle finance model'),
    paybackYears: datum(finance.paybackYears, 'years', 'P02 lifecycle finance model'),
    irRPercent: datum(finance.irrPercent, '%', 'P02 lifecycle finance model'),
    annualCashflows: finance.annualCashflows,
    ruleChecks,
    blockers: blockers as Blocker[],
    changeExplanation: [`Evaluated ${projectId}/${scenarioId} at revision ${revision} with ${inputHash}.`, ...scenarioChanges(fixtureInput, projectId, scenarioId, draft, finance)],
    limitations,
  };
  return {
    projectId, scenarioId, revision, inputHash, scenarioInput: draft, calculationVersion: 'p02-decision-1.0.0', result,
    energy, tariff, emissions, finance, sensitivities, policy, policyResults, policyVersions, compatibility, blockers, layout, geometry, spatial,
    historicalSnapshot: snapshot ? {
      snapshotId: snapshot.id ?? `SNAP-${scenarioId}`,
      status: snapshot.status ?? 'SAVED',
      simulated: snapshot.simulated ?? false,
      installedAssetCount: snapshot.input.assets.filter((asset) => asset.state === 'INSTALLED').length,
    } : null,
    limitations,
  };
}

function awaitlessEnergy(input: ScenarioDraftInput) {
  // Kept as one shared call site so yearly finance and the assessment bundle use identical energy inputs.
  return importEnergy(input.financeInput.energy);
}

function importEnergy(input: FinanceInput['energy']) {
  return calculateEnergyBalance(input);
}

function dimension(status: CandidateDimension['status'], summary: string, evidenceIds: string[] = []): CandidateDimension {
  return { status, summary, evidenceIds };
}

export function rankFixturePathways(fixtureInput: CanonicalFixture, projectId: string, objective: RankingObjective, context?: PathwayEvaluationContext, additionalPolicyVersions: PolicyVersionRecord[] = []) {
  const fixture = fixtureView(fixtureInput);
  const records = fixture.scenarioInputs.filter((item) => item.projectId === projectId);
  const evaluations = records.map((record) => {
    let draft = projectCanonicalScenario(fixtureInput, projectId, record.scenarioId);
    if (draft && context) {
      const current = context.input;
      if (record.scenarioId === context.scenarioId) draft = structuredClone(current);
      else {
        draft.financeInput.financingCashRm = current.financeInput.financingCashRm;
        draft.financeInput.operatingReserveRm = current.financeInput.operatingReserveRm;
        draft.financeInput.approvedEquityBudgetRm = current.financeInput.approvedEquityBudgetRm;
        const energy = draft.financeInput.energy;
        energy.annualDemandKwh = current.financeInput.energy.annualDemandKwh;
        energy.monthlyDemandKwh = current.financeInput.energy.monthlyDemandKwh;
        energy.renewableTargetPct = current.financeInput.energy.renewableTargetPct;
        energy.roofConstraints = current.financeInput.energy.roofConstraints;
        energy.calendarYear = current.financeInput.energy.calendarYear;
        draft.financeInput.assumptions = { ...current.financeInput.assumptions, procurementAnnualKwh: draft.financeInput.assumptions.procurementAnnualKwh };
        draft.policyInput = { ...current.policyInput, acCapacityKw: draft.policyInput.acCapacityKw, requestedContractYears: draft.policyInput.requestedContractYears };
        draft.spatialLayers = current.spatialLayers;
      }
    }
    return draft ? evaluateP02Scenario(fixtureInput, projectId, record.scenarioId, 1, `FIXTURE:${record.scenarioId}`, draft, additionalPolicyVersions) : null;
  }).filter((item): item is ScenarioEvaluationBundle => !!item);
  const candidates: DecisionCandidate[] = evaluations.map((evaluation) => {
    const id = evaluation.scenarioId;
    const kind: DecisionCandidate['kind'] = id === 'P-BASE' ? 'BASELINE'
      : id === 'P-QUOTE-B' ? 'INCOMPLETE_QUOTE'
        : ['P-LOAN-WORST', 'P-LOAN-BEST', 'P-LOAN-CREDIT'].includes(id) ? 'SENSITIVITY'
          : id === 'P-PPA' ? 'PPA' : id === 'P-GET' ? 'PROCUREMENT' : id === 'P-HYBRID' ? 'HYBRID' : 'ON_SITE';
    const technology = evaluation.energy.annualPotentialGenerationKwh !== null && evaluation.energy.annualPotentialGenerationKwh > 0;
    const status = evaluation.result.screening === 'ELIGIBLE' ? 'SUPPORTED' : evaluation.result.screening === 'INELIGIBLE' ? 'INSUFFICIENT_EVIDENCE' : 'CONDITIONAL';
    const policies = evaluation.policyResults;
    return {
      scenarioId: id,
      label: id.replaceAll('-', ' '),
      kind,
      dimensions: {
        technology: dimension(technology ? 'CONDITIONAL' : 'NOT_APPLICABLE', technology ? 'Solar generation is modeled from canonical synthetic resource assumptions.' : 'No on-site generation asset is proposed.', technology ? ['ASSUME-01'] : []),
        regulation: dimension(status, policies.map((item) => `${item.policyId}: ${item.screening.toLowerCase()}`).join('; ') || 'No policy selected.', policies.flatMap((item) => item.ruleTrace.flatMap((rule) => rule.evidenceIds))),
        funding: dimension(evaluation.finance.status === 'COMPUTED' ? status : 'INSUFFICIENT_EVIDENCE', `${evaluation.finance.financingModel}; upfront ${evaluation.finance.upfrontRm === null ? 'unknown' : `RM ${evaluation.finance.upfrontRm.toFixed(2)}`}.`),
        procurement: dimension(evaluation.scenarioInput.financeInput.financingModel === 'PROCUREMENT' ? 'CONDITIONAL' : id === 'P-HYBRID' ? 'CONDITIONAL' : 'NOT_APPLICABLE', id === 'P-GET' || id === 'P-HYBRID' ? 'Procurement rights and certificate evidence remain pending.' : 'No separate procurement volume selected.'),
        incentives: dimension('NOT_APPLICABLE', 'No incentive is included in the base financial case.'),
      },
      screening: evaluation.result.screening,
      readyToCommit: evaluation.result.readyToCommit,
      upfrontRm: evaluation.finance.upfrontRm,
      yearOneNetBenefitRm: evaluation.finance.yearOneNetBenefitRm,
      npvRm: evaluation.finance.npvRm,
      targetClaimPct: id === 'P-GET' || id === 'P-HYBRID'
        ? evaluation.energy.annualDemandKwh ? Math.min(100, (evaluation.scenarioInput.financeInput.assumptions.procurementAnnualKwh / evaluation.energy.annualDemandKwh) * 100 + (id === 'P-HYBRID' ? evaluation.energy.renewableSharePct ?? 0 : 0)) : null
        : evaluation.energy.renewableSharePct,
      procurementPremiumRm: evaluation.finance.timeline[0]?.procurementPremiumRm ?? 0,
      budgetFeasible: evaluation.finance.budgetFeasible,
      geometryValid: evaluation.layout?.valid ?? (kind === 'PROCUREMENT' || kind === 'BASELINE' ? null : false),
      hardConstraintFailures: [
        ...evaluation.compatibility.conflicts.map((item) => item.explanation),
        ...evaluation.policyResults.flatMap((item) => item.ruleTrace.filter((rule) => rule.status === 'FAIL').map((rule) => rule.explanation)),
        ...(evaluation.layout && !evaluation.layout.valid ? ['Confirmed layout geometry conflict'] : []),
      ],
    };
  });
  const unsupported = [
    ['ALT-CARPORT', 'Carport solar', 'Parking area, shading, structural, land-use and provider quotation evidence is not supplied.'],
    ['ALT-GROUND-SOLAR', 'Ground-mounted solar', 'Cadastral parcel, land-use, connection and engineering resource evidence is not supplied.'],
    ['ALT-BATTERY', 'Solar plus battery', 'Interval load, dispatch, battery quotation, degradation and tariff value inputs are not supplied.'],
    ['ALT-WIND', 'Wind generation', 'Site-specific wind resource and technology quotation evidence are not supplied.'],
    ['ALT-BIOMASS', 'Biomass generation', 'Sustainable feedstock, logistics, emissions and technology quotation evidence are not supplied.'],
    ['ALT-BIOGAS', 'Biogas generation', 'Feedstock, operating profile, emissions and technology quotation evidence are not supplied.'],
    ['ALT-HYDRO', 'Hydro generation', 'Site-specific hydrology, permitting and technology quotation evidence are not supplied.'],
  ].map(([scenarioId, label, reason]): DecisionCandidate => ({
    scenarioId: `${projectId}-${scenarioId}`,
    label,
    kind: 'UNSUPPORTED',
    dimensions: {
      technology: dimension('INSUFFICIENT_EVIDENCE', reason),
      regulation: dimension('INSUFFICIENT_EVIDENCE', 'Authority and site applicability need manual review.'),
      funding: dimension('INSUFFICIENT_EVIDENCE', 'No comparable cost or financing quote is supplied.'),
      procurement: dimension('NOT_APPLICABLE', 'No procurement quantity is modeled for this technology option.'),
      incentives: dimension('INSUFFICIENT_EVIDENCE', 'No supported incentive is included.'),
    },
    screening: 'INSUFFICIENT_EVIDENCE',
    readyToCommit: false,
    upfrontRm: null,
    yearOneNetBenefitRm: null,
    npvRm: null,
    targetClaimPct: null,
    procurementPremiumRm: null,
    budgetFeasible: null,
    geometryValid: null,
    hardConstraintFailures: [reason],
  }));
  candidates.push(...unsupported);
  return { candidates, evaluations, ranking: rankPathways(candidates, objective) };
}
