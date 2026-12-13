/**
 * Pure monitoring domain calculations: safe deviation, sustained-trigger
 * engine, and client-side CSV/manual observation import validation.
 *
 * Requirements: FR-081, FR-083, FR-084, FR-086, FR-094 (§6.10, §8.5, §10).
 * No React/store/browser storage dependencies.
 */
import type {
  MonitoringAlertSettings,
  MonitoringObservation,
  ObservationCadence,
  ObservationImportResult,
  ObservationImportRow,
  ObservationSource,
  ObservationValidationIssue,
} from '@/contracts/p04';

export const MONITORING_CALCULATION_VERSION = 'p04-monitoring-1.0.0' as const;
export const DEFAULT_EXPECTED_TIMEZONE = 'Asia/Kuala_Lumpur' as const;
export const ACCEPTED_MYT_TIMEZONES = new Set(['Asia/Kuala_Lumpur', 'MYT', '+08:00', 'UTC+8', 'UTC+08:00']);

export const DEFAULT_MONITORING_SETTINGS: Readonly<MonitoringAlertSettings> = Object.freeze({
  projectId: 'PROJ-C',
  version: 1,
  coverageThresholdPct: 90,
  weatherAdjustedAlarmPct: -10,
  consecutivePeriodsForPersistentAlert: 2,
  dailyIntervalAlarmPct: -20,
  thresholdOrigin: 'Prototype design assumptions, not industry standard',
  shortWeatherEventAction: 'Maintain/observe if no persistent residual; no guarantee',
  modelUpdate: 'Offline validation/review before publication; no auto-learning claim',
  updatedAt: '2027-01-01T09:00:00+08:00',
  updatedBy: 'System default (demo)',
});

export interface SevereSafetyAlarm {
  code: string;
  severity: 'SEVERE' | 'WARNING' | 'INFO';
  message: string;
  observedAt: string;
}

export interface DeviationComputation {
  baselineDeviationPct: number | null;
  adjustedDeviationPct: number | null;
  baselineDeltaKwh: number | null;
  adjustedDeltaKwh: number | null;
  coverageSufficient: boolean;
  status:
    | 'COMPUTED'
    | 'INSUFFICIENT_COVERAGE'
    | 'MISSING_VALUE'
    | 'INVALID_DENOMINATOR'
    | 'BILL_ONLY_NO_GENERATION';
  limitations: string[];
}

export type TriggerAction =
  | 'MAINTAIN_AND_OBSERVE'
  | 'INSPECT_IF_PERSISTENT'
  | 'INSPECT_DEVICE_AND_VALIDATE_MODEL'
  | 'REQUEST_MORE_DATA'
  | 'IMMEDIATE_SAFETY_INSPECTION';

export type TriggerKind =
  | 'WITHIN_EXPECTED_BAND'
  | 'WEATHER_EXPLAINED_VARIATION'
  | 'SINGLE_PERIOD_RESIDUAL'
  | 'PERSISTENT_RESIDUAL'
  | 'INSUFFICIENT_DATA'
  | 'SEVERE_ASSET_ALARM';

export interface TriggerEvaluationItem {
  observationId: string;
  periodStart: string;
  periodEnd: string;
  deviation: DeviationComputation;
  action: TriggerAction;
  triggerKind: TriggerKind;
  consecutiveBreachCount: number;
  requiresReviewEvent: boolean;
  /** Single ordinary rainy month or anomaly never triggers automatic expansion (FR-086). */
  recommendsAutomaticExpansion: false;
  rationale: string;
}

export interface TriggerEvaluationSummary {
  items: TriggerEvaluationItem[];
  persistentAlertActive: boolean;
  persistentObservationIds: string[];
  insufficientDataObservationIds: string[];
  severeAlarmObservationIds: string[];
  settingsVersion: number;
  calculationVersion: typeof MONITORING_CALCULATION_VERSION;
}

export interface ObservationValidationOptions {
  siteId: string;
  existingObservations?: readonly MonitoringObservation[];
  installedCapacityKwp?: number;
  coverageThresholdPct?: number;
  expectedTimezone?: string;
  /** Optional map of rowIndex -> exclusion reason so users can exclude flagged rows explicitly. */
  exclusions?: Record<number, string>;
  nowIso?: string;
}

