import { describe, expect, it } from 'vitest';
import { calculateEnergyBalance, calculateSolarGeneration } from '@/domain/energy/calculations';
import { calculateFinance, type FinanceInput } from '@/domain/finance/calculations';
import { deployableCapitalRm } from '@/domain/finance/deployable';
import { evaluateProgrammeCompatibility, evaluatePolicy, type PolicyEvaluationInput } from '@/domain/policy/evaluation';
import { createPolicyDraft, submitPolicyDraftForReview, reviewPolicyDraft } from '@/domain/policy/versions';
import { financeRecords, financeCsv } from '@/features/finance/financeData';
import { services } from '@/services';
import { GOLDEN_INPUT_HASH } from '@/services/contracts/ServiceAdapter';

function makeBaseFinanceInput(overrides: Partial<FinanceInput> = {}): FinanceInput {
  return {
    energy: {
      annualDemandKwh: 1_200_000,
      monthlyDemandKwh: Array(12).fill(100_000),
      renewableTargetPct: 40,
      inverterCapacityKwac: 200,
      generation: {
        capacityKwp: 200,
        method: 'SPECIFIC_YIELD',
        monthlySpecificYieldKwhPerKwp: Array(12).fill(112.5),
        annualSpecificYieldKwhPerKwp: 1350,
      },
      exportArrangement: 'ATAP',
      yearIndex: 1,
    },
    financingModel: 'CASH',
    financingCashRm: 700_000,
    operatingReserveRm: 200_000,
    approvedEquityBudgetRm: 600_000,
    includeHypotheticalCredits: false,
    assumptions: {
      capexRmPerKwp: 3000,
      annualOmFraction: 0.01,
      annualDegradationFraction: 0.005,
      discountRate: 0.06,
      loanFraction: 0.8,
      loanAnnualRate: 0.05,
      loanMonths: 120,
      replacementYear: 12,
      replacementRmPerKwp: 450,
      avoidableRateRmPerKwh: 0.45,
      nonAvoidableMonthlyRm: 0,
      hypotheticalSmpRmPerKwh: 0.27,
      ppaRateRmPerKwh: 0.35,
      ppaTermYears: 15,
      procurementPremiumRmPerKwh: 0.1,
      procurementAnnualKwh: 0,
      procurementTermYears: 1,
      procurementRenews: false,
      horizonYears: 25,
    },
    ...overrides,
  };
}

