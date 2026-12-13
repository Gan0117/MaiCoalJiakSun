/**
 * Memory-only Zustand store for Package 04 Continuous Monitoring, Diagnosis,
 * Revision Review, Alert Settings & Telemetry Adapter Status.
 *
 * Requirements: FR-081 to FR-090, FR-094, FR-095, NFR-022.
 * - Private monitoring/energy records stay strictly in memory (NO localStorage).
 * - Original approved baseline SNAP-C-001 is deep-frozen and immutable.
 * - Emits OBSERVATION_IMPORTED, DIAGNOSIS_CREATED, REVISION_APPROVED on @/stores/events.
 * - Subscribes to POLICY_VERSION_PUBLISHED without mutating SNAP-C-001.
 * - Registers reset handler with registerReset('p04:monitoring', ...).
 */
import { create } from 'zustand';
import type { Role, ScenarioResult } from '@/contracts/domain';
import type {
  DeviceAdapterStatus,
  DiagnosisEventRecord,
  MonitoringAlertSettings,
  MonitoringObservation,
  ObservationImportRow,
  RevisionProposal,
} from '@/contracts/p04';
import rawFixture from '@/fixtures/enerpath.v1.json';
import {
  DEFAULT_MONITORING_SETTINGS,
  evaluateSustainedTriggers,
  parseObservationCsv,
  validateObservationImport,
  type ExtendedObservationImportResult,
  type ObservationValidationOptions,
  type SevereSafetyAlarm,
  type TriggerEvaluationSummary,
} from '@/domain/monitoring/calculations';
import {
  buildDiagnosisEvent,
  createOfflineCalibrationRequest,
  type DiagnosisContext,
  type OfflineCalibrationRequest,
} from '@/domain/monitoring/diagnosis';
import {
  buildNonExpansionAlternatives,
  buildStudioRevisionHandoff,
  recordCommissioningEvidence,
  resolveExpansionCases,
  resolveLowWeatherStressCase,
  transitionRevisionReview,
  type CommissioningEvidenceInput,
  type ExpansionScenarioSet,
  type LowWeatherStressResult,
  type RevisionAuditEntry,
  type RevisionTransitionInput,
  type RevisionTransitionResult,
  type StudioRevisionHandoff,
} from '@/domain/monitoring/revisions';
import { emit, subscribe } from './events';
import { registerReset } from './reset';

/* -------------------------------------------------------------------------- */
/* Store-specific types                                                       */
/* -------------------------------------------------------------------------- */

export interface ImmutableBaselineSnapshot {
  readonly id: string;
  readonly name: string;
  readonly createdAt: string;
  readonly status: 'APPROVED';
  readonly projectId: string;
  readonly siteId: string;
  readonly scenarioId: string;
  readonly revision: number;
  readonly installedCapacityKwp: number;
  readonly acCapacityKw: number;
  readonly annualExpectedGenerationKwh: number;
  readonly annualDemandKwh: number;
  readonly commissioningDate: string;
  readonly result: Readonly<ScenarioResult>;
}

export type LifecycleEventKind =
  | 'POLICY_UPDATE'
  | 'CONTRACT_EXPIRY'
  | 'ATAP_EXPIRY'
  | 'OUTAGE'
  | 'STALE_DATA'
  | 'ANOMALY'
  | 'EXPANSION_REQUEST';

export interface MonitoringLifecycleEvent {
  id: string;
  projectId: string;
  siteId: string;
  kind: LifecycleEventKind;
  severity: 'INFO' | 'WARNING' | 'CRITICAL';
  title: string;
  detail: string;
  occurredAt: string;
  acknowledged: boolean;
  linkedEntityId?: string;
}

export interface AssetHealthRecord {
  id: string;
  siteId: string;
  kind: 'PV_ARRAY' | 'INVERTER' | 'REVENUE_METER';
  label: string;
  ratedCapacityLabel: string;
  commissioningDate: string;
  maintenanceStatus: 'OK_DEMO' | 'INSPECTION_DUE' | 'ALARM_ACTIVE';
  lastMaintenanceDate: string | null;
  activeAlarms: SevereSafetyAlarm[];
  note: string;
}

export interface PolicyStaleNotice {
  priorVersionId: string;
  successorVersionId: string;
  receivedAt: string;
  baselinePreserved: true;
  message: string;
}

interface FixtureMonitoringRow {
  id: string;
  siteId: string;
  periodStart: string;
  periodEnd: string;
  baselineKwh: number | null;
  weatherAdjustedKwh: number | null;
  actualKwh: number | null;
  coveragePct: number;
  baselineDeviationPct: number | null;
  adjustedDeviationPct: number | null;
  status: 'OPEN' | 'INVESTIGATING' | 'REVIEWED' | 'CLOSED';
  decision: string;
  weatherEvidence?: string;
}

interface FixtureSnapshotRow {
  id: string;
  name: string;
  createdAt: string;
  status: string;
  input: {
    projectId: string;
    siteId: string;
    scenarioId: string;
    revision: number;
    implementationDate?: string;
  };
  result: ScenarioResult;
}