export interface MissingIntervalGap {
  afterPeriodEnd: string;
  beforePeriodStart: string;
  gapDays: number;
  /** Missing intervals are never silently interpolated (§6.10, FR-081). */
  interpolated: false;
}

export interface ExtendedObservationImportResult extends ObservationImportResult {
  missingIntervalGaps: MissingIntervalGap[];
  isLiveMonitoring: false;
}

/* -------------------------------------------------------------------------- */
/* 1. Safe Deviation Calculation (FR-084, §8.5, §10)                          */
/* -------------------------------------------------------------------------- */

/**
 * Pure safe deviation: `(actual - expected) / expected * 100`.
 * Returns `null` when expected is null/<=0, actual is null/<0, non-finite,
 * or coveragePct is below the configured coverage threshold (default 90%).
 */
export function calculateSafeDeviationPct(
  actual: number | null | undefined,
  expected: number | null | undefined,
  coveragePct: number,
  coverageThresholdPct = DEFAULT_MONITORING_SETTINGS.coverageThresholdPct,
): number | null {
  if (!Number.isFinite(coveragePct) || coveragePct < coverageThresholdPct) {
    return null;
  }
  if (actual === null || actual === undefined || !Number.isFinite(actual) || actual < 0) {
    return null;
  }
  if (expected === null || expected === undefined || !Number.isFinite(expected) || expected <= 0) {
    return null;
  }
  return ((actual - expected) / expected) * 100;
}

export function roundToDecimals(value: number | null, decimals = 2): number | null {
  if (value === null || !Number.isFinite(value)) return null;
  const factor = 10 ** decimals;
  return Math.round((value + Number.EPSILON) * factor) / factor;
}

export function isBillOnlyObservation(obs: Pick<MonitoringObservation, 'source' | 'actualKwh' | 'gridImportKwh' | 'billRm'>): boolean {
  const billSource = obs.source === 'MANUAL_BILL' || obs.source === 'UPLOADED_BILL';
  return billSource && obs.actualKwh === null && (obs.gridImportKwh !== null || obs.billRm !== null);
}

/**
 * Computes both baseline and weather-adjusted deviations separately (FR-083, FR-084)
 * with explicit coverage gate and bill-only limitation disclosure.
 */
