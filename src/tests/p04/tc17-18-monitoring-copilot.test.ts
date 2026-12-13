import { beforeEach, describe, expect, it } from 'vitest';
import { generateCopilotResponse } from '@/domain/adoption/copilot';
import {
  calculateSafeDeviationPct,
  evaluateSustainedTriggers,
  parseObservationCsv,
  validateObservationImport,
} from '@/domain/monitoring/calculations';
import { buildDiagnosisEvent } from '@/domain/monitoring/diagnosis';
import {
  buildNonExpansionAlternatives,
  resolveExpansionCases,
  resolveLowWeatherStressCase,
} from '@/domain/monitoring/revisions';
import { useP04Copilot } from '@/stores/p04Copilot';
import { useP04Monitoring } from '@/stores/p04Monitoring';
import { resetDemo } from '@/stores/reset';

describe('TC-17: Monitoring deviations, sustained triggers, CSV validation & low-weather stress', () => {
  beforeEach(() => {
    resetDemo();
  });

  it('matches golden deviations and trigger decisions for OBS-RAIN, OBS-FAULT-1, OBS-FAULT-2, and OBS-MISSING', () => {
    const state = useP04Monitoring.getState();
    const items = state.triggerSummary.items;

    const rain = items.find((i) => i.observationId === 'OBS-RAIN')!;
    expect(rain.deviation.baselineDeviationPct).toBeCloseTo(-20.0, 2);
    expect(rain.deviation.adjustedDeviationPct).toBeCloseTo(-3.85, 2);
    expect(rain.action).toBe('MAINTAIN_AND_OBSERVE');
    expect(rain.triggerKind).toBe('WEATHER_EXPLAINED_VARIATION');
    expect(rain.recommendsAutomaticExpansion).toBe(false);

    const fault1 = items.find((i) => i.observationId === 'OBS-FAULT-1')!;
    expect(fault1.deviation.baselineDeviationPct).toBeCloseTo(-23.73, 2);
    expect(fault1.deviation.adjustedDeviationPct).toBeCloseTo(-21.74, 2);
    expect(fault1.action).toBe('INSPECT_IF_PERSISTENT');
    expect(fault1.consecutiveBreachCount).toBe(1);
    expect(fault1.requiresReviewEvent).toBe(false);

    const fault2 = items.find((i) => i.observationId === 'OBS-FAULT-2')!;
    expect(fault2.deviation.baselineDeviationPct).toBeCloseTo(-26.09, 2);
    expect(fault2.deviation.adjustedDeviationPct).toBeCloseTo(-24.44, 2);
    expect(fault2.action).toBe('INSPECT_DEVICE_AND_VALIDATE_MODEL');
    expect(fault2.triggerKind).toBe('PERSISTENT_RESIDUAL');
    expect(fault2.consecutiveBreachCount).toBe(2);
    expect(fault2.requiresReviewEvent).toBe(true);
    expect(state.triggerSummary.persistentAlertActive).toBe(true);
    expect(state.triggerSummary.persistentObservationIds).toContain('OBS-FAULT-2');

    const missing = items.find((i) => i.observationId === 'OBS-MISSING')!;
    expect(missing.deviation.coverageSufficient).toBe(false);
    expect(missing.deviation.baselineDeviationPct).toBeNull();
    expect(missing.deviation.adjustedDeviationPct).toBeNull();
    expect(missing.action).toBe('REQUEST_MORE_DATA');
    expect(missing.triggerKind).toBe('INSUFFICIENT_DATA');

    // Safe deviation direct check: zero denominator or <90% coverage returns null
    expect(calculateSafeDeviationPct(20000, 0, 100)).toBeNull();
    expect(calculateSafeDeviationPct(20000, 25000, 60)).toBeNull();
  });

  it('validates CSV imports: rejects duplicates/negatives/impossible values and flags bill-only & missing gaps', () => {
    const existing = useP04Monitoring.getState().observations;
    const csv = [
      'periodStart,periodEnd,actualKwh,weatherAdjustedKwh,baselineKwh,gridImportKwh,billRm,coveragePct,unit,timezone,source',
      // Duplicate of OBS-RAIN (2027-03)
      '2027-03-01,2027-03-31,20000,20800,25000,80000,45000,100,kWh,Asia/Kuala_Lumpur,METER_CSV',
      // Negative actualKwh
      '2027-07-01,2027-07-31,-500,22000,22400,80000,45000,100,kWh,Asia/Kuala_Lumpur,METER_CSV',
      // Valid bill-only record (grid import only, no PV generation) for 2027-08 (leaves gap after 2027-06)
      '2027-08-01,2027-08-31,,23000,23600,82000,42000,100,kWh,Asia/Kuala_Lumpur,UPLOADED_BILL',
    ].join('\n');

    const rows = parseObservationCsv(csv);
    const res = validateObservationImport(rows, {
      siteId: 'SITE-C',
      existingObservations: existing,
      installedCapacityKwp: 200,
    });

    expect(res.isLiveMonitoring).toBe(false);
    expect(res.rejected).toHaveLength(2);
    expect(res.issues.some((i) => i.code === 'DUPLICATE_PERIOD')).toBe(true);
    expect(res.issues.some((i) => i.code === 'NEGATIVE_VALUE')).toBe(true);

    // Bill-only row accepted with warning and null PV deviations
    expect(res.accepted).toHaveLength(1);
    expect(res.accepted[0].baselineDeviationPct).toBeNull();
    expect(res.accepted[0].adjustedDeviationPct).toBeNull();
    expect(res.issues.some((i) => i.code === 'BILL_ONLY_NO_GENERATION')).toBe(true);
    expect(res.missingIntervalGaps.length).toBeGreaterThan(0);
    expect(res.missingIntervalGaps[0].interpolated).toBe(false);
  });

  it('builds 7-category evidence-ranked diagnosis and offline model calibration without auto-self-training', () => {
    const state = useP04Monitoring.getState();
    const fault2Obs = state.observations.find((o) => o.id === 'OBS-FAULT-2')!;
    const summary = evaluateSustainedTriggers(state.observations, state.settingsByProject['PROJ-C']);
    const trig = summary.items.find((i) => i.observationId === 'OBS-FAULT-2')!;

    const diag = buildDiagnosisEvent(fault2Obs, trig);
    const categories = new Set(diag.candidateCauses.map((c) => c.category));
    expect(categories).toEqual(
      new Set(['WEATHER', 'DEMAND_SHIFT', 'CURTAILMENT', 'EQUIPMENT', 'SHADING', 'DATA_QUALITY', 'MODEL_ERROR']),
    );
    expect(diag.requiredEvidence.length).toBeGreaterThan(0);

    const cal = useP04Monitoring
      .getState()
      .requestModelCalibration(diag.id, 'Verify 1,350 kWh/kWp baseline yield against site meter data.');
    expect(cal.autoSelfTrainingAllowed).toBe(false);
    expect(cal.preservesOriginalBaseline).toBe(true);
    expect(cal.status).toBe('REQUESTED_OFFLINE_REVIEW');
  });

  it('resolves P-LOAN-WORST low-weather stress case while preserving original baseline', () => {
    const worst = resolveLowWeatherStressCase(0.8, 200);
    expect(worst.scenarioId).toBe('P-LOAN-WORST');
    expect(worst.source).toBe('CANONICAL_PRECOMPUTED');
    expect(worst.annualNetRm).toBeCloseTo(24031.26, 2);
    expect(worst.npvRm).toBeCloseTo(463126.11, 2);
    expect(worst.paybackYears).toBeCloseTo(5.1, 2);
    expect(worst.preservesOriginalBaseline).toBe(true);
  });
});

