/**
 * Pure evidence-ranked diagnosis hypothesis builder & offline model calibration
 * request factory.
 *
 * Requirements: FR-085, FR-093 (§6.10, §8.5, §10).
 * - Evaluates all 7 cause categories: weather, demand shift, curtailment,
 *   equipment, shading, data quality, and model error.
 * - Uses DataQuality evidence labels only — NEVER fabricated probabilities.
 * - Lists missing evidence explicitly and provides an "Original model may be
 *   inaccurate" offline calibration request path (no auto-self-training).
 */
import type { DataQuality, Role } from '@/contracts/domain';
import type {
  DiagnosisCause,
  DiagnosisCauseCategory,
  DiagnosisEventRecord,
  MonitoringObservation,
} from '@/contracts/p04';
import type { TriggerEvaluationItem } from './calculations';

export interface DiagnosisContext {
  projectId?: string;
  baselineSnapshotId?: string;
  exportArrangement?: 'ATAP' | 'SELCO' | 'NO_EXPORT';
  hasInverterLogs?: boolean;
  hasOnsiteIrradianceSensor?: boolean;
  hasIntervalLoadData?: boolean;
  reportedDemandGrowthPct?: number | null;
  hasSevereAlarm?: boolean;
  nowIso?: string;
}

export interface OfflineCalibrationRequest {
  id: string;
  projectId: string;
  siteId: string;
  diagnosisEventId: string;
  baselineSnapshotId: string;
  requestedAt: string;
  requestedByRole: Role;
  rationale: string;
  status: 'REQUESTED_OFFLINE_REVIEW';
  /** Auto-self-training on live/new observations is prohibited (§6.10, §8.5). */
  autoSelfTrainingAllowed: false;
  preservesOriginalBaseline: true;
  requiredValidationSteps: string[];
}

export const CALIBRATION_REQUIRED_STEPS: readonly string[] = Object.freeze([
  'Collect verified meter, inverter, and on-site irradiance records covering comparable periods',
  'Run offline held-out validation comparing candidate parameters against historical periods',
  'Obtain engineering and model-owner release sign-off with a new calculation version ID',
  'Preserve original approved baseline snapshot (SNAP-C-001) without overwriting historical forecasts',
]);

const QUALITY_RANK: Record<DataQuality, number> = {
  VERIFIED: 4,
  ESTIMATED: 3,
  ASSUMED: 2,
  MISSING: 1,
};

const CATEGORY_TIE_BREAK: Record<DiagnosisCauseCategory, number> = {
  DATA_QUALITY: 1,
  EQUIPMENT: 2,
  WEATHER: 3,
  SHADING: 4,
  MODEL_ERROR: 5,
  CURTAILMENT: 6,
  DEMAND_SHIFT: 7,
};

function sortCausesByEvidence(causes: DiagnosisCause[]): DiagnosisCause[] {
  return causes.slice().sort((a, b) => {
    const rankDiff = QUALITY_RANK[b.evidenceQuality] - QUALITY_RANK[a.evidenceQuality];
    if (rankDiff !== 0) return rankDiff;
    return CATEGORY_TIE_BREAK[a.category] - CATEGORY_TIE_BREAK[b.category];
  });
}

function formatPeriodLabel(periodStart: string, periodEnd: string): string {
  if (periodStart.slice(0, 7) === periodEnd.slice(0, 7)) {
    return periodStart.slice(0, 7);
  }
  return `${periodStart} to ${periodEnd}`;
}

/**
 * Builds an evidence-ranked DiagnosisEventRecord covering all 7 required cause
 * categories without fabricated probabilities, plus explicit missing evidence
 * and offline model-calibration path.
 */