interface FixtureExpansionReview {
  id: string;
  parentId: string;
  status: 'IN_REVIEW';
  proposedAdditionalKwp: number;
  actualInstalledKwp: number;
  requiredApproval: string[];
  acceptChangesInstalledState: false;
  declinePreservesOriginal: true;
}

/* -------------------------------------------------------------------------- */
/* Seed builders (immutable baseline + canonical fixture hydration)           */
/* -------------------------------------------------------------------------- */

function deepFreeze<T>(obj: T): Readonly<T> {
  if (obj && typeof obj === 'object' && !Object.isFrozen(obj)) {
    Object.freeze(obj);
    for (const value of Object.values(obj as Record<string, unknown>)) {
      deepFreeze(value);
    }
  }
  return obj;
}

function buildImmutableBaseline(): Readonly<ImmutableBaselineSnapshot> {
  const snapshots = (rawFixture as unknown as { scenarioSnapshots: FixtureSnapshotRow[] }).scenarioSnapshots;
  const snapC = snapshots.find((s) => s.id === 'SNAP-C-001') ?? snapshots[0];
  const clonedResult = structuredClone(snapC.result);

  return deepFreeze({
    id: snapC.id,
    name: snapC.name,
    createdAt: snapC.createdAt,
    status: 'APPROVED' as const,
    projectId: snapC.input.projectId,
    siteId: snapC.input.siteId,
    scenarioId: snapC.input.scenarioId,
    revision: snapC.input.revision,
    installedCapacityKwp: clonedResult.capacityKwp.value ?? 200,
    acCapacityKw: 180,
    annualExpectedGenerationKwh: clonedResult.annualGenerationKwh.value ?? 270000,
    annualDemandKwh: 1_200_000,
    commissioningDate: snapC.input.implementationDate ?? '2027-01-01',
    result: clonedResult,
  });
}

function buildSeedObservations(): MonitoringObservation[] {
  const rows = (rawFixture as unknown as { monitoring: FixtureMonitoringRow[] }).monitoring;
  return rows.map((row) => ({
    id: row.id,
    siteId: row.siteId,
    periodStart: row.periodStart,
    periodEnd: row.periodEnd,
    baselineKwh: row.baselineKwh,
    weatherAdjustedKwh: row.weatherAdjustedKwh,
    actualKwh: row.actualKwh,
    gridImportKwh: null,
    demandKwh: null,
    billRm: null,
    coveragePct: row.coveragePct,
    baselineDeviationPct: row.baselineDeviationPct,
    adjustedDeviationPct: row.adjustedDeviationPct,
    status: row.status,
    decision: row.decision,
    weatherEvidence: row.weatherEvidence,
    source: 'DEMO_FIXTURE',
    sourceLabel: 'Canonical demo observation (simulated future history; not live telemetry)',
    cadence: 'MONTHLY',
    isSimulated: true,
    importedAt: '2027-07-01T09:00:00+08:00',
  }));
}

function buildSeedSettings(): MonitoringAlertSettings {
  const raw = (rawFixture as unknown as { monitoringSettings: Partial<MonitoringAlertSettings> }).monitoringSettings;
  return {
    ...DEFAULT_MONITORING_SETTINGS,
    coverageThresholdPct: raw.coverageThresholdPct ?? 90,
    weatherAdjustedAlarmPct: raw.weatherAdjustedAlarmPct ?? -10,
    consecutivePeriodsForPersistentAlert: raw.consecutivePeriodsForPersistentAlert ?? 2,
    thresholdOrigin: raw.thresholdOrigin ?? DEFAULT_MONITORING_SETTINGS.thresholdOrigin,
    shortWeatherEventAction: raw.shortWeatherEventAction ?? DEFAULT_MONITORING_SETTINGS.shortWeatherEventAction,
    modelUpdate: raw.modelUpdate ?? DEFAULT_MONITORING_SETTINGS.modelUpdate,
  };
}

function buildSeedDiagnosisEvents(
  observations: readonly MonitoringObservation[],
  triggers: TriggerEvaluationSummary,
): DiagnosisEventRecord[] {
  const byId = new Map(triggers.items.map((item) => [item.observationId, item]));
  return observations
    .map((obs) => {
      const trigger = byId.get(obs.id);
      if (!trigger) return null;
      return buildDiagnosisEvent(obs, trigger, {
        projectId: 'PROJ-C',
        baselineSnapshotId: 'SNAP-C-001',
        nowIso: '2027-07-01T09:05:00+08:00',
      });
    })
    .filter((d): d is DiagnosisEventRecord => d !== null);
}