describe('Package 02 acceptance gates', () => {
  it('FR-024 / FR-025: computes 200 kWp × 1,350 = 270,000 kWh/yr and reconciles energy balance', () => {
    const solar = calculateSolarGeneration({
      capacityKwp: 200,
      method: 'SPECIFIC_YIELD',
      monthlySpecificYieldKwhPerKwp: Array(12).fill(112.5),
      annualSpecificYieldKwhPerKwp: 1350,
    });
    expect(solar.annualPotentialKwh).toBeCloseTo(270_000, 3);

    const balance = calculateEnergyBalance({
      annualDemandKwh: 1_200_000,
      monthlyDemandKwh: Array(12).fill(100_000),
      renewableTargetPct: 40,
      inverterCapacityKwac: 200,
      generation: {
        capacityKwp: 200,
        method: 'SPECIFIC_YIELD',
        monthlySpecificYieldKwhPerKwp: Array(12).fill(112.5),
        annualSpecificYieldKwhPerKwp: 1350,
      },
      exportArrangement: 'ATAP',
      yearIndex: 1,
    });
    expect(balance.annualDeliveredGenerationKwh).toBeCloseTo(270_000, 1);
    expect(balance.annualSelfUseKwh).toBeCloseTo(229_500, 1);
    expect(balance.annualExportKwh).toBeCloseTo(40_500, 1);
    expect((balance.annualSelfUseKwh ?? 0) + (balance.annualGridImportKwh ?? 0)).toBeCloseTo(1_200_000, 1);
  });

  it('FR-026: SELCO receives zero export credit even when hypothetical credits are toggled', () => {
    const base = makeBaseFinanceInput({ includeHypotheticalCredits: true });
    base.energy.exportArrangement = 'SELCO';
    base.energy.annualDemandKwh = 120_000;
    base.energy.monthlyDemandKwh = Array(12).fill(10_000);

    const fin = calculateFinance(base);
    expect(fin.timeline[0]?.exportCreditRm).toBe(0);
  });

  it('FR-038 / FR-039 / FR-042: respects operating reserve, zero-interest loan, and excludes unverified incentives from base case', () => {
    expect(deployableCapitalRm(700_000, 200_000, 600_000)).toBe(500_000);
    expect(deployableCapitalRm(null, 200_000, 600_000)).toBeNull();

    const zeroRateLoan = makeBaseFinanceInput({ financingModel: 'LOAN' });
    zeroRateLoan.assumptions.loanAnnualRate = 0;
    zeroRateLoan.assumptions.loanMonths = 120;
    const loanRes = calculateFinance(zeroRateLoan);
    // 600,000 CAPEX * 80% = 480,000 principal / 120 months = 4,000/mo
    expect(loanRes.monthlyDebtRm).toBeCloseTo(4_000, 2);

    const baseCase = calculateFinance(makeBaseFinanceInput({ includeHypotheticalCredits: false }));
    expect(baseCase.timeline[0]?.exportCreditRm).toBe(0);
  });

  it('FR-028 / FR-030: preserves unknown policy evidence and flags ATAP + SELCO incompatibility', async () => {
    const versions = await services.listPolicyVersions();
    const atap = versions.find((v) => v.id === 'ATAP-2026')!;
    const draft = (await services.getScenarioDraft('PROJ-A', 'P-LOAN'))!;
    const policyInput: PolicyEvaluationInput = {
      ...draft.policyInput,
      ownership: 'UNKNOWN',
      consent: 'UNKNOWN',
    };

    const res = evaluatePolicy(policyInput, atap);
    expect(res.screening).toBe('CONDITIONAL');
    expect(res.readyToCommit).toBe(false);
    expect(res.ruleTrace.some((r) => r.status === 'UNKNOWN')).toBe(true);

    const compat = evaluateProgrammeCompatibility(['ATAP-2026', 'SELCO-2026'], versions);
    expect(compat.status).toBe('INELIGIBLE');
    expect(compat.conflicts.length).toBeGreaterThan(0);
  });

  it('FR-032: Policy Admin prevents author self-review', async () => {
    const versions = await services.listPolicyVersions();
    const base = versions.find((v) => v.id === 'ATAP-2026')!;
    const draft = createPolicyDraft(
      base,
      'ATAP-2026-TEST-V2',
      'author-1',
      ['TC-06'],
      { ruleSummaries: ['Updated clause'] },
      '2026-12-13T00:00:00Z',
    );
    const submitted = submitPolicyDraftForReview(
      {
        ...draft,
        testOutcomes: draft.requiredTestIds.map((id) => ({
          testId: id,
          passed: true,
          detail: 'ok',
          testedBy: 'qa-1',
          at: '2026-12-13T00:01:00Z',
        })),
      },
      'author-1',
      '2026-12-13T00:02:00Z',
    );
    expect(() =>
      reviewPolicyDraft(submitted, {
        decision: 'ACCEPT',
        reviewerId: 'author-1',
        notes: 'self approve',
        at: '2026-12-13T00:03:00Z',
      }),
    ).toThrow();
  });

  it('Year 0–25 projection keeps Year 0 operational cells null and exports 26 rows in CSV', () => {
    const fin = calculateFinance(makeBaseFinanceInput());
    const rows = financeRecords(fin);
    expect(rows).toHaveLength(26);
    expect(rows[0].year).toBe(0);
    expect(rows[0].initialEquityRm).toBe(fin.upfrontRm);
    expect(rows[0].avoidedRm).toBeNull();

    const csvLines = financeCsv(fin).trim().split(/\r?\n/);
    expect(csvLines).toHaveLength(27); // header + Year 0..25
  });

  it('MockServiceAdapter evaluates canonical PROJ-A fixture consistently', async () => {
    const res = await services.evaluateScenario({
      projectId: 'PROJ-A',
      scenarioId: 'P-LOAN',
      revision: 1,
      inputHash: GOLDEN_INPUT_HASH,
    });
    expect(res.source).toBe('FIXTURE');
    expect(res.evaluation?.revision).toBe(1);
    expect(res.evaluation?.finance.financingModel).toBe('LOAN');
  });
});