export function evaluateObservationDeviation(
  obs: Pick<
    MonitoringObservation,
    'baselineKwh' | 'weatherAdjustedKwh' | 'actualKwh' | 'gridImportKwh' | 'billRm' | 'coveragePct' | 'source'
  >,
  coverageThresholdPct = DEFAULT_MONITORING_SETTINGS.coverageThresholdPct,
): DeviationComputation {
  const limitations: string[] = [];
  const coverageSufficient = Number.isFinite(obs.coveragePct) && obs.coveragePct >= coverageThresholdPct;

  if (isBillOnlyObservation(obs)) {
    limitations.push(
      'Imported utility bill records grid import only and cannot prove PV generation without separate generation metering.',
    );
    return {
      baselineDeviationPct: null,
      adjustedDeviationPct: null,
      baselineDeltaKwh: null,
      adjustedDeltaKwh: null,
      coverageSufficient,
      status: 'BILL_ONLY_NO_GENERATION',
      limitations,
    };
  }

  if (!coverageSufficient) {
    limitations.push(
      `Data coverage (${obs.coveragePct}%) is below the ${coverageThresholdPct}% threshold; percentage deviation is withheld (N/A).`,
    );
    return {
      baselineDeviationPct: null,
      adjustedDeviationPct: null,
      baselineDeltaKwh: null,
      adjustedDeltaKwh: null,
      coverageSufficient: false,
      status: 'INSUFFICIENT_COVERAGE',
      limitations,
    };
  }

  if (obs.actualKwh === null || !Number.isFinite(obs.actualKwh) || obs.actualKwh < 0) {
    limitations.push('Actual PV generation reading is missing or invalid; deviation cannot be computed.');
    return {
      baselineDeviationPct: null,
      adjustedDeviationPct: null,
      baselineDeltaKwh: null,
      adjustedDeltaKwh: null,
      coverageSufficient: true,
      status: 'MISSING_VALUE',
      limitations,
    };
  }

  const invalidBaseline = obs.baselineKwh === null || !Number.isFinite(obs.baselineKwh) || obs.baselineKwh <= 0;
  const invalidAdjusted =
    obs.weatherAdjustedKwh === null || !Number.isFinite(obs.weatherAdjustedKwh) || obs.weatherAdjustedKwh <= 0;

  if (invalidBaseline && invalidAdjusted) {
    limitations.push('Expected baseline and weather-adjusted denominators are missing or non-positive; deviation is N/A.');
    return {
      baselineDeviationPct: null,
      adjustedDeviationPct: null,
      baselineDeltaKwh: null,
      adjustedDeltaKwh: null,
      coverageSufficient: true,
      status: 'INVALID_DENOMINATOR',
      limitations,
    };
  }

  const baselineDeviationPct = calculateSafeDeviationPct(
    obs.actualKwh,
    obs.baselineKwh,
    obs.coveragePct,
    coverageThresholdPct,
  );
  const adjustedDeviationPct = calculateSafeDeviationPct(
    obs.actualKwh,
    obs.weatherAdjustedKwh,
    obs.coveragePct,
    coverageThresholdPct,
  );

  if (invalidBaseline) {
    limitations.push('Original baseline expectation is missing or non-positive; baseline deviation is N/A.');
  }
  if (invalidAdjusted) {
    limitations.push('Weather-adjusted expectation is unavailable; weather-normalised residual is N/A.');
  }

  return {
    baselineDeviationPct,
    adjustedDeviationPct,
    baselineDeltaKwh: obs.baselineKwh !== null && obs.baselineKwh > 0 ? obs.actualKwh - obs.baselineKwh : null,
    adjustedDeltaKwh:
      obs.weatherAdjustedKwh !== null && obs.weatherAdjustedKwh > 0
        ? obs.actualKwh - obs.weatherAdjustedKwh
        : null,
    coverageSufficient: true,
    status: 'COMPUTED',
    limitations,
  };
}

/* -------------------------------------------------------------------------- */
/* 2. Configurable Sustained-Trigger Engine (FR-086, FR-094, §6.10, §10)      */
/* -------------------------------------------------------------------------- */

/**
 * Evaluates observations chronologically against configurable alert thresholds.
 * - Default: 90% coverage gate, <= -10% weather-adjusted residual for 2 consecutive
 *   monthly periods -> persistent review event (`INSPECT_DEVICE_AND_VALIDATE_MODEL`).
 * - Single ordinary rainy month (e.g. OBS-RAIN: -20% baseline, -3.85% weather-adjusted)
 *   -> `MAINTAIN_AND_OBSERVE` (never triggers automatic expansion).
 * - Single severe safety/asset alarm -> `IMMEDIATE_SAFETY_INSPECTION`.
 */