function buildSeedRevisionReviews(expansion: ExpansionScenarioSet): RevisionProposal[] {
  const raw = (rawFixture as unknown as { expansionReview: FixtureExpansionReview }).expansionReview;
  const case50 = expansion.cases.find((c) => c.newKwp === raw.proposedAdditionalKwp);

  return [
    {
      id: raw.id,
      projectId: 'PROJ-C',
      parentSnapshotId: raw.parentId,
      diagnosisEventId: 'DIAG-OBS-FAULT-2',
      status: raw.status,
      proposedAdditionalKwp: raw.proposedAdditionalKwp,
      actualInstalledKwp: raw.actualInstalledKwp,
      proposedTotalKwp: raw.actualInstalledKwp + raw.proposedAdditionalKwp,
      incrementalCapexRm: case50?.incrementalCapexRm ?? 150_000,
      incrementalAnnualNetRm: case50?.incrementalAnnualNetRm ?? 13_687.5,
      incrementalPaybackYears: case50?.simpleIncrementalPaybackYears ?? 10.95890411,
      requiredApproval: [...raw.requiredApproval],
      acceptChangesInstalledState: false,
      declinePreservesOriginal: true,
      decision: 'PENDING',
      alternatives: buildNonExpansionAlternatives({
        demandGrowthPct: expansion.demandGrowthPct,
        installedCapacityKwp: raw.actualInstalledKwp,
        persistentAnomaly: true,
      }),
    },
  ];
}

function buildSeedLifecycleEvents(): MonitoringLifecycleEvent[] {
  return [
    {
      id: 'EVT-MON-ANOMALY',
      projectId: 'PROJ-C',
      siteId: 'SITE-C',
      kind: 'ANOMALY',
      severity: 'CRITICAL',
      title: 'Persistent weather-adjusted residual across Apr–May 2027',
      detail: 'OBS-FAULT-1 (-21.74%) and OBS-FAULT-2 (-24.44%) exceeded -10% threshold for 2 consecutive periods. Inspection & model validation recommended.',
      occurredAt: '2027-06-01T09:00:00+08:00',
      acknowledged: false,
      linkedEntityId: 'DIAG-OBS-FAULT-2',
    },
    {
      id: 'EVT-MON-STALE',
      projectId: 'PROJ-C',
      siteId: 'SITE-C',
      kind: 'STALE_DATA',
      severity: 'WARNING',
      title: 'June 2027 telemetry incomplete (60% coverage)',
      detail: 'OBS-MISSING is below the 90% coverage gate; deviation percentage is withheld until complete meter/inverter logs are imported.',
      occurredAt: '2027-07-01T09:00:00+08:00',
      acknowledged: false,
      linkedEntityId: 'OBS-MISSING',
    },
    {
      id: 'EVT-MON-EXPANSION',
      projectId: 'PROJ-C',
      siteId: 'SITE-C',
      kind: 'EXPANSION_REQUEST',
      severity: 'INFO',
      title: '2028 demand growth (+25% to 1.5 GWh) review queued',
      detail: 'REV-C-002 evaluates +50 kWp expansion against maintain, load reschedule, GET, and repair alternatives. Installed baseline remains 200 kWp.',
      occurredAt: '2028-01-15T09:00:00+08:00',
      acknowledged: false,
      linkedEntityId: 'REV-C-002',
    },
    {
      id: 'EVT-MON-ATAP',
      projectId: 'PROJ-C',
      siteId: 'SITE-C',
      kind: 'ATAP_EXPIRY',
      severity: 'INFO',
      title: 'Solar ATAP 10-year operating horizon milestone (2036-12-31)',
      detail: 'Modelled ATAP term runs 2027–2036; years 11–25 assume compliant self-consumption only. Expansion does not automatically restart ATAP term.',
      occurredAt: '2027-01-01T09:00:00+08:00',
      acknowledged: true,
    },
    {
      id: 'EVT-MON-CONTRACT',
      projectId: 'PROJ-C',
      siteId: 'SITE-C',
      kind: 'CONTRACT_EXPIRY',
      severity: 'INFO',
      title: 'Loan tenure & O&M review horizon (2036-12-31)',
      detail: '10-year illustrative commercial loan completes in Year 10; inverter replacement budgeted at Year 13 (RM60,000).',
      occurredAt: '2027-01-01T09:00:00+08:00',
      acknowledged: true,
    },
    {
      id: 'EVT-MON-OUTAGE',
      projectId: 'PROJ-C',
      siteId: 'SITE-C',
      kind: 'OUTAGE',
      severity: 'WARNING',
      title: 'Unverified daytime outage / inverter derating check pending',
      detail: 'No automated inverter log feed connected; verify whether Apr–May shortfall coincided with scheduled shutdown or inverter trip.',
      occurredAt: '2027-05-18T14:00:00+08:00',
      acknowledged: false,
    },
  ];
}

