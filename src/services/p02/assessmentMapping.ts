import type { AssessmentDraft } from '@/stores/assessment';
import type { FixtureFutureDemandCase } from '@/contracts/fixture';
import type { Answer } from '@/domain/assessment/fields';
import type { ConsentState, Ownership } from '@/contracts/domain';
import type { ScenarioDraftInput } from '@/services/contracts/ServiceAdapter';

function answerValue(answers: AssessmentDraft['answers'], key: string): Answer | undefined {
  return answers[key];
}

function knownValue<T>(answer: Answer | undefined, fallback: T | null): T | null {
  if (!answer) return fallback;
  if (answer.unknown || answer.value === null) return null;
  return answer.value as T;
}

function yesNo(answer: Answer | undefined, fallback: boolean | null): boolean | null {
  const value = knownValue<string | boolean>(answer, fallback === null ? null : fallback ? 'YES' : 'NO');
  if (value === true || value === 'YES') return true;
  if (value === false || value === 'NO') return false;
  return null;
}

function ownership(answer: Answer | undefined, fallback: Ownership): Ownership {
  const value = knownValue<Ownership>(answer, fallback);
  return value === 'OWNED' || value === 'RENTED' ? value : 'UNKNOWN';
}

function consent(answer: Answer | undefined, fallback: ConsentState): ConsentState {
  const value = knownValue<ConsentState>(answer, fallback);
  return value === 'GRANTED' || value === 'PENDING' || value === 'DECLINED' ? value : 'UNKNOWN';
}

function evidence(answer: Answer): NonNullable<ScenarioDraftInput['inputEvidence']>[string] {
  return {
    value: answer.value,
    unknown: answer.unknown,
    origin: answer.origin,
    quality: answer.quality,
    sourceLabel: answer.sourceLabel,
    original: answer.original ? { ...answer.original } : undefined,
  };
}