export function evaluateSustainedTriggers(
  observations: readonly MonitoringObservation[],
  settings: MonitoringAlertSettings = DEFAULT_MONITORING_SETTINGS,
  severeAlarmsByObsId: Readonly<Record<string, SevereSafetyAlarm | undefined>> = {},
): TriggerEvaluationSummary {
  const active = observations
    .filter((o) => !o.excluded && o.status !== 'EXCLUDED')
    .slice()
    .sort((a, b) => a.periodStart.localeCompare(b.periodStart));

  const items: TriggerEvaluationItem[] = [];
  const persistentObservationIds: string[] = [];
  const insufficientDataObservationIds: string[] = [];
  const severeAlarmObservationIds: string[] = [];

  let consecutiveBreachCount = 0;

  for (const obs of active) {
    const deviation = evaluateObservationDeviation(obs, settings.coverageThresholdPct);
    const alarm = severeAlarmsByObsId[obs.id];

    // Immediate severe safety/asset alarm takes precedence even on a single period (§6.10).
    if (alarm && alarm.severity === 'SEVERE') {
      severeAlarmObservationIds.push(obs.id);
      items.push({
        observationId: obs.id,
        periodStart: obs.periodStart,
        periodEnd: obs.periodEnd,
        deviation,
        action: 'IMMEDIATE_SAFETY_INSPECTION',
        triggerKind: 'SEVERE_ASSET_ALARM',
        consecutiveBreachCount,
        requiresReviewEvent: true,
        recommendsAutomaticExpansion: false,
        rationale: `Severe safety/asset alarm (${alarm.code}): ${alarm.message}. Immediate professional inspection recommended.`,
      });
      continue;
    }

    if (
      !deviation.coverageSufficient ||
      deviation.status === 'MISSING_VALUE' ||
      deviation.status === 'BILL_ONLY_NO_GENERATION' ||
      deviation.adjustedDeviationPct === null
    ) {
      consecutiveBreachCount = 0;
      insufficientDataObservationIds.push(obs.id);
      items.push({
        observationId: obs.id,
        periodStart: obs.periodStart,
        periodEnd: obs.periodEnd,
        deviation,
        action: 'REQUEST_MORE_DATA',
        triggerKind: 'INSUFFICIENT_DATA',
        consecutiveBreachCount: 0,
        requiresReviewEvent: false,
        recommendsAutomaticExpansion: false,
        rationale:
          deviation.limitations[0] ??
          'Insufficient comparable evidence to evaluate weather-adjusted performance; acquire complete readings.',
      });
      continue;
    }

    const thresholdPct =
      obs.cadence === 'MONTHLY' ? settings.weatherAdjustedAlarmPct : settings.dailyIntervalAlarmPct;
    const adjustedBreached = deviation.adjustedDeviationPct <= thresholdPct;

    if (adjustedBreached) {
      consecutiveBreachCount += 1;
      if (consecutiveBreachCount >= settings.consecutivePeriodsForPersistentAlert) {
        persistentObservationIds.push(obs.id);
        items.push({
          observationId: obs.id,
          periodStart: obs.periodStart,
          periodEnd: obs.periodEnd,
          deviation,
          action: 'INSPECT_DEVICE_AND_VALIDATE_MODEL',
          triggerKind: 'PERSISTENT_RESIDUAL',
          consecutiveBreachCount,
          requiresReviewEvent: true,
          recommendsAutomaticExpansion: false,
          rationale: `Weather-adjusted residual (${deviation.adjustedDeviationPct.toFixed(2)}%) breached ${thresholdPct}% for ${consecutiveBreachCount} consecutive periods. Create review event for equipment inspection and model validation — do not auto-expand.`,
        });
      } else {
        items.push({
          observationId: obs.id,
          periodStart: obs.periodStart,
          periodEnd: obs.periodEnd,
          deviation,
          action: 'INSPECT_IF_PERSISTENT',
          triggerKind: 'SINGLE_PERIOD_RESIDUAL',
          consecutiveBreachCount,
          requiresReviewEvent: false,
          recommendsAutomaticExpansion: false,
          rationale: `First period breaching ${thresholdPct}% weather-adjusted threshold (${deviation.adjustedDeviationPct.toFixed(2)}%). Monitor next comparable period before escalating.`,
        });
      }
    } else {
      consecutiveBreachCount = 0;
      const baselineAlsoLow =
        deviation.baselineDeviationPct !== null && deviation.baselineDeviationPct <= thresholdPct;
      items.push({
        observationId: obs.id,
        periodStart: obs.periodStart,
        periodEnd: obs.periodEnd,
        deviation,
        action: 'MAINTAIN_AND_OBSERVE',
        triggerKind: baselineAlsoLow ? 'WEATHER_EXPLAINED_VARIATION' : 'WITHIN_EXPECTED_BAND',
        consecutiveBreachCount: 0,
        requiresReviewEvent: false,
        recommendsAutomaticExpansion: false,
        rationale: baselineAlsoLow
          ? `Baseline deviation (${deviation.baselineDeviationPct?.toFixed(2)}%) largely narrows after weather adjustment (${deviation.adjustedDeviationPct.toFixed(2)}%, within ${thresholdPct}% band). Maintain & observe; no automatic expansion.`
          : `Weather-adjusted residual (${deviation.adjustedDeviationPct.toFixed(2)}%) is within the configured ${thresholdPct}% band.`,
      });
    }
  }

  return {
    items,
    persistentAlertActive: persistentObservationIds.length > 0,
    persistentObservationIds,
    insufficientDataObservationIds,
    severeAlarmObservationIds,
    settingsVersion: settings.version,
    calculationVersion: MONITORING_CALCULATION_VERSION,
  };
}