function buildSeedAssetHealth(): AssetHealthRecord[] {
  return [
    {
      id: 'ASSET-PV-C-01',
      siteId: 'SITE-C',
      kind: 'PV_ARRAY',
      label: 'Rooftop PV Array (400 × 500 W)',
      ratedCapacityLabel: '200 kWp DC',
      commissioningDate: '2027-01-01',
      maintenanceStatus: 'INSPECTION_DUE',
      lastMaintenanceDate: '2027-01-01',
      activeAlarms: [],
      note: 'Simulated installed baseline from SNAP-C-001; inspection recommended following Apr–May residual.',
    },
    {
      id: 'ASSET-INV-C-01',
      siteId: 'SITE-C',
      kind: 'INVERTER',
      label: 'String Inverters (AC Aggregate)',
      ratedCapacityLabel: '180 kWac',
      commissioningDate: '2027-01-01',
      maintenanceStatus: 'INSPECTION_DUE',
      lastMaintenanceDate: '2027-01-01',
      activeAlarms: [],
      note: 'No live SCADA/inverter API connected; upload inverter CSV to inspect string clipping or fault codes.',
    },
    {
      id: 'ASSET-MTR-C-01',
      siteId: 'SITE-C',
      kind: 'REVENUE_METER',
      label: 'Utility Billing / Import Meter',
      ratedCapacityLabel: '300 kW MD baseline',
      commissioningDate: '2027-01-01',
      maintenanceStatus: 'OK_DEMO',
      lastMaintenanceDate: '2027-01-01',
      activeAlarms: [],
      note: 'Monthly bill imports record grid import only and cannot prove PV generation independently.',
    },
  ];
}

function buildSeedAdapterStatus(): DeviceAdapterStatus {
  return {
    adapterName: 'MaiCoalJiakSun Offline Telemetry & Weather Adapter (Demo)',
    mode: 'MOCK_OFFLINE',
    lastSyncAt: '2027-07-01T09:00:00+08:00',
    status: 'OFFLINE_DEMO',
    note: 'No live inverter, SCADA, or weather API connected. Monthly uploads and demo fixtures are never labelled as live monitoring (FR-095).',
  };
}

function createInitialState() {
  const baselineSnapshot = buildImmutableBaseline();
  const observations = buildSeedObservations();
  const defaultSettings = buildSeedSettings();
  const severeAlarmsByObsId: Record<string, SevereSafetyAlarm> = {};
  const triggerSummary = evaluateSustainedTriggers(observations, defaultSettings, severeAlarmsByObsId);
  const diagnosisEvents = buildSeedDiagnosisEvents(observations, triggerSummary);
  const activeStressCase = resolveLowWeatherStressCase(0.8, baselineSnapshot.installedCapacityKwp);
  const activeExpansionCases = resolveExpansionCases({
    annualDemandKwh: 1_500_000,
    installedCapacityKwp: baselineSnapshot.installedCapacityKwp,
  });
  const revisionReviews = buildSeedRevisionReviews(activeExpansionCases);

  return {
    projectId: 'PROJ-C',
    siteId: 'SITE-C',
    baselineSnapshot,
    observations,
    severeAlarmsByObsId,
    triggerSummary,
    diagnosisEvents,
    lifecycleEvents: buildSeedLifecycleEvents(),
    assetHealth: buildSeedAssetHealth(),
    settingsByProject: { 'PROJ-C': defaultSettings } as Record<string, MonitoringAlertSettings>,
    settingsHistoryByProject: { 'PROJ-C': [defaultSettings] } as Record<string, MonitoringAlertSettings[]>,
    adapterStatus: buildSeedAdapterStatus(),
    revisionReviews,
    revisionAuditLog: [] as RevisionAuditEntry[],
    calibrationRequests: [] as OfflineCalibrationRequest[],
    activeStressCase,
    activeExpansionCases,
    policyStaleNotice: null as PolicyStaleNotice | null,
    lastImportResult: null as ExtendedObservationImportResult | null,
    eventRevision: 1,
  };
}

/* -------------------------------------------------------------------------- */
/* Store interface & actions                                                  */
/* -------------------------------------------------------------------------- */

export interface ImportObservationsStoreOptions extends Partial<ObservationValidationOptions> {
  projectId?: string;
}