/** Applies the latest P01 answers while retaining their quality and provenance. */
export function applyAssessmentDraft(input: ScenarioDraftInput, draft: AssessmentDraft, futureCases: FixtureFutureDemandCase[] = []): ScenarioDraftInput {
  const answers = draft.answers;
  const next = structuredClone(input);
  next.assessmentRevision = draft.revision;
  next.inputEvidence = { ...next.inputEvidence, ...Object.fromEntries(Object.entries(answers).map(([key, value]) => [key, evidence(value)])) };
  next.inputLimitations = [];
  const demand = answerValue(answers, 'annualDemandKwh');
  if (demand) {
    const value = knownValue<number>(demand, next.financeInput.energy.annualDemandKwh);
    const old = next.financeInput.energy.annualDemandKwh;
    next.financeInput.energy.annualDemandKwh = value;
    next.financeInput.energy.monthlyDemandKwh = value === null ? null : old && old > 0 && next.financeInput.energy.monthlyDemandKwh
      ? next.financeInput.energy.monthlyDemandKwh.map((month) => month * value / old)
      : Array(12).fill(value / 12);
    next.inputEvidence!['annualDemandKwh'] = evidence(demand);
  }
  const target = answerValue(answers, 'renewableTargetPct');
  if (target) {
    next.financeInput.energy.renewableTargetPct = knownValue<number>(target, next.financeInput.energy.renewableTargetPct);
    next.inputEvidence!['renewableTargetPct'] = evidence(target);
  }
  const roof = answerValue(answers, 'roofUsableAreaM2');
  if (roof) {
    const value = knownValue<number>(roof, next.financeInput.energy.roofConstraints?.usableRoofAreaM2 ?? null);
    if (next.financeInput.energy.roofConstraints) next.financeInput.energy.roofConstraints.usableRoofAreaM2 = value;
    next.inputEvidence!['roofUsableAreaM2'] = evidence(roof);
  }
  const cash = answerValue(answers, 'availableCashRm');
  if (cash) {
    next.financeInput.financingCashRm = knownValue<number>(cash, next.financeInput.financingCashRm);
    next.inputEvidence!['availableCashRm'] = evidence(cash);
  }
  const reserve = answerValue(answers, 'reserveRm');
  if (reserve) {
    next.financeInput.operatingReserveRm = knownValue<number>(reserve, next.financeInput.operatingReserveRm);
    next.inputEvidence!['reserveRm'] = evidence(reserve);
  }
  const budget = answerValue(answers, 'budgetRm');
  if (budget) {
    next.financeInput.approvedEquityBudgetRm = knownValue<number>(budget, next.financeInput.approvedEquityBudgetRm);
    next.inputEvidence!['budgetRm'] = evidence(budget);
  }
  const maxDemand = answerValue(answers, 'maxDemandKw');
  if (maxDemand) {
    next.policyInput.meanOrDeclaredDemandKw = knownValue<number>(maxDemand, next.policyInput.meanOrDeclaredDemandKw);
    next.inputEvidence!['maxDemandKw'] = evidence(maxDemand);
  }
  const own = answerValue(answers, 'ownership');
  if (own) {
    next.policyInput.ownership = ownership(own, next.policyInput.ownership);
    next.inputEvidence!['ownership'] = evidence(own);
  }
  const consentAnswer = answerValue(answers, 'consent');
  if (consentAnswer) {
    next.policyInput.consent = consent(consentAnswer, next.policyInput.consent);
    next.inputEvidence!['consent'] = evidence(consentAnswer);
  }
  const lease = answerValue(answers, 'leaseEnd');
  if (lease) {
    next.policyInput.leaseEnd = knownValue<string>(lease, next.policyInput.leaseEnd);
    next.inputEvidence!['leaseEnd'] = evidence(lease);
  }
  const direct = answerValue(answers, 'directTnbAccount');
  if (direct) {
    next.policyInput.directTnbAccount = yesNo(direct, next.policyInput.directTnbAccount);
    next.inputEvidence!['directTnbAccount'] = evidence(direct);
  }
  const tenants = answerValue(answers, 'multiTenant');
  if (tenants) {
    next.policyInput.multiTenant = yesNo(tenants, next.policyInput.multiTenant);
    next.inputEvidence!['multiTenant'] = evidence(tenants);
  }
  const existingProgramme = answerValue(answers, 'existingSolarProgramme');
  if (existingProgramme) {
    const value = knownValue<string>(existingProgramme, next.policyInput.existingSolarProgramme);
    next.policyInput.existingSolarProgramme = value;
    next.inputEvidence!['existingSolarProgramme'] = evidence(existingProgramme);
  }
  const priority = knownValue<string>(answers.priority, next.objective);
  if (priority && ['LIFECYCLE_VALUE', 'LOW_UPFRONT', 'TARGET', 'LOW_RISK'].includes(priority)) next.objective = priority as ScenarioDraftInput['objective'];
  if (draft.mode === 'FUTURE' && answers.demandCase) {
    const choice = knownValue<string>(answers.demandCase, null);
    const selected = futureCases[['LOW', 'BASE', 'HIGH'].indexOf(choice ?? '')];
    const demand = selected?.demandKwh ?? null;
    const old = next.financeInput.energy.annualDemandKwh;
    next.financeInput.energy.annualDemandKwh = demand;
    next.financeInput.energy.monthlyDemandKwh = demand === null ? null : old && next.financeInput.energy.monthlyDemandKwh
      ? next.financeInput.energy.monthlyDemandKwh.map(month => month * demand / old) : Array(12).fill(demand / 12);
    next.policyInput.meanOrDeclaredDemandKw = selected?.declaredMdKwAssumed ?? null;
  }
  const date = answers[draft.mode === 'FUTURE' ? 'commissioningDate' : 'implementationDate'];
  if (date) {
    const value = knownValue<string>(date, null);
    next.policyInput.implementationDate = value;
    if (value && /^\d{4}-\d{2}-\d{2}$/.test(value)) next.financeInput.energy.calendarYear = Number(value.slice(0, 4));
    else next.inputLimitations.push('Implementation date is unknown; the documented model calendar remains assumed.');
  }
  const solar = draft.tasks.find(task => task.id === 'TASK-SOLAR')?.override;
  if (solar) {
    const yieldValue = solar.value.trim() === '' ? NaN : Number(solar.value);
    const valid = Number.isFinite(yieldValue) && yieldValue >= 0;
    const generation = next.financeInput.energy.generation;
    const oldYield = generation.annualSpecificYieldKwhPerKwp;
    generation.method = 'SPECIFIC_YIELD';
    generation.annualSpecificYieldKwhPerKwp = valid ? yieldValue : null;
    generation.monthlySpecificYieldKwhPerKwp = valid ? oldYield && generation.monthlySpecificYieldKwhPerKwp
      ? generation.monthlySpecificYieldKwhPerKwp.map(month => month * yieldValue / oldYield) : Array(12).fill(yieldValue / 12) : null;
    next.inputEvidence.solarResource = { value: solar.value, unknown: !valid, origin: 'USER', quality: valid ? 'ASSUMED' : 'MISSING', sourceLabel: solar.reason };
    if (!valid) next.inputLimitations.push('Manual solar resource is not a numeric annual kWh/kWp yield; acquire a supported resource estimate.');
  }
  for (const key of ['operatingHours', 'shifts', 'seasonalPattern', 'buildingHeightM', 'proposedAreaM2', 'stagedConstruction', 'financingPreference', 'targetDeadline', 'technicalStudy']) {
    if (answers[key]) next.inputLimitations.push(`${key} is retained as evidence; no calibrated conversion to interval demand, layout, finance or approval is supported. Use explicit modeled inputs or a professional study.`);
  }
  return next;
}