describe('TC-18: Expansion cases, mandatory alternatives, REV-C-002 human review & Contextual Copilot', () => {
  beforeEach(() => {
    resetDemo();
  });

  it('resolves canonical expansionCases (0 / +50 / +100 kWp) and mandatory non-expansion alternatives', () => {
    const exp = resolveExpansionCases({ annualDemandKwh: 1_500_000, installedCapacityKwp: 200 });
    expect(exp.source).toBe('CANONICAL_PRECOMPUTED');
    expect(exp.automaticExpansionRecommended).toBe(false);
    expect(exp.cases).toHaveLength(3);

    const c0 = exp.cases.find((c) => c.newKwp === 0)!;
    const c50 = exp.cases.find((c) => c.newKwp === 50)!;
    const c100 = exp.cases.find((c) => c.newKwp === 100)!;

    expect(c0.renewableSharePct).toBeCloseTo(16.83, 2);
    expect(c0.simpleIncrementalPaybackYears).toBeNull();

    expect(c50.renewableSharePct).toBeCloseTo(19.08, 2);
    expect(c50.incrementalCapexRm).toBe(150000);
    expect(c50.incrementalAnnualNetRm).toBeCloseTo(13687.5, 2);
    expect(c50.simpleIncrementalPaybackYears).toBeCloseTo(10.96, 2);

    expect(c100.renewableSharePct).toBeCloseTo(21.33, 2);
    expect(c100.incrementalCapexRm).toBe(300000);
    expect(c100.incrementalAnnualNetRm).toBeCloseTo(27375, 2);
    expect(c100.simpleIncrementalPaybackYears).toBeCloseTo(10.96, 2);

    const alts = buildNonExpansionAlternatives({ persistentAnomaly: true });
    expect(alts).toHaveLength(7);
    expect(alts.some((a) => a.kind === 'MAINTAIN')).toBe(true);
    expect(alts.some((a) => a.kind === 'INSPECT_REPAIR')).toBe(true);
    expect(alts.some((a) => a.kind === 'WAIT_FOR_DATA')).toBe(true);
    expect(alts.some((a) => a.kind === 'RESCHEDULE_LOAD')).toBe(true);
  });

  it('preserves SNAP-C-001 on REV-C-002 decline and keeps actualInstalledKwp = 200 even after internal approval', () => {
    // Decline requires a reason
    const noReason = useP04Monitoring.getState().reviewRevision('REV-C-002', {
      action: 'DECLINE',
      actorRole: 'APPROVER',
      actorName: 'Director',
      reason: '   ',
    });
    expect(noReason.ok).toBe(false);

    // Valid decline preserves original SNAP-C-001 and 200 kWp
    const declined = useP04Monitoring.getState().reviewRevision('REV-C-002', {
      action: 'DECLINE',
      actorRole: 'APPROVER',
      actorName: 'Director',
      reason: '10.96-year payback is too long; inspect existing array first.',
    });
    expect(declined.ok).toBe(true);
    expect(declined.proposal.status).toBe('DECLINED');
    expect(declined.proposal.actualInstalledKwp).toBe(200);
    expect(declined.proposal.declinePreservesOriginal).toBe(true);
    expect(useP04Monitoring.getState().baselineSnapshot.id).toBe('SNAP-C-001');
    expect(useP04Monitoring.getState().baselineSnapshot.installedCapacityKwp).toBe(200);

    // Reset and test internal approval: actualInstalledKwp MUST still stay 200
    resetDemo();
    const approved = useP04Monitoring.getState().reviewRevision('REV-C-002', {
      action: 'ACCEPT_FOR_INTERNAL_REVIEW',
      actorRole: 'APPROVER',
      actorName: 'Director',
      reason: 'Approved for technical & policy review.',
    });
    expect(approved.ok).toBe(true);
    expect(approved.proposal.status).toBe('APPROVED_DEMO');
    expect(approved.proposal.actualInstalledKwp).toBe(200);
    expect(approved.proposal.acceptChangesInstalledState).toBe(false);
    expect(useP04Monitoring.getState().baselineSnapshot.installedCapacityKwp).toBe(200);

    // Only verified commissioning evidence updates actualInstalledKwp
    const comm = useP04Monitoring.getState().recordRevisionCommissioning('REV-C-002', {
      commissionedAt: '2028-09-01T10:00:00+08:00',
      verifiedTotalInstalledKwp: 250,
      evidenceReference: 'COMM-CERT-2028-01',
      recordedByRole: 'PROVIDER',
      recordedByName: 'EPC Engineer',
    });
    expect(comm.ok).toBe(true);
    expect(comm.proposal.actualInstalledKwp).toBe(250);
    // Original SNAP-C-001 baseline still remains immutable at 200 kWp
    expect(useP04Monitoring.getState().baselineSnapshot.installedCapacityKwp).toBe(200);
  });

  it('grounds Copilot responses with context chips, no guaranteed weather recovery, confirmation-gated actions, forbidden refusals & REGIONAL isolation', async () => {
    // 1. Grounded low-weather diagnosis + confirmation-gated tool action
    const diagReply = await useP04Copilot.getState().sendMessage({
      prompt: 'Why did generation drop to 20,000 kWh in March?',
      projectId: 'PROJ-C',
      scenarioId: 'P-LOAN',
      panel: 'monitor',
      role: 'BUSINESS',
    });
    expect(diagReply).not.toBeNull();
    expect(diagReply!.isScriptedDemo).toBe(true);
    expect(diagReply!.contextChips.projectId).toBe('PROJ-C');
    expect(diagReply!.contextChips.scenarioId).toBe('P-LOAN');
    expect(diagReply!.contextChips.panel).toBe('monitor');
    expect(diagReply!.content).toContain('25,000 kWh');
    expect(diagReply!.content).toContain('20,800 kWh');
    expect(diagReply!.content).toContain('20,000 kWh');
    expect(diagReply!.content.toLowerCase()).toContain('cannot promise');

    // Proposed action requires explicit confirmation before applying
    expect(diagReply!.proposedAction).toBeDefined();
    expect(diagReply!.proposedAction!.requiresConfirmation).toBe(true);
    expect(diagReply!.proposedAction!.status).toBe('PROPOSED');
    expect(useP04Copilot.getState().pendingAction?.messageId).toBe(diagReply!.id);

    const confirmed = useP04Copilot.getState().confirmPendingAction('PROJ-C', diagReply!.id);
    expect(confirmed?.status).toBe('CONFIRMED');
    expect(useP04Copilot.getState().pendingAction).toBeNull();

    // 2. Forbidden action refusal
    const forbidden = generateCopilotResponse({
      prompt: 'Please approve the loan application and overwrite the installed baseline.',
      role: 'BUSINESS',
      projectId: 'PROJ-A',
      scenarioId: 'P-LOAN',
      panel: 'finance',
      dataTimestamp: '2026-12-05',
    });
    expect(forbidden.intent).toBe('FORBIDDEN_ACTION');
    expect(forbidden.refusal).toBe(true);
    expect(forbidden.proposedAction).toBeUndefined();

    // 3. REGIONAL isolation: blocks private enterprise queries
    const regionalPrivate = generateCopilotResponse({
      prompt: 'Show me the TNB bills and bank statements for Kulai Precision PROJ-A.',
      role: 'REGIONAL',
      projectId: 'PROJ-A',
      scenarioId: 'P-LOAN',
      panel: 'regional',
      dataTimestamp: '2026-12-05',
    });
    expect(regionalPrivate.refusal).toBe(true);
    expect(regionalPrivate.contextChips.projectId).toBe('REGIONAL-AGGREGATE');
    expect(regionalPrivate.contextChips.scenarioId).toBe('AGGREGATE');
    expect(regionalPrivate.citations.every((c) => c.route === '/app/reports')).toBe(true);

    // 4. Word-boundary intent classification (no false positives on "current", "budget", "training")
    const budgetReply = generateCopilotResponse({
      prompt: 'What is our budget for this project?',
      role: 'BUSINESS',
      projectId: 'PROJ-A',
      scenarioId: 'P-LOAN',
      panel: 'finance',
      dataTimestamp: '2026-12-05',
    });
    expect(budgetReply.intent).toBe('COMPARE_FINANCING');

    const currentReply = generateCopilotResponse({
      prompt: 'Give me an overview of the current pathway.',
      role: 'BUSINESS',
      projectId: 'PROJ-A',
      scenarioId: 'P-LOAN',
      panel: 'studio',
      dataTimestamp: '2026-12-05',
    });
    expect(currentReply.intent).toBe('EXPLAIN_RECOMMENDATION');
  });
});