export interface P04MonitoringState extends ReturnType<typeof createInitialState> {
  importObservations: (
    rows: readonly ObservationImportRow[],
    options?: ImportObservationsStoreOptions,
  ) => ExtendedObservationImportResult;
  importObservationsCsv: (
    csvText: string,
    options?: ImportObservationsStoreOptions,
  ) => ExtendedObservationImportResult;
  excludeObservation: (observationId: string, reason: string) => void;
  recordSafetyAlarm: (observationId: string, alarm: SevereSafetyAlarm) => DiagnosisEventRecord | null;
  runDiagnosisForObservation: (observationId: string, context?: DiagnosisContext) => DiagnosisEventRecord | null;
  snoozeDiagnosisEvent: (diagnosisId: string, reason: string, snoozedUntil?: string) => boolean;
  requestModelCalibration: (
    diagnosisEventId: string,
    rationale: string,
    requestedByRole?: Role,
  ) => OfflineCalibrationRequest;
  simulateLowWeatherStress: (weatherFactor?: number, capacityKwp?: number) => LowWeatherStressResult;
  simulateDemandGrowth: (
    annualDemandKwh?: number,
    additionalKwpOptions?: readonly number[],
  ) => ExpansionScenarioSet;
  updateAlertSettings: (
    projectId: string,
    patch: Partial<
      Pick<
        MonitoringAlertSettings,
        | 'coverageThresholdPct'
        | 'weatherAdjustedAlarmPct'
        | 'consecutivePeriodsForPersistentAlert'
        | 'dailyIntervalAlarmPct'
      >
    >,
    updatedBy?: string,
  ) => MonitoringAlertSettings;
  reviewRevision: (reviewId: string, input: RevisionTransitionInput) => RevisionTransitionResult;
  recordRevisionCommissioning: (
    reviewId: string,
    evidence: CommissioningEvidenceInput,
  ) => RevisionTransitionResult;
  getStudioHandoff: (reviewId: string) => StudioRevisionHandoff | null;
  setAdapterStatus: (patch: Partial<DeviceAdapterStatus>) => void;
  simulateAdapterFailure: (reason: string) => void;
  retryAdapterSync: () => void;
  acknowledgeLifecycleEvent: (eventId: string) => void;
  reset: () => void;
}

/**
 * Memory-only Zustand store (NFR-022): private monitoring records, uploaded
 * readings, and diagnosis/revision records are never persisted to localStorage.
 */