export function buildDiagnosisEvent(
  observation: MonitoringObservation,
  trigger: TriggerEvaluationItem,
  context: DiagnosisContext = {},
): DiagnosisEventRecord {
  const {
    projectId = 'PROJ-C',
    baselineSnapshotId = 'SNAP-C-001',
    exportArrangement = 'ATAP',
    hasInverterLogs = false,
    hasOnsiteIrradianceSensor = false,
    hasIntervalLoadData = false,
    reportedDemandGrowthPct = null,
    hasSevereAlarm = false,
    nowIso = new Date().toISOString(),
  } = context;

  const { deviation } = trigger;
  const obsIds = [observation.id];
  const insufficient =
    !deviation.coverageSufficient ||
    deviation.status === 'MISSING_VALUE' ||
    deviation.status === 'BILL_ONLY_NO_GENERATION' ||
    deviation.status === 'INVALID_DENOMINATOR';

  const persistent = trigger.triggerKind === 'PERSISTENT_RESIDUAL';
  const weatherExplained = trigger.triggerKind === 'WEATHER_EXPLAINED_VARIATION';
  const severeAlarm = trigger.triggerKind === 'SEVERE_ASSET_ALARM' || hasSevereAlarm;
  const residualBreached =
    trigger.triggerKind === 'SINGLE_PERIOD_RESIDUAL' || trigger.triggerKind === 'PERSISTENT_RESIDUAL';
  const demandShiftObserved = reportedDemandGrowthPct !== null && Math.abs(reportedDemandGrowthPct) >= 10;

  const missingEvidence: string[] = [];
  if (!deviation.coverageSufficient) {
    missingEvidence.push(
      `Complete meter/inverter coverage >= 90% (current coverage is ${observation.coveragePct}%)`,
    );
  }
  if (!hasOnsiteIrradianceSensor) {
    missingEvidence.push('On-site pyranometer or reference-cell irradiance readings (current weather factor is estimated/synthetic)');
  }
  if (!hasInverterLogs) {
    missingEvidence.push('Inverter string-level fault logs, AC clipping logs, and outage timestamps');
  }
  if (!hasIntervalLoadData) {
    missingEvidence.push('15-minute or hourly interval load curve to separate midday self-use from curtailment');
  }
  if (observation.actualKwh === null) {
    missingEvidence.push('Verified PV generation meter reading (utility bill alone cannot prove PV output)');
  }

  const causes: DiagnosisCause[] = [];

  // 1. WEATHER
  causes.push({
    category: 'WEATHER',
    label: weatherExplained
      ? 'Weather / irradiance variation largely accounts for the baseline gap (verify irradiance source; no guaranteed recovery)'
      : 'Weather / irradiance variation',
    evidenceQuality: insufficient
      ? 'MISSING'
      : weatherExplained
        ? hasOnsiteIrradianceSensor
          ? 'VERIFIED'
          : 'ESTIMATED'
        : 'ASSUMED',
    evidenceIds: obsIds,
    limitations: [
      observation.weatherEvidence ?? 'Regional or synthetic irradiance estimate; correlation does not prove causation.',
      'Past weather variation does not guarantee future irradiance recovery.',
    ],
    nextAction: weatherExplained
      ? 'Maintain & observe; optionally compare the prolonged low-weather stress scenario (P-LOAN-WORST) without adding CAPEX.'
      : 'Cross-check observed period against on-site irradiance or calibrated regional satellite data.',
  });

  // 2. EQUIPMENT
  causes.push({
    category: 'EQUIPMENT',
    label:
      severeAlarm || persistent
        ? 'Potential equipment fault, inverter derating, or module soiling (sustained weather-adjusted residual)'
        : 'Equipment fault, inverter clipping, or module soiling',
    evidenceQuality: insufficient
      ? 'MISSING'
      : severeAlarm || persistent
        ? hasInverterLogs
          ? 'VERIFIED'
          : 'ESTIMATED'
        : residualBreached
          ? 'ASSUMED'
          : 'MISSING',
    evidenceIds: obsIds,
    limitations: [
      'Monthly aggregate kWh cannot isolate string faults, inverter trips, or soiling without inverter logs and site inspection.',
    ],
    nextAction:
      severeAlarm || persistent
        ? 'Schedule professional electrical/inverter inspection and module cleaning check before considering capacity changes.'
        : 'Review inverter alarms and string currents during next routine check.',
  });

  // 3. DATA_QUALITY
  causes.push({
    category: 'DATA_QUALITY',
    label: insufficient
      ? 'Insufficient telemetry/meter data coverage or missing PV generation readings'
      : 'Metering, telemetry, or data coverage gap',
    evidenceQuality: insufficient ? 'VERIFIED' : observation.coveragePct < 100 ? 'ASSUMED' : 'MISSING',
    evidenceIds: obsIds,
    limitations: [
      `Observed sample coverage is ${observation.coveragePct}%. Missing intervals are never silently interpolated.`,
    ],
    nextAction: insufficient
      ? 'Acquire missing inverter/meter records and verify unit/timezone alignment before making operational decisions.'
      : 'Confirm revenue meter calibration and verify no unlogged telemetry dropouts occurred.',
  });

  // 4. SHADING
  causes.push({
    category: 'SHADING',
    label: 'New physical shading, adjacent construction, or roof obstruction',
    evidenceQuality: insufficient ? 'MISSING' : persistent || residualBreached ? 'ASSUMED' : 'MISSING',
    evidenceIds: obsIds,
    limitations: [
      'No validated site shading audit or horizon survey is attached to this observation.',
    ],
    nextAction: 'Inspect roof perimeter for new adjacent structures, equipment, vegetation, or debris.',
  });

  // 5. MODEL_ERROR (explicit "Original model may be inaccurate" path)
  causes.push({
    category: 'MODEL_ERROR',
    label: 'Original model may be inaccurate (baseline yield, degradation, or loss assumptions)',
    evidenceQuality: insufficient ? 'MISSING' : persistent ? 'ESTIMATED' : 'ASSUMED',
    evidenceIds: obsIds,
    limitations: [
      'Original baseline SNAP-C-001 uses assumed 1,350 kWh/kWp/yr specific yield; recalibration requires offline held-out validation and release approval (no auto-self-training).',
    ],
    nextAction:
      'Submit an offline model calibration request ("Original model may be inaccurate") to validate baseline assumptions against verified periods.',
  });

  // 6. CURTAILMENT
  causes.push({
    category: 'CURTAILMENT',
    label: 'Export cap or zero-export inverter curtailment',
    evidenceQuality:
      insufficient
        ? 'MISSING'
        : exportArrangement === 'SELCO' || exportArrangement === 'NO_EXPORT'
          ? 'ESTIMATED'
          : 'ASSUMED',
    evidenceIds: obsIds,
    limitations: [
      'Without interval load and inverter curtailment logs, curtailed surplus cannot be separated from generation loss.',
    ],
    nextAction: 'Inspect inverter export-limit logs and compare midday generation against daytime factory load.',
  });

  // 7. DEMAND_SHIFT
  causes.push({
    category: 'DEMAND_SHIFT',
    label: demandShiftObserved
      ? `Demand shift / operating pattern change (${reportedDemandGrowthPct! > 0 ? '+' : ''}${reportedDemandGrowthPct}% reported)`
      : 'Demand shift or operating shift-pattern change',
    evidenceQuality: insufficient ? 'MISSING' : demandShiftObserved ? 'ESTIMATED' : 'MISSING',
    evidenceIds: obsIds,
    limitations: [
      'Demand growth changes self-consumption share and grid imports, not raw PV array potential unless export is curtailed.',
    ],
    nextAction: demandShiftObserved
      ? 'Run demand-growth re-optimisation comparing maintain, load rescheduling, GET procurement, and staged expansion.'
      : 'Confirm whether factory shifts, machinery, or operating hours changed during the period.',
  });

  const rankedCauses = sortCausesByEvidence(causes);

  const proposedActions: string[] = [];
  if (severeAlarm) {
    proposedActions.push('Request immediate professional inspection for reported safety/asset alarm.');
    proposedActions.push('Isolate/verify affected inverter strings per safety procedures; do not expand capacity.');
  } else if (insufficient) {
    proposedActions.push('Request missing meter/inverter readings to reach >= 90% coverage.');
    proposedActions.push('Maintain current approved plan (SNAP-C-001) until verified data is received.');
  } else if (persistent) {
    proposedActions.push('Inspect inverter, wiring, shading, and module soiling with qualified technician.');
    proposedActions.push('Trigger offline model calibration review ("Original model may be inaccurate") if equipment checks pass.');
    proposedActions.push('Review non-expansion alternatives (maintain/repair/reschedule) before any CAPEX.');
  } else if (weatherExplained) {
    proposedActions.push('Maintain & observe — single low-irradiance period does not justify automatic expansion.');
    proposedActions.push('Optionally simulate prolonged low-weather stress case (P-LOAN-WORST) as a What-If draft.');
  } else if (residualBreached) {
    proposedActions.push('Monitor next comparable period to determine whether residual persists.');
    proposedActions.push('Check inverter logs for unscheduled outages or clipping.');
  } else {
    proposedActions.push('Maintain current 200 kWp baseline plan and continue scheduled monitoring.');
  }

  const status: DiagnosisEventRecord['status'] =
    observation.status === 'REVIEWED' || observation.status === 'CLOSED'
      ? observation.status
      : observation.status === 'INVESTIGATING'
        ? 'INVESTIGATING'
        : 'OPEN';

  return {
    id: `DIAG-${observation.id}`,
    siteId: observation.siteId,
    projectId,
    baselineSnapshotId,
    observationIds: obsIds,
    periodLabel: formatPeriodLabel(observation.periodStart, observation.periodEnd),
    baselineKwh: observation.baselineKwh,
    adjustedKwh: observation.weatherAdjustedKwh,
    actualKwh: observation.actualKwh,
    baselineDeviationPct: deviation.baselineDeviationPct,
    adjustedDeviationPct: deviation.adjustedDeviationPct,
    coveragePct: observation.coveragePct,
    insufficientEvidence: insufficient,
    persistentTriggerMet: persistent,
    candidateCauses: rankedCauses,
    requiredEvidence: missingEvidence,
    proposedActions,
    status,
    calibrationRequested: false,
    createdAt: nowIso,
  };
}

/**
 * Pure factory for the explicit "Original model may be inaccurate" offline
 * calibration request path (§6.10, §8.5). Never mutates SNAP-C-001 and never
 * performs automatic self-training.
 */
export function createOfflineCalibrationRequest(params: {
  projectId: string;
  siteId: string;
  diagnosisEventId: string;
  baselineSnapshotId: string;
  rationale: string;
  requestedByRole?: Role;
  nowIso?: string;
}): OfflineCalibrationRequest {
  const rationale = params.rationale.trim();
  return {
    id: `CAL-${params.diagnosisEventId}-${Date.now()}`,
    projectId: params.projectId,
    siteId: params.siteId,
    diagnosisEventId: params.diagnosisEventId,
    baselineSnapshotId: params.baselineSnapshotId,
    requestedAt: params.nowIso ?? new Date().toISOString(),
    requestedByRole: params.requestedByRole ?? 'BUSINESS',
    rationale:
      rationale ||
      'Original model assumptions may not reflect site conditions; requesting offline held-out validation.',
    status: 'REQUESTED_OFFLINE_REVIEW',
    autoSelfTrainingAllowed: false,
    preservesOriginalBaseline: true,
    requiredValidationSteps: [...CALIBRATION_REQUIRED_STEPS],
  };
}