/* -------------------------------------------------------------------------- */
/* 3. CSV & Manual Observation Import Validator (FR-081, §6.10)               */
/* -------------------------------------------------------------------------- */

function parseIsoDateMs(dateStr: string): number | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dateStr.trim())) return null;
  const ms = Date.parse(`${dateStr.trim()}T00:00:00Z`);
  return Number.isFinite(ms) ? ms : null;
}

function daysInclusive(startMs: number, endMs: number): number {
  return Math.floor((endMs - startMs) / 86_400_000) + 1;
}

function parseNullableNumber(raw: string | undefined): number | null {
  if (raw === undefined) return null;
  const trimmed = raw.trim();
  if (trimmed === '' || trimmed === '-' || trimmed.toLowerCase() === 'null' || trimmed.toLowerCase() === 'n/a') {
    return null;
  }
  const n = Number(trimmed);
  return Number.isFinite(n) ? n : Number.NaN;
}

function normalizeSource(raw: string | undefined, fallback: ObservationSource): ObservationSource {
  const upper = (raw ?? '').trim().toUpperCase();
  if (
    upper === 'MANUAL_BILL' ||
    upper === 'UPLOADED_BILL' ||
    upper === 'INVERTER_EXPORT' ||
    upper === 'METER_CSV' ||
    upper === 'DEMO_FIXTURE'
  ) {
    return upper;
  }
  return fallback;
}

function normalizeCadence(raw: string | undefined): ObservationCadence {
  const upper = (raw ?? '').trim().toUpperCase();
  if (upper === 'DAILY' || upper === 'INTERVAL' || upper === 'MONTHLY') return upper;
  return 'MONTHLY';
}

/**
 * Pure client-side CSV parser for monitoring observations.
 * Expected header columns (case-insensitive, order-independent):
 * periodStart, periodEnd, actualKwh, weatherAdjustedKwh, baselineKwh,
 * gridImportKwh, demandKwh, billRm, coveragePct, unit, timezone, source, cadence
 */
export function parseObservationCsv(
  csvText: string,
  defaultSource: ObservationSource = 'METER_CSV',
): ObservationImportRow[] {
  const lines = csvText
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line.length > 0 && !line.startsWith('#'));

  if (lines.length < 2) return [];

  const headers = lines[0].split(',').map((h) => h.trim().toLowerCase());
  const indexOf = (names: string[]) => headers.findIndex((h) => names.includes(h));

  const idxStart = indexOf(['periodstart', 'period_start', 'start', 'start_date']);
  const idxEnd = indexOf(['periodend', 'period_end', 'end', 'end_date']);
  const idxActual = indexOf(['actualkwh', 'actual_kwh', 'generationkwh', 'generation_kwh', 'pv_kwh']);
  const idxAdjusted = indexOf(['weatheradjustedkwh', 'weather_adjusted_kwh', 'adjusted_kwh']);
  const idxBaseline = indexOf(['baselinekwh', 'baseline_kwh', 'expected_kwh']);
  const idxGridImport = indexOf(['gridimportkwh', 'grid_import_kwh', 'import_kwh']);
  const idxDemand = indexOf(['demandkwh', 'demand_kwh', 'total_demand_kwh']);
  const idxBill = indexOf(['billrm', 'bill_rm', 'bill_myr']);
  const idxCoverage = indexOf(['coveragepct', 'coverage_pct', 'coverage']);
  const idxUnit = indexOf(['unit', 'units']);
  const idxTz = indexOf(['timezone', 'tz']);
  const idxSource = indexOf(['source', 'record_source']);
  const idxCadence = indexOf(['cadence', 'interval']);

  const rows: ObservationImportRow[] = [];
  for (let i = 1; i < lines.length; i += 1) {
    const cols = lines[i].split(',').map((c) => c.trim());
    const get = (idx: number) => (idx >= 0 && idx < cols.length ? cols[idx] : undefined);
    const covParsed = parseNullableNumber(get(idxCoverage));

    rows.push({
      periodStart: get(idxStart) ?? '',
      periodEnd: get(idxEnd) ?? '',
      actualKwh: parseNullableNumber(get(idxActual)),
      weatherAdjustedKwh: parseNullableNumber(get(idxAdjusted)),
      baselineKwh: parseNullableNumber(get(idxBaseline)),
      gridImportKwh: parseNullableNumber(get(idxGridImport)),
      demandKwh: parseNullableNumber(get(idxDemand)),
      billRm: parseNullableNumber(get(idxBill)),
      coveragePct: covParsed === null ? 100 : covParsed,
      unit: get(idxUnit) || 'kWh',
      timezone: get(idxTz) || DEFAULT_EXPECTED_TIMEZONE,
      source: normalizeSource(get(idxSource), defaultSource),
      cadence: normalizeCadence(get(idxCadence)),
    });
  }
  return rows;
}