export const useP04Monitoring = create<P04MonitoringState>((set, get) => ({
  ...createInitialState(),

  importObservations: (rows, options) => {
    const state = get();
    const targetProjectId = options?.projectId ?? state.projectId;
    const targetSiteId = options?.siteId ?? (targetProjectId === 'PROJ-C' ? state.siteId : targetProjectId);
    const settings = state.settingsByProject[targetProjectId] ?? state.settingsByProject[state.projectId] ?? DEFAULT_MONITORING_SETTINGS;
    const result = validateObservationImport(rows, {
      siteId: targetSiteId,
      existingObservations: state.observations,
      installedCapacityKwp: options?.installedCapacityKwp ?? state.baselineSnapshot.installedCapacityKwp,
      coverageThresholdPct: options?.coverageThresholdPct ?? settings.coverageThresholdPct,
      expectedTimezone: options?.expectedTimezone,
      exclusions: options?.exclusions,
      nowIso: options?.nowIso,
    });

    if (result.accepted.length === 0) {
      set({ lastImportResult: result });
      return result;
    }

    const nextObservations = [...state.observations, ...result.accepted];
    const projCSummary = evaluateSustainedTriggers(
      nextObservations.filter((o) => o.siteId === state.siteId),
      state.settingsByProject[state.projectId] ?? DEFAULT_MONITORING_SETTINGS,
      state.severeAlarmsByObsId,
    );
    const siteTriggers =
      targetSiteId === state.siteId
        ? projCSummary
        : evaluateSustainedTriggers(
            nextObservations.filter((o) => o.siteId === targetSiteId),
            settings,
            state.severeAlarmsByObsId,
          );
    const triggerByObsId = new Map(siteTriggers.items.map((item) => [item.observationId, item]));
    const baselineIdForTarget =
      targetProjectId === 'PROJ-C' ? state.baselineSnapshot.id : `SNAP-${targetProjectId}-COMM`;

    // Sync calculated decision actions onto newly accepted observations.
    const enrichedObservations = nextObservations.map((obs) => {
      if (obs.siteId !== targetSiteId || obs.excluded) return obs;
      const trig = triggerByObsId.get(obs.id);
      if (!trig) return obs;
      return {
        ...obs,
        baselineDeviationPct: trig.deviation.baselineDeviationPct,
        adjustedDeviationPct: trig.deviation.adjustedDeviationPct,
        decision: trig.action,
      };
    });

    const createdDiagnoses: DiagnosisEventRecord[] = [];
    for (const acceptedObs of result.accepted) {
      if (acceptedObs.excluded) continue;
      const trig = triggerByObsId.get(acceptedObs.id);
      if (trig && (trig.requiresReviewEvent || trig.triggerKind === 'INSUFFICIENT_DATA')) {
        createdDiagnoses.push(
          buildDiagnosisEvent(acceptedObs, trig, {
            projectId: targetProjectId,
            baselineSnapshotId: baselineIdForTarget,
          }),
        );
      }
    }

    const nextRevision = state.eventRevision + 1;
    set({
      observations: enrichedObservations,
      triggerSummary: projCSummary,
      diagnosisEvents: [...createdDiagnoses, ...state.diagnosisEvents],
      lastImportResult: result,
      eventRevision: nextRevision,
    });

    emit({
      type: 'OBSERVATION_IMPORTED',
      projectId: targetProjectId,
      scenarioId: targetProjectId === 'PROJ-C' ? state.baselineSnapshot.scenarioId : 'COMMISSIONED-DEMO',
      snapshotId: baselineIdForTarget,
      revision: nextRevision,
      action: `Imported ${result.accepted.length} observation(s)`,
    });

    for (const diag of createdDiagnoses) {
      emit({
        type: 'DIAGNOSIS_CREATED',
        projectId: targetProjectId,
        scenarioId: targetProjectId === 'PROJ-C' ? state.baselineSnapshot.scenarioId : 'COMMISSIONED-DEMO',
        snapshotId: baselineIdForTarget,
        revision: nextRevision,
        action: `Created diagnosis ${diag.id}`,
      });
    }

    return result;
  },

  importObservationsCsv: (csvText, options) => {
    const parsedRows = parseObservationCsv(csvText);
    return get().importObservations(parsedRows, options);
  },

  excludeObservation: (observationId, reason) => {
    const state = get();
    const target = state.observations.find((o) => o.id === observationId);
    if (!target) return;
    const settings = state.settingsByProject[state.projectId] ?? DEFAULT_MONITORING_SETTINGS;
    const nextObservations = state.observations.map((obs) =>
      obs.id === observationId
        ? {
            ...obs,
            excluded: true,
            exclusionReason: reason.trim() || 'Excluded by user',
            status: 'EXCLUDED' as const,
            decision: 'EXCLUDED_BY_USER',
          }
        : obs,
    );
    const activeSiteId = state.projectId === 'PROJ-C' ? 'SITE-C' : state.projectId;
    const nextTriggers = evaluateSustainedTriggers(
      nextObservations.filter((o) => o.siteId === activeSiteId),
      settings,
      state.severeAlarmsByObsId,
    );
    const obsById = new Map(nextObservations.map((o) => [o.id, o]));
    const trigByObsId = new Map(nextTriggers.items.map((t) => [t.observationId, t]));
    const nextDiagnoses = state.diagnosisEvents.map((diag) => {
      if (diag.observationIds.includes(observationId)) {
        const allExcluded = diag.observationIds.every((id) => obsById.get(id)?.excluded);
        if (allExcluded) {
          return {
            ...diag,
            status: 'CLOSED' as const,
            persistentTriggerMet: false,
            snoozeReason: reason.trim() || 'Excluded by user',
          };
        }
      }
      if (diag.status === 'SNOOZED' || diag.status === 'CLOSED') return diag;
      const anyPersistent = diag.observationIds.some(
        (id) => trigByObsId.get(id)?.triggerKind === 'PERSISTENT_RESIDUAL',
      );
      return { ...diag, persistentTriggerMet: anyPersistent };
    });
    set({
      observations: nextObservations,
      triggerSummary: nextTriggers,
      diagnosisEvents: nextDiagnoses,
      eventRevision: state.eventRevision + 1,
    });
  },

  recordSafetyAlarm: (observationId, alarm) => {
    const state = get();
    const obs = state.observations.find((o) => o.id === observationId);
    if (!obs) return null;

    const settings = state.settingsByProject[state.projectId] ?? DEFAULT_MONITORING_SETTINGS;
    const nextAlarms = { ...state.severeAlarmsByObsId, [observationId]: alarm };
    const nextTriggers = evaluateSustainedTriggers(state.observations, settings, nextAlarms);
    const trig = nextTriggers.items.find((i) => i.observationId === observationId);
    if (!trig) return null;

    const diag = buildDiagnosisEvent(obs, trig, {
      projectId: state.projectId,
      baselineSnapshotId: state.baselineSnapshot.id,
      hasSevereAlarm: alarm.severity === 'SEVERE',
    });

    const nextAssetHealth = state.assetHealth.map((asset) =>
      asset.kind === 'INVERTER'
        ? {
            ...asset,
            maintenanceStatus: 'ALARM_ACTIVE' as const,
            activeAlarms: [alarm, ...asset.activeAlarms],
          }
        : asset,
    );

    const alarmEvent: MonitoringLifecycleEvent = {
      id: `EVT-ALARM-${Date.now()}`,
      projectId: state.projectId,
      siteId: state.siteId,
      kind: 'ANOMALY',
      severity: alarm.severity === 'SEVERE' ? 'CRITICAL' : 'WARNING',
      title: `Asset safety alarm: ${alarm.code}`,
      detail: alarm.message,
      occurredAt: alarm.observedAt,
      acknowledged: false,
      linkedEntityId: diag.id,
    };

    const nextRevision = state.eventRevision + 1;
    set({
      severeAlarmsByObsId: nextAlarms,
      triggerSummary: nextTriggers,
      diagnosisEvents: [diag, ...state.diagnosisEvents.filter((d) => d.id !== diag.id)],
      assetHealth: nextAssetHealth,
      lifecycleEvents: [alarmEvent, ...state.lifecycleEvents],
      eventRevision: nextRevision,
    });

    emit({
      type: 'DIAGNOSIS_CREATED',
      projectId: state.projectId,
      scenarioId: state.baselineSnapshot.scenarioId,
      snapshotId: state.baselineSnapshot.id,
      revision: nextRevision,
      action: `Immediate inspection diagnosis ${diag.id} (${alarm.code})`,
    });

    return diag;
  },

  runDiagnosisForObservation: (observationId, context) => {
    const state = get();
    const obs = state.observations.find((o) => o.id === observationId);
    const trig = state.triggerSummary.items.find((i) => i.observationId === observationId);
    if (!obs || !trig) return null;

    const diag = buildDiagnosisEvent(obs, trig, {
      projectId: state.projectId,
      baselineSnapshotId: state.baselineSnapshot.id,
      ...context,
    });

    const nextRevision = state.eventRevision + 1;
    set({
      diagnosisEvents: [diag, ...state.diagnosisEvents.filter((d) => d.id !== diag.id)],
      eventRevision: nextRevision,
    });

    emit({
      type: 'DIAGNOSIS_CREATED',
      projectId: state.projectId,
      scenarioId: state.baselineSnapshot.scenarioId,
      snapshotId: state.baselineSnapshot.id,
      revision: nextRevision,
      action: `Diagnosis evaluated for ${observationId}`,
    });

    return diag;
  },

  snoozeDiagnosisEvent: (diagnosisId, reason, snoozedUntil) => {
    const trimmed = reason.trim();
    if (!trimmed) return false;
    set((state) => ({
      diagnosisEvents: state.diagnosisEvents.map((d) =>
        d.id === diagnosisId
          ? {
              ...d,
              status: 'SNOOZED',
              snoozeReason: trimmed,
              snoozedUntil,
            }
          : d,
      ),
    }));
    return true;
  },

  requestModelCalibration: (diagnosisEventId, rationale, requestedByRole = 'BUSINESS') => {
    const state = get();
    const req = createOfflineCalibrationRequest({
      projectId: state.projectId,
      siteId: state.siteId,
      diagnosisEventId,
      baselineSnapshotId: state.baselineSnapshot.id,
      rationale,
      requestedByRole,
    });

    set({
      calibrationRequests: [req, ...state.calibrationRequests],
      diagnosisEvents: state.diagnosisEvents.map((d) =>
        d.id === diagnosisEventId ? { ...d, calibrationRequested: true } : d,
      ),
    });

    return req;
  },

  simulateLowWeatherStress: (weatherFactor = 0.8, capacityKwp) => {
    const state = get();
    const res = resolveLowWeatherStressCase(
      weatherFactor,
      capacityKwp ?? state.baselineSnapshot.installedCapacityKwp,
    );
    set({ activeStressCase: res });
    return res;
  },

  simulateDemandGrowth: (annualDemandKwh = 1_500_000, additionalKwpOptions) => {
    const state = get();
    const res = resolveExpansionCases({
      annualDemandKwh,
      installedCapacityKwp: state.baselineSnapshot.installedCapacityKwp,
      additionalKwpOptions,
    });
    set({ activeExpansionCases: res });
    return res;
  },

  updateAlertSettings: (projectId, patch, updatedBy = 'Business User (demo)') => {
    const state = get();
    const current = state.settingsByProject[projectId] ?? {
      ...DEFAULT_MONITORING_SETTINGS,
      projectId,
    };
    const next: MonitoringAlertSettings = {
      ...current,
      ...patch,
      projectId,
      version: current.version + 1,
      updatedAt: new Date().toISOString(),
      updatedBy,
    };
    const priorHistory = state.settingsHistoryByProject[projectId] ?? [current];
    const activeSiteId = state.projectId === 'PROJ-C' ? 'SITE-C' : state.projectId;
    const nextTriggers =
      projectId === state.projectId
        ? evaluateSustainedTriggers(
            state.observations.filter((o) => o.siteId === activeSiteId),
            next,
            state.severeAlarmsByObsId,
          )
        : state.triggerSummary;
    const trigByObsId = new Map(nextTriggers.items.map((t) => [t.observationId, t]));
    const nextDiagnoses =
      projectId === state.projectId
        ? state.diagnosisEvents.map((diag) => {
            if (diag.status === 'SNOOZED' || diag.status === 'CLOSED') return diag;
            const matching = diag.observationIds.map((id) => trigByObsId.get(id)).filter((t): t is NonNullable<typeof t> => Boolean(t));
            if (matching.length === 0) return diag;
            const sustained = matching.some((t) => t.triggerKind === 'PERSISTENT_RESIDUAL');
            return {
              ...diag,
              persistentTriggerMet: sustained,
            };
          })
        : state.diagnosisEvents;

    set({
      settingsByProject: { ...state.settingsByProject, [projectId]: next },
      settingsHistoryByProject: {
        ...state.settingsHistoryByProject,
        [projectId]: [...priorHistory, next],
      },
      triggerSummary: nextTriggers,
      diagnosisEvents: nextDiagnoses,
    });

    return next;
  },

  reviewRevision: (reviewId, input) => {
    const state = get();
    const current = state.revisionReviews.find((r) => r.id === reviewId);
    if (!current) {
      return {
        ok: false,
        error: `Revision review ${reviewId} not found.`,
        proposal: state.revisionReviews[0],
      };
    }

    const res = transitionRevisionReview(current, input);
    if (!res.ok) return res;

    const nextRevision = state.eventRevision + 1;
    set({
      revisionReviews: state.revisionReviews.map((r) => (r.id === reviewId ? res.proposal : r)),
      revisionAuditLog: res.auditEntry ? [res.auditEntry, ...state.revisionAuditLog] : state.revisionAuditLog,
      eventRevision: nextRevision,
    });

    if (input.action === 'ACCEPT_FOR_INTERNAL_REVIEW') {
      emit({
        type: 'REVISION_APPROVED',
        projectId: state.projectId,
        scenarioId: state.baselineSnapshot.scenarioId,
        snapshotId: state.baselineSnapshot.id,
        revision: nextRevision,
        action: `Internal revision ${reviewId} approved (installed capacity stays ${res.proposal.actualInstalledKwp} kWp until commissioning)`,
      });
    }

    return res;
  },

  recordRevisionCommissioning: (reviewId, evidence) => {
    const state = get();
    const current = state.revisionReviews.find((r) => r.id === reviewId);
    if (!current) {
      return {
        ok: false,
        error: `Revision review ${reviewId} not found.`,
        proposal: state.revisionReviews[0],
      };
    }

    const res = recordCommissioningEvidence(current, evidence);
    if (!res.ok) return res;

    set({
      revisionReviews: state.revisionReviews.map((r) => (r.id === reviewId ? res.proposal : r)),
      revisionAuditLog: res.auditEntry ? [res.auditEntry, ...state.revisionAuditLog] : state.revisionAuditLog,
    });

    return res;
  },

  getStudioHandoff: (reviewId) => {
    const review = get().revisionReviews.find((r) => r.id === reviewId);
    return review ? buildStudioRevisionHandoff(review) : null;
  },

  setAdapterStatus: (patch) => {
    set((state) => ({
      adapterStatus: { ...state.adapterStatus, ...patch },
    }));
  },

  simulateAdapterFailure: (reason) => {
    const nowIso = new Date().toISOString();
    set((state) => ({
      adapterStatus: {
        ...state.adapterStatus,
        mode: 'NOT_CONNECTED',
        status: 'UNAVAILABLE',
        note: `Adapter sync failed (${nowIso}): ${reason}. Showing last imported records; stale data is never presented as live.`,
      },
      lifecycleEvents: [
        {
          id: `EVT-ADAPTER-FAIL-${Date.now()}`,
          projectId: state.projectId,
          siteId: state.siteId,
          kind: 'STALE_DATA',
          severity: 'WARNING',
          title: 'Telemetry/weather adapter unavailable',
          detail: reason,
          occurredAt: nowIso,
          acknowledged: false,
        },
        ...state.lifecycleEvents,
      ],
    }));
  },

  retryAdapterSync: () => {
    set((state) => ({
      adapterStatus: {
        ...state.adapterStatus,
        mode: 'MOCK_OFFLINE',
        status: 'OFFLINE_DEMO',
        lastSyncAt: new Date().toISOString(),
        note: 'Offline demo fixture synchronised. No live inverter or utility API is connected (FR-095).',
      },
    }));
  },

  acknowledgeLifecycleEvent: (eventId) => {
    set((state) => ({
      lifecycleEvents: state.lifecycleEvents.map((evt) =>
        evt.id === eventId ? { ...evt, acknowledged: true } : evt,
      ),
    }));
  },

  reset: () => {
    set(createInitialState());
  },
}));