/**
 * Validates manual or CSV-parsed observation rows before accepting them into
 * monitoring state. Detects duplicates, overlapping intervals, negative or
 * physically impossible values, unit/timezone mismatches, missing interval gaps
 * (no silent interpolation), low coverage, and bill-only vs PV generation records.
 */
export function validateObservationImport(
  rows: readonly ObservationImportRow[],
  options: ObservationValidationOptions,
): ExtendedObservationImportResult {
  const {
    siteId,
    existingObservations = [],
    installedCapacityKwp = 200,
    coverageThresholdPct = DEFAULT_MONITORING_SETTINGS.coverageThresholdPct,
    expectedTimezone = DEFAULT_EXPECTED_TIMEZONE,
    exclusions = {},
    nowIso = new Date().toISOString(),
  } = options;

  const accepted: MonitoringObservation[] = [];
  const rejected: { rowIndex: number; row: ObservationImportRow; reasons: string[] }[] = [];
  const issues: ObservationValidationIssue[] = [];

  const existingIntervals = existingObservations
    .filter((o) => o.siteId === siteId && !o.excluded && o.status !== 'EXCLUDED')
    .map((o) => ({
      id: o.id,
      periodStart: o.periodStart,
      periodEnd: o.periodEnd,
      startMs: parseIsoDateMs(o.periodStart),
      endMs: parseIsoDateMs(o.periodEnd),
    }));

  const seenBatchIntervals: { rowIndex: number; periodStart: string; periodEnd: string; startMs: number; endMs: number }[] = [];

  rows.forEach((row, rowIndex) => {
    const period = `${row.periodStart || '?'}..${row.periodEnd || '?'}`;
    const rowErrors: string[] = [];

    const startMs = parseIsoDateMs(row.periodStart);
    const endMs = parseIsoDateMs(row.periodEnd);

    if (startMs === null || endMs === null || endMs < startMs) {
      const msg = `Invalid period date range (${period}). Expected YYYY-MM-DD with periodEnd >= periodStart.`;
      rowErrors.push(msg);
      issues.push({ rowIndex, period, code: 'IMPOSSIBLE_VALUE', severity: 'ERROR', message: msg });
    }

    // Unit validation (must be kWh; never silently mix kW / MWh / Wh).
    const unit = (row.unit ?? 'kWh').trim();
    if (unit.toLowerCase() !== 'kwh') {
      const msg = `Unit mismatch "${unit}": monitoring import requires energy in kWh (do not mix kW or MWh without explicit conversion).`;
      rowErrors.push(msg);
      issues.push({ rowIndex, period, code: 'INVALID_UNIT', severity: 'ERROR', message: msg });
    }

    // Timezone validation (Asia/Kuala_Lumpur / MYT / +08:00).
    const tz = (row.timezone ?? expectedTimezone).trim();
    if (tz !== expectedTimezone && !ACCEPTED_MYT_TIMEZONES.has(tz)) {
      const msg = `Timezone mismatch "${tz}": expected ${expectedTimezone} (MYT / +08:00). Verify billing boundary alignment.`;
      rowErrors.push(msg);
      issues.push({ rowIndex, period, code: 'INVALID_UNIT', severity: 'ERROR', message: msg });
    }

    // Negative / NaN checks across all numeric fields.
    const numericFields: [string, number | null | undefined][] = [
      ['actualKwh', row.actualKwh],
      ['weatherAdjustedKwh', row.weatherAdjustedKwh],
      ['baselineKwh', row.baselineKwh],
      ['gridImportKwh', row.gridImportKwh],
      ['demandKwh', row.demandKwh],
      ['billRm', row.billRm],
      ['coveragePct', row.coveragePct],
    ];

    for (const [field, val] of numericFields) {
      if (val === undefined || val === null) continue;
      if (!Number.isFinite(val)) {
        const msg = `Field "${field}" is not a valid finite number.`;
        rowErrors.push(msg);
        issues.push({ rowIndex, period, code: 'IMPOSSIBLE_VALUE', severity: 'ERROR', message: msg });
      } else if (val < 0) {
        const msg = `Negative value not permitted for "${field}" (${val}).`;
        rowErrors.push(msg);
        issues.push({ rowIndex, period, code: 'NEGATIVE_VALUE', severity: 'ERROR', message: msg });
      }
    }

    // Coverage bounds check (0..100).
    if (Number.isFinite(row.coveragePct) && row.coveragePct > 100) {
      const msg = `Impossible coverage percentage (${row.coveragePct}% > 100%).`;
      rowErrors.push(msg);
      issues.push({ rowIndex, period, code: 'IMPOSSIBLE_VALUE', severity: 'ERROR', message: msg });
    }

    // Physical upper-bound check on PV generation: cannot exceed nameplate kWp * 24h * days.
    if (
      startMs !== null &&
      endMs !== null &&
      endMs >= startMs &&
      row.actualKwh !== null &&
      row.actualKwh !== undefined &&
      Number.isFinite(row.actualKwh) &&
      row.actualKwh >= 0
    ) {
      const maxPhysicalKwh = installedCapacityKwp * 24 * daysInclusive(startMs, endMs);
      if (row.actualKwh > maxPhysicalKwh) {
        const msg = `Physically impossible PV generation (${row.actualKwh.toLocaleString()} kWh exceeds 24h nameplate ceiling of ${maxPhysicalKwh.toLocaleString()} kWh for ${installedCapacityKwp} kWp).`;
        rowErrors.push(msg);
        issues.push({ rowIndex, period, code: 'IMPOSSIBLE_VALUE', severity: 'ERROR', message: msg });
      }
    }

    // Duplicate & overlapping period detection against existing + current batch.
    if (startMs !== null && endMs !== null && endMs >= startMs) {
      const allPrior = [
        ...existingIntervals.filter((e) => e.startMs !== null && e.endMs !== null) as {
          periodStart: string;
          periodEnd: string;
          startMs: number;
          endMs: number;
        }[],
        ...seenBatchIntervals,
      ];

      for (const prior of allPrior) {
        if (prior.startMs === startMs && prior.endMs === endMs) {
          const msg = `Duplicate observation period (${period}) already exists.`;
          rowErrors.push(msg);
          issues.push({ rowIndex, period, code: 'DUPLICATE_PERIOD', severity: 'ERROR', message: msg });
          break;
        }
        if (startMs <= prior.endMs && endMs >= prior.startMs) {
          const msg = `Overlapping interval (${period}) conflicts with ${prior.periodStart}..${prior.periodEnd}.`;
          rowErrors.push(msg);
          issues.push({ rowIndex, period, code: 'OVERLAPPING_PERIOD', severity: 'ERROR', message: msg });
          break;
        }
      }
    }

    if (rowErrors.length > 0) {
      rejected.push({ rowIndex, row, reasons: rowErrors });
      return;
    }

    // Warnings (accepted with explicit provenance/limitation flags).
    const billOnly =
      (row.source === 'MANUAL_BILL' || row.source === 'UPLOADED_BILL') &&
      (row.actualKwh === null || row.actualKwh === undefined);

    if (billOnly) {
      issues.push({
        rowIndex,
        period,
        code: 'BILL_ONLY_NO_GENERATION',
        severity: 'WARNING',
        message:
          'Bill-only record imported: distinguishes grid import from total demand and cannot prove PV generation without generation meter data.',
      });
    }

    if (row.coveragePct < coverageThresholdPct) {
      issues.push({
        rowIndex,
        period,
        code: 'LOW_COVERAGE',
        severity: 'WARNING',
        message: `Coverage (${row.coveragePct}%) is below ${coverageThresholdPct}% gate; deviation percentages will remain N/A (null) with no silent interpolation.`,
      });
    }

    if (startMs !== null && endMs !== null) {
      seenBatchIntervals.push({
        rowIndex,
        periodStart: row.periodStart,
        periodEnd: row.periodEnd,
        startMs,
        endMs,
      });
    }

    const exclusionReason = exclusions[rowIndex]?.trim();
    const excluded = Boolean(exclusionReason);

    const candidateObs: MonitoringObservation = {
      id: `OBS-IMP-${row.periodStart.replace(/-/g, '')}-${rowIndex + 1}`,
      siteId,
      periodStart: row.periodStart,
      periodEnd: row.periodEnd,
      baselineKwh: row.baselineKwh ?? null,
      weatherAdjustedKwh: row.weatherAdjustedKwh ?? null,
      actualKwh: row.actualKwh ?? null,
      gridImportKwh: row.gridImportKwh ?? null,
      demandKwh: row.demandKwh ?? null,
      billRm: row.billRm ?? null,
      coveragePct: row.coveragePct,
      baselineDeviationPct: null,
      adjustedDeviationPct: null,
      status: excluded ? 'EXCLUDED' : 'OPEN',
      decision: excluded ? 'EXCLUDED_BY_USER' : 'PENDING_REVIEW',
      source: row.source,
      sourceLabel:
        row.source === 'MANUAL_BILL' || row.source === 'UPLOADED_BILL'
          ? 'Imported bill (not live monitoring; grid import only)'
          : `Imported ${row.source.toLowerCase().replace(/_/g, ' ')} (not live monitoring)`,
      cadence: row.cadence ?? 'MONTHLY',
      isSimulated: row.source === 'DEMO_FIXTURE',
      importedAt: nowIso,
      excluded,
      exclusionReason: excluded ? exclusionReason : undefined,
    };

    const dev = evaluateObservationDeviation(candidateObs, coverageThresholdPct);
    candidateObs.baselineDeviationPct = dev.baselineDeviationPct;
    candidateObs.adjustedDeviationPct = dev.adjustedDeviationPct;
    if (!excluded && !dev.coverageSufficient) {
      candidateObs.decision = 'REQUEST_MORE_DATA';
    }

    accepted.push(candidateObs);
  });

  // Detect chronological missing interval gaps across combined active timeline (no silent interpolation!).
  const combinedActive = [
    ...existingObservations.filter((o) => !o.excluded && o.status !== 'EXCLUDED'),
    ...accepted.filter((o) => !o.excluded),
  ]
    .map((o) => ({
      periodStart: o.periodStart,
      periodEnd: o.periodEnd,
      startMs: parseIsoDateMs(o.periodStart),
      endMs: parseIsoDateMs(o.periodEnd),
    }))
    .filter((o): o is { periodStart: string; periodEnd: string; startMs: number; endMs: number } => o.startMs !== null && o.endMs !== null)
    .sort((a, b) => a.startMs - b.startMs);

  const missingIntervalGaps: MissingIntervalGap[] = [];
  for (let i = 1; i < combinedActive.length; i += 1) {
    const prev = combinedActive[i - 1];
    const curr = combinedActive[i];
    const gapDays = Math.floor((curr.startMs - prev.endMs) / 86_400_000) - 1;
    if (gapDays > 0) {
      missingIntervalGaps.push({
        afterPeriodEnd: prev.periodEnd,
        beforePeriodStart: curr.periodStart,
        gapDays,
        interpolated: false,
      });
      issues.push({
        rowIndex: -1,
        period: `${prev.periodEnd}..${curr.periodStart}`,
        code: 'MISSING_INTERVAL',
        severity: 'WARNING',
        message: `Missing interval of ${gapDays} day(s) between ${prev.periodEnd} and ${curr.periodStart}. Not interpolated automatically.`,
      });
    }
  }

  return {
    accepted,
    rejected,
    issues,
    missingIntervalGaps,
    isLiveMonitoring: false,
  };
}