/* -------------------------------------------------------------------------- */
/* Cross-screen event subscription & Demo reset registration                  */
/* -------------------------------------------------------------------------- */

subscribe((event) => {
  if (event.type !== 'POLICY_VERSION_PUBLISHED') return;
  const nowIso = new Date().toISOString();
  const state = useP04Monitoring.getState();
  const notice: PolicyStaleNotice = {
    priorVersionId: event.priorVersionId,
    successorVersionId: event.successorVersionId,
    receivedAt: nowIso,
    baselinePreserved: true,
    message: `Policy version ${event.successorVersionId} superseded ${event.priorVersionId}. Revision drafts require policy re-evaluation; original approved baseline SNAP-C-001 remains immutable.`,
  };

  useP04Monitoring.setState({
    policyStaleNotice: notice,
    lifecycleEvents: [
      {
        id: `EVT-POL-${Date.now()}`,
        projectId: state.projectId,
        siteId: state.siteId,
        kind: 'POLICY_UPDATE',
        severity: 'WARNING',
        title: `Policy updated: ${event.priorVersionId} → ${event.successorVersionId}`,
        detail: notice.message,
        occurredAt: nowIso,
        acknowledged: false,
      },
      ...state.lifecycleEvents,
    ],
  });
});

registerReset('p04:monitoring', () => {
  useP04Monitoring.getState().reset();
});
