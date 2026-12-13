/**
 * Energy Monitor Page (§6.10, FR-081–086, FR-094, FR-095):
 * - Root container includes `data-tour="monitor"` for GuidedTour.tsx.
 * - Works on both `/app/monitor` and `/app/projects/:projectId/monitor`.
 * - Role guard against `REGIONAL` (aggregate-only analyst).
 * - Uninstalled projects (e.g. PROJ-A) display an honest "System not yet installed"
 *   card with a prominent "Open installed system (PROJ-C)" button.
 * - Installed/simulated-installed project (`PROJ-C`) shows immutable baseline
 *   SNAP-C-001, adapter & sync status bar, separate Baseline vs Weather-Adjusted
 *   vs Actual charts & tables, Diagnosis Inbox, Asset & Lifecycle Timeline,
 *   Observation Import Modal, and Alert Settings Dialog.
 */
import { InfoTip } from '@/components/ui/InfoTip';
import { humanize } from '@/lib/humanize';
import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import {
  Activity,
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  ClipboardList,
  Lock,
  RefreshCw,
  SlidersHorizontal,
  Upload,
  WifiOff,
} from 'lucide-react';
import { DEFAULT_MONITORING_SETTINGS, evaluateSustainedTriggers } from '@/domain/monitoring/calculations';
import { useP04Adoption } from '@/stores/p04Adoption';
import { useP04Monitoring } from '@/stores/p04Monitoring';
import { useProjects } from '@/stores/projects';
import { useSession } from '@/stores/session';
import { canAccessBusinessWorkspace, canMutateProject, roleReadOnlyNotice } from '@/features/auth/permissions';
import { Page } from '@/components/layout/Page';
import { ProjectContextHeader } from '@/components/p04/ProjectContextHeader';
import { ChartWithTable } from '@/components/p04/ChartWithTable';
import { SimulationBanner } from '@/components/evidence/SimulationBanner';
import { EvidenceBadge } from '@/components/evidence/EvidenceBadge';
import { UnauthorisedState } from '@/components/feedback/States';
import { Badge } from '@/components/ui/Badge';
import { Button, ButtonLink } from '@/components/ui/Button';
import { Tabs } from '@/components/ui/Tabs';
import { ObservationImportModal } from './ObservationImportModal';
import { AssetAndEventTimeline } from './AssetAndEventTimeline';
import { AlertSettingsDialog } from './AlertSettingsDialog';

type MonitorTab = 'overview' | 'inbox' | 'assets';

const MONTH_FMT = new Intl.DateTimeFormat('en-MY', { month: 'short', year: 'numeric' });
function fmtMonth(iso: string): string {
  const d = new Date(`${iso.slice(0, 7)}-01T00:00:00`);
  return Number.isNaN(d.getTime()) ? iso.slice(0, 7) : MONTH_FMT.format(d);
}

const NUM = new Intl.NumberFormat('en-MY', { maximumFractionDigits: 2 });

function fmtKwh(v: number | null | undefined): string {
  if (v === null || v === undefined || !Number.isFinite(v)) return 'N/A';
  return NUM.format(v);
}

function fmtPct(v: number | null | undefined): string {
  if (v === null || v === undefined || !Number.isFinite(v)) return 'N/A';
  return `${v > 0 ? '+' : ''}${v.toFixed(2)}%`;
}

export default function EnergyMonitorPage() {
  const navigate = useNavigate();
  const { projectId: routeProjectId } = useParams<{ projectId?: string }>();
  const role = useSession((s) => s.role);
  const activeProjectId = useProjects((s) => s.activeProjectId);

  const baseline = useP04Monitoring((s) => s.baselineSnapshot);
  const observations = useP04Monitoring((s) => s.observations);
  const triggerSummary = useP04Monitoring((s) => s.triggerSummary);
  const diagnosisEvents = useP04Monitoring((s) => s.diagnosisEvents);
  const revisionReviews = useP04Monitoring((s) => s.revisionReviews);
  const adapterStatus = useP04Monitoring((s) => s.adapterStatus);
  const policyStaleNotice = useP04Monitoring((s) => s.policyStaleNotice);
  const settingsByProject = useP04Monitoring((s) => s.settingsByProject);
  const simulateAdapterFailure = useP04Monitoring((s) => s.simulateAdapterFailure);
  const retryAdapterSync = useP04Monitoring((s) => s.retryAdapterSync);
  const excludeObservation = useP04Monitoring((s) => s.excludeObservation);

  const [tab, setTab] = useState<MonitorTab>('overview');
  const [importOpen, setImportOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [excludingId, setExcludingId] = useState<string | null>(null);
  const [excludeReason, setExcludeReason] = useState('');
  const [periodFilter, setPeriodFilter] = useState<'ALL' | '2027-Q1' | '2027-Q2' | 'LAST_3'>('ALL');

  const canMutate = canMutateProject(role);

  // Resolve projectId: route param > activeProjectId > PROJ-C
  const resolvedProjectId = routeProjectId ?? activeProjectId ?? 'PROJ-C';
  const settings = settingsByProject[resolvedProjectId] ?? settingsByProject['PROJ-C'] ?? DEFAULT_MONITORING_SETTINGS;
  const adoptionByProject = useP04Adoption((s) => s.byProject);
  const adoptionSlice = adoptionByProject[resolvedProjectId];
  const loadProjectAdoption = useP04Adoption((s) => s.loadProjectAdoption);
  useEffect(() => {
    if (canAccessBusinessWorkspace(role) && resolvedProjectId !== 'PROJ-C' && !adoptionSlice?.loaded) {
      void loadProjectAdoption(resolvedProjectId);
    }
  }, [role, resolvedProjectId, adoptionSlice?.loaded, loadProjectAdoption]);

  const installedProjects = useMemo(() => {
    const ids = new Set<string>(['PROJ-C']);
    for (const [pid, sl] of Object.entries(adoptionByProject)) {
      if (sl.workstreams.some((w) => w.id === 'INSTALLATION' && w.status === 'COMPLETED_DEMO')) {
        ids.add(pid);
      }
    }
    return [...ids];
  }, [adoptionByProject]);

  const installationWs = adoptionSlice?.workstreams.find((w) => w.id === 'INSTALLATION');
  const isCommissionedInAdoption = installationWs?.status === 'COMPLETED_DEMO';
  const isCanonicalInstalled = resolvedProjectId === 'PROJ-C';
  const isInstalledProject = isCanonicalInstalled || isCommissionedInAdoption;
  const resolvedSiteId = isCanonicalInstalled ? 'SITE-C' : resolvedProjectId;

  // Keep all hooks above early return guards to preserve React hook ordering
  const activeObs = useMemo(
    () =>
      observations
        .filter((o) => o.siteId === resolvedSiteId)
        .slice()
        .sort((a, b) => a.periodStart.localeCompare(b.periodStart)),
    [observations, resolvedSiteId],
  );

  const filteredObs = useMemo(() => {
    if (periodFilter === '2027-Q1') return activeObs.filter((o) => o.periodStart >= '2027-01' && o.periodStart < '2027-04');
    if (periodFilter === '2027-Q2') return activeObs.filter((o) => o.periodStart >= '2027-04' && o.periodStart < '2027-07');
    if (periodFilter === 'LAST_3') return activeObs.slice(-3);
    return activeObs;
  }, [activeObs, periodFilter]);

  const projectTriggerSummary = useMemo(
    () =>
      isCanonicalInstalled
        ? triggerSummary
        : evaluateSustainedTriggers(activeObs, settings, {}),
    [isCanonicalInstalled, triggerSummary, activeObs, settings],
  );

  const projectDiagnoses = useMemo(
    () => diagnosisEvents.filter((d) => d.projectId === resolvedProjectId),
    [diagnosisEvents, resolvedProjectId],
  );

  const projectRevisions = useMemo(
    () => revisionReviews.filter((r) => r.projectId === resolvedProjectId),
    [revisionReviews, resolvedProjectId],
  );

  const diagnosisByObsId = useMemo(() => {
    const map = new Map<string, (typeof projectDiagnoses)[number]>();
    for (const d of projectDiagnoses) {
      for (const oid of d.observationIds) {
        map.set(oid, d);
      }
    }
    return map;
  }, [projectDiagnoses]);

  const triggerByObsId = useMemo(
    () => new Map(projectTriggerSummary.items.map((item) => [item.observationId, item])),
    [projectTriggerSummary.items],
  );

  // Role guard against REGIONAL
  if (!canAccessBusinessWorkspace(role)) {
    return (
      <Page title="Energy Monitor">
        <div data-tour="monitor">
          <UnauthorisedState
            action={
              <ButtonLink to="/app/reports" variant="primary">
                Open Regional Aggregate Reports
              </ButtonLink>
            }
          />
        </div>
      </Page>
    );
  }

  // Honest uninstalled state for PROJ-A, PROJ-B, or user-created drafts
  if (!isInstalledProject) {
    return (
      <Page title="Energy Monitor">
        <div data-tour="monitor" className="space-y-5">
          <ProjectContextHeader
            title="Energy Monitor"
            projectId={resolvedProjectId}
            projectName={resolvedProjectId === 'PROJ-A' ? 'Factory 01 — Kulai' : resolvedProjectId === 'PROJ-B' ? 'Future Industrial Plot — Senai' : `Project ${resolvedProjectId}`}
            scenarioId={resolvedProjectId === 'PROJ-A' ? 'P-LOAN' : 'DRAFT'}
            scenarioRevision={1}
            scenarioStatus="DRAFT"
            role={role}
          />

          <InstallProgressCard
            milestones={adoptionSlice?.milestones ?? []}
            loaded={Boolean(adoptionSlice?.loaded)}
            adoptionHref={`/app/projects/${resolvedProjectId}/adoption`}
            onOpenSample={() => navigate('/app/projects/PROJ-C/monitor')}
          />

          <div className="grid gap-3 sm:grid-cols-3">
            {[
              { icon: <Activity size={16} />, title: 'Monthly generation' },
              { icon: <CheckCircle2 size={16} />, title: 'Savings vs baseline' },
              { icon: <AlertTriangle size={16} />, title: 'Performance alerts' },
            ].map((t) => (
              <div key={t.title} className="rounded-xl border border-dashed border-border bg-surface/60 p-4">
                <div className="flex items-center justify-between text-muted">
                  <span className="flex items-center gap-2 text-sm font-medium text-ink/70">
                    {t.icon}
                    {t.title}
                  </span>
                  <Lock size={14} />
                </div>
                <div className="mt-4 flex h-12 items-end gap-1" aria-hidden>
                  {[30, 45, 60, 52, 70, 64, 80, 74].map((h, i) => (
                    <span key={i} className="flex-1 rounded-sm bg-border" style={{ height: `${h}%` }} />
                  ))}
                </div>
                <p className="mt-2 text-xs text-muted">Unlocks after installation</p>
              </div>
            ))}
          </div>
        </div>
      </Page>
    );
  }

  const chartCategories = filteredObs.map((o) => fmtMonth(o.periodStart));
  const generationSeries = [
    {
      id: 'baseline',
      label: 'Original Baseline',
      color: '#64748b',
      values: filteredObs.map((o) => o.baselineKwh),
    },
    {
      id: 'weather-adjusted',
      label: 'Weather-Adjusted Expectation',
      color: '#0284c7',
      values: filteredObs.map((o) => o.weatherAdjustedKwh),
    },
    {
      id: 'actual',
      label: 'Actual Generation',
      color: '#16a34a',
      values: filteredObs.map((o) => o.actualKwh),
    },
  ];

  const weatherDemandSeries = [
    {
      id: 'weather-factor-pct',
      label: 'Weather-Adjusted / Baseline (%)',
      color: '#0f766e',
      values: filteredObs.map((o) =>
        o.baselineKwh && o.weatherAdjustedKwh ? Math.round((o.weatherAdjustedKwh / o.baselineKwh) * 1000) / 10 : null,
      ),
    },
    {
      id: 'coverage-pct',
      label: 'Data Coverage (%)',
      color: '#d97706',
      values: filteredObs.map((o) => o.coveragePct),
      dashed: true,
    },
  ];

  const isAdapterDown = adapterStatus.status === 'UNAVAILABLE' || adapterStatus.status === 'STALE';

  return (
    <Page title="Energy Monitor">
      <div data-tour="monitor" className="space-y-5">
        {!canMutate && (
          <SimulationBanner kind="conditional" title="View only">{roleReadOnlyNotice(role)}</SimulationBanner>
        )}

        <ProjectContextHeader
          title="Energy Monitor"
          projectId={resolvedProjectId}
          projectName={
            isCanonicalInstalled
              ? 'Sample installed site · Johor'
              : resolvedProjectId === 'PROJ-A'
                ? 'Factory 01 · Kulai'
                : `Project ${resolvedProjectId}`
          }
          scenarioId={isCanonicalInstalled ? baseline.scenarioId : 'COMMISSIONED-DEMO'}
          scenarioRevision={isCanonicalInstalled ? baseline.revision : 1}
          scenarioStatus="INSTALLED_SIMULATED"
          role={role}
          staleNotice={policyStaleNotice?.message}
          dataAsOf={isCanonicalInstalled ? '2027-07-01 (simulated)' : 'Commissioned (simulated)'}
          actions={
            <div className="flex flex-wrap items-center gap-2 text-xs">
          <div className="flex flex-wrap items-center gap-2">
            <label htmlFor="monitor-project-switcher" className="sr-only">Installed project</label>
            <select
              id="monitor-project-switcher"
              value={resolvedProjectId}
              onChange={(e) => navigate(`/app/projects/${e.target.value}/monitor`)}
              className="h-9 rounded-md border border-border-strong bg-surface px-2.5 text-[13px] text-ink"
            >
              {installedProjects.map((pid) => (
                <option key={pid} value={pid}>
                  {pid === 'PROJ-C' ? 'Sample installed site' : pid}
                </option>
              ))}
            </select>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <label htmlFor="monitor-period-filter" className="sr-only">Period</label>
            <select
              id="monitor-period-filter"
              value={periodFilter}
              onChange={(e) => setPeriodFilter(e.target.value as 'ALL' | '2027-Q1' | '2027-Q2' | 'LAST_3')}
              className="h-9 rounded-md border border-border-strong bg-surface px-2.5 text-[13px] text-ink"
            >
              <option value="ALL">All periods ({activeObs.length})</option>
              <option value="LAST_3">Last 3 periods</option>
              <option value="2027-Q1">2027 Q1 (Jan–Mar)</option>
              <option value="2027-Q2">2027 Q2 (Apr–Jun)</option>
            </select>
          </div>
        </div>
          }
        />

        {/* Prominent SimulationBanner */}
        <SimulationBanner
          kind="demo"
          title={isCanonicalInstalled ? 'Simulated monitoring data' : 'Monitoring unlocked from commissioning proof'}
          action={
            <div className="flex shrink-0 flex-wrap gap-2">
              <Button size="sm" variant="secondary" icon={<Upload size={14} />} disabled={!canMutate} onClick={() => setImportOpen(true)}>
                Import observations
              </Button>
              <Button size="sm" variant="secondary" icon={<SlidersHorizontal size={14} />} disabled={!canMutate} onClick={() => setSettingsOpen(true)}>
                Alert settings (v{settings.version})
              </Button>
            </div>
          }
        >
          {isCanonicalInstalled ? (
            <>
              PROJ-C uses simulated future operational history (Mar–Jun 2027) and is not live monitoring. No real inverter, utility SCADA, or live weather API is connected.
            </>
          ) : (
            <>
              Monitoring activated for {resolvedProjectId} ({installationWs?.notes || 'simulated commissioning evidence recorded'}). Import monthly bills or inverter CSV records to track performance.
            </>
          )}
        </SimulationBanner>

        {/* Locked Immutable Baseline Card + Adapter & Sync Status Bar */}
        <div className="grid gap-4 lg:grid-cols-3">
          {/* Immutable Baseline SNAP-C-001 (FR-082) */}
          <div className="rounded-xl border border-border bg-surface p-4 lg:col-span-2">
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <Badge tone="dark" icon={<Lock size={11} />}>
                    Locked baseline
                  </Badge>
                  <EvidenceBadge
                    evidence={{
                      quality: 'ASSUMED',
                      origin: 'DEMO',
                      sourceLabel: isCanonicalInstalled
                        ? 'Immutable approved baseline snapshot (SNAP-C-001) — never overwritten by observations or revisions.'
                        : `Commissioned demo baseline for ${resolvedProjectId} (${installationWs?.notes || 'simulated'}).`,
                      date: isCanonicalInstalled ? baseline.commissioningDate : installationWs?.updatedAt?.slice(0, 10) ?? '2026-12-13',
                      limitations: ['Specific yield assumed at 1,350 kWh/kWp/yr; recalibration requires offline validation.'],
                    }}
                  />
                </div>
                <h2 className="mt-2 text-base font-semibold text-ink">
                  {isCanonicalInstalled ? baseline.name : `${resolvedProjectId} Commissioned Baseline (Simulated)`}
                </h2>
              </div>
              <span className="text-xs text-muted">
                Commissioned:{' '}
                <strong className="text-ink">
                  {isCanonicalInstalled ? baseline.commissioningDate : installationWs?.updatedAt?.slice(0, 10) ?? 'Simulated'}
                </strong>
              </span>
            </div>

            <dl className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-4">
              <div className="rounded-lg border border-border bg-surface-sunken/60 p-2.5">
                <dt className="text-[11px] text-muted">Installed DC / AC</dt>
                <dd className="mt-0.5 text-sm font-semibold tabular-nums text-ink">
                  {baseline.installedCapacityKwp} kWp / {baseline.acCapacityKw} kWac
                </dd>
              </div>
              <div className="rounded-lg border border-border bg-surface-sunken/60 p-2.5">
                <dt className="text-[11px] text-muted">Expected Generation</dt>
                <dd className="mt-0.5 text-sm font-semibold tabular-nums text-ink">
                  {fmtKwh(baseline.annualExpectedGenerationKwh)} kWh/yr
                </dd>
              </div>
              <div className="rounded-lg border border-border bg-surface-sunken/60 p-2.5">
                <dt className="text-[11px] text-muted">Baseline Demand</dt>
                <dd className="mt-0.5 text-sm font-semibold tabular-nums text-ink">
                  {fmtKwh(baseline.annualDemandKwh)} kWh/yr
                </dd>
              </div>
              <div className="rounded-lg border border-border bg-surface-sunken/60 p-2.5">
                <dt className="text-[11px] text-muted">Persistent Alert</dt>
                <dd className="mt-0.5">
                  {projectTriggerSummary.persistentAlertActive ? (
                    <Badge tone="danger" icon={<AlertTriangle size={11} />}>
                      Active ({projectTriggerSummary.persistentObservationIds.length})
                    </Badge>
                  ) : (
                    <Badge tone="success" icon={<CheckCircle2 size={11} />}>
                      None active
                    </Badge>
                  )}
                </dd>
              </div>
            </dl>
          </div>

          {/* Adapter & Sync Status Bar (FR-095) */}
          <div className="flex flex-col justify-between rounded-xl border border-border bg-surface p-4">
            <div>
              <div className="flex items-center justify-between gap-2">
                <span className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-muted">
                  {isAdapterDown ? <WifiOff size={14} className="text-danger" /> : <Activity size={14} className="text-accent-strong" />}
                  Data feed
                </span>
                <Badge tone={isAdapterDown ? 'danger' : 'sim'}>
                  {humanize(adapterStatus.status)}
                </Badge>
              </div>
              <p className="mt-1.5 text-xs font-medium text-ink">{adapterStatus.adapterName}</p>
              <p className="mt-1 flex items-center gap-1 text-[11px] text-muted">
                Last sync: <span className="font-medium text-ink">{adapterStatus.lastSyncAt ?? 'Never'}</span>
                <InfoTip size={12}>{adapterStatus.note}</InfoTip>
              </p>
            </div>

            <div className="mt-3 flex flex-wrap gap-2">
              {isAdapterDown ? (
                <Button size="sm" variant="primary" icon={<RefreshCw size={13} />} disabled={!canMutate} onClick={retryAdapterSync}>
                  Retry sync
                </Button>
              ) : (
                <Button
                  size="sm"
                  variant="secondary"
                  icon={<WifiOff size={13} />}
                  disabled={!canMutate}
                  onClick={() =>
                    simulateAdapterFailure('Simulated inverter CSV gateway timeout / stale weather feed')
                  }
                >
                  Simulate feed failure
                </Button>
              )}
            </div>
          </div>
        </div>

        {/* Navigation Tabs */}
        <Tabs
          value={tab}
          onChange={setTab}
          label="Energy Monitor sections"
          tabs={[
            { value: 'overview', label: 'Performance', count: activeObs.length },
            { value: 'inbox', label: 'Diagnosis inbox', count: projectDiagnoses.length + projectRevisions.length },
            { value: 'assets', label: 'Assets & timeline' },
          ]}
        />

        {/* TAB 1: Performance & Deviations */}
        {tab === 'overview' && (
          <div className="space-y-6">
            {/* Separate Baseline vs Weather-Adjusted vs Actual Chart (FR-083, FR-084) */}
            <ChartWithTable
              title="Baseline vs weather-adjusted vs actual"
              subtitle="Weather shown apart from faults."
              unit="kWh"
              categories={chartCategories}
              series={generationSeries}
              kind="bar"
            />

            {/* Canonical Deviation & Trigger Table */}
            <div className="rounded-xl border border-border bg-surface p-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h3 className="flex items-center gap-1.5 text-sm font-semibold text-ink">
                    Monthly deviations
                    <InfoTip>Coverage gate: ≥ {settings.coverageThresholdPct}% · Monthly residual alarm: ≤ {settings.weatherAdjustedAlarmPct}% for {settings.consecutivePeriodsForPersistentAlert} consecutive periods. Calculation {triggerSummary.calculationVersion}.</InfoTip>
                  </h3>
                </div>
              </div>

              <div className="mt-3 overflow-x-auto">
                <table className="w-full border-collapse text-left text-xs">
                  <thead>
                    <tr className="border-b border-border bg-surface-sunken text-muted">
                      <th className="px-2.5 py-2 font-medium">Observation</th>
                      <th className="px-2.5 py-2 text-right font-medium">Baseline (kWh)</th>
                      <th className="px-2.5 py-2 text-right font-medium">Weather-Adj (kWh)</th>
                      <th className="px-2.5 py-2 text-right font-medium">Actual (kWh)</th>
                      <th className="px-2.5 py-2 text-right font-medium">Baseline Dev</th>
                      <th className="px-2.5 py-2 text-right font-medium">Weather-Adj Dev</th>
                      <th className="px-2.5 py-2 text-right font-medium">Coverage</th>
                      <th className="px-2.5 py-2 font-medium">Trigger Action</th>
                      <th className="px-2.5 py-2 text-right font-medium">Actions</th>
                    </tr>
                  </thead>
                  <tbody>
                    {filteredObs.map((obs) => {
                      const trig = triggerByObsId.get(obs.id);
                      const baseDev = trig ? trig.deviation.baselineDeviationPct : obs.baselineDeviationPct;
                      const adjDev = trig ? trig.deviation.adjustedDeviationPct : obs.adjustedDeviationPct;
                      const actionLabel = obs.excluded ? 'EXCLUDED' : trig?.action ?? obs.decision;
                      const actionTone =
                        obs.excluded
                          ? 'neutral'
                          : actionLabel === 'IMMEDIATE_SAFETY_INSPECTION' || actionLabel === 'INSPECT_DEVICE_AND_VALIDATE_MODEL'
                            ? 'danger'
                            : actionLabel === 'REQUEST_MORE_DATA' || actionLabel === 'INSPECT_IF_PERSISTENT'
                              ? 'warning'
                              : 'success';

                      return (
                        <tr key={obs.id} className="border-b border-border/60 last:border-b-0">
                          <td className="px-2.5 py-2">
                            <div className="font-semibold text-ink">{fmtMonth(obs.periodStart)}</div>
                            {obs.excluded && obs.exclusionReason && (
                              <div className="text-[11px] text-warning">Excluded: {obs.exclusionReason}</div>
                            )}
                          </td>
                          <td className="px-2.5 py-2 text-right tabular-nums">{fmtKwh(obs.baselineKwh)}</td>
                          <td className="px-2.5 py-2 text-right tabular-nums">{fmtKwh(obs.weatherAdjustedKwh)}</td>
                          <td className="px-2.5 py-2 text-right tabular-nums">{fmtKwh(obs.actualKwh)}</td>
                          <td className="px-2.5 py-2 text-right tabular-nums font-medium">{fmtPct(baseDev)}</td>
                          <td className="px-2.5 py-2 text-right tabular-nums font-semibold">
                            {adjDev === null ? <span className="text-muted">N/A</span> : fmtPct(adjDev)}
                          </td>
                          <td className="px-2.5 py-2 text-right tabular-nums">
                            <Badge tone={obs.coveragePct < settings.coverageThresholdPct ? 'warning' : 'neutral'}>
                              {obs.coveragePct}%
                            </Badge>
                          </td>
                          <td className="px-2.5 py-2">
                            <Badge tone={actionTone}>{humanize(actionLabel)}</Badge>
                          </td>
                          <td className="px-2.5 py-2 text-right">
                            <div className="flex justify-end gap-1.5">
                              {!obs.excluded && diagnosisByObsId.has(obs.id) && (
                                <Link
                                  to={`/app/projects/${resolvedProjectId}/monitor/review/${diagnosisByObsId.get(obs.id)!.id}`}
                                  className="rounded-md border border-border-strong bg-surface px-2 py-1 text-[11px] font-medium text-ink hover:bg-surface-sunken"
                                >
                                  Review
                                </Link>
                              )}
                              {!obs.excluded && (
                                <button
                                  type="button"
                                  disabled={!canMutate}
                                  onClick={() => {
                                    setExcludingId(obs.id);
                                    setExcludeReason('');
                                  }}
                                  className="rounded-md px-1.5 py-1 text-[11px] text-muted hover:bg-surface-sunken hover:text-ink disabled:cursor-not-allowed disabled:opacity-40"
                                >
                                  Exclude
                                </button>
                              )}
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>

              {excludingId && (
                <div className="mt-3 flex flex-wrap items-center gap-2 rounded-lg border border-warning/40 bg-warning-soft p-2.5 text-xs">
                  <span className="font-semibold text-ink">Exclude {excludingId} with reason:</span>
                  <input
                    type="text"
                    value={excludeReason}
                    onChange={(e) => setExcludeReason(e.target.value)}
                    placeholder="Reason for exclusion..."
                    className="min-w-[220px] flex-1 rounded-md border border-border-strong bg-surface px-2 py-1 text-xs text-ink"
                  />
                  <Button
                    size="sm"
                    variant="primary"
                    onClick={() => {
                      if (excludeReason.trim()) {
                        excludeObservation(excludingId, excludeReason.trim());
                        setExcludingId(null);
                        setExcludeReason('');
                      }
                    }}
                  >
                    Confirm exclude
                  </Button>
                  <Button size="sm" variant="ghost" onClick={() => setExcludingId(null)}>
                    Cancel
                  </Button>
                </div>
              )}
            </div>

            {/* Weather & Coverage Context Chart */}
            <ChartWithTable
              title="Weather & data coverage"
              subtitle="Expected vs baseline, with data coverage (under 90% hidden)."
              unit="%"
              categories={chartCategories}
              series={weatherDemandSeries}
              kind="line"
              height={210}
            />

          </div>
        )}

        {/* TAB 2: Diagnosis & Revision Inbox */}
        {tab === 'inbox' && (
          <DiagnosisInboxSection projectId={resolvedProjectId} diagnosisEvents={projectDiagnoses} revisionReviews={projectRevisions} />
        )}

        {/* TAB 3: Assets & Lifecycle Timeline */}
        {tab === 'assets' && <AssetAndEventTimeline projectId={resolvedProjectId} commissioningNote={installationWs?.notes} />}

        <ObservationImportModal open={importOpen} onClose={() => setImportOpen(false)} projectId={resolvedProjectId} siteId={resolvedSiteId} />
        <AlertSettingsDialog open={settingsOpen} onClose={() => setSettingsOpen(false)} projectId={resolvedProjectId} />
      </div>
    </Page>
  );
}

function DiagnosisInboxSection({
  projectId,
  diagnosisEvents,
  revisionReviews,
}: {
  projectId: string;
  diagnosisEvents: ReturnType<typeof useP04Monitoring.getState>['diagnosisEvents'];
  revisionReviews: ReturnType<typeof useP04Monitoring.getState>['revisionReviews'];
}) {
  return (
    <div className="rounded-xl border border-border bg-surface p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h3 className="flex items-center gap-2 text-sm font-semibold text-ink">
            <ClipboardList size={15} className="text-accent-strong" />
            Diagnosis inbox
            <InfoTip>Open a diagnosis event or revision to see ranked causes, stress tests, alternatives and review actions.</InfoTip>
          </h3>
        </div>
        <Badge tone="info">{diagnosisEvents.length + revisionReviews.length} items</Badge>
      </div>

      <div className="mt-3 space-y-2.5">
        {/* Revision Reviews (REV-C-002) */}
        {revisionReviews.map((rev) => (
          <div
            key={rev.id}
            className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-accent-strong/30 bg-accent-soft/30 p-3.5 text-xs"
          >
            <div className="min-w-0 flex-1 space-y-1">
              <div className="flex flex-wrap items-center gap-1.5">
                <Badge tone="info">2028 Demand Growth (+25% to 1.5 GWh)</Badge>
                <Badge tone={rev.status === 'APPROVED_DEMO' ? 'success' : rev.status === 'DECLINED' ? 'danger' : 'warning'}>
                  {humanize(rev.status)}
                </Badge>
              </div>
              <p className="flex items-center gap-1 font-semibold text-ink">
                Expansion +{rev.proposedAdditionalKwp} kWp
                <InfoTip size={12}>Installed stays {rev.actualInstalledKwp} kWp until commissioning. Based on {rev.parentSnapshotId}.</InfoTip>
              </p>
              <p className="text-muted">
                CAPEX RM {NUM.format(rev.incrementalCapexRm)} · Net RM {NUM.format(rev.incrementalAnnualNetRm)}/yr · Payback {rev.incrementalPaybackYears ? `${rev.incrementalPaybackYears.toFixed(1)} yrs` : 'N/A'}
              </p>
            </div>
            <ButtonLink to={`/app/projects/${projectId}/monitor/review/${rev.id}`} size="sm" variant="primary" icon={<ArrowRight size={13} />}>
              Review
            </ButtonLink>
          </div>
        ))}

        {/* Diagnosis Events (DIAG-OBS-*) */}
        {diagnosisEvents.map((diag) => {
          const topCause = diag.candidateCauses[0];
          const tone =
            diag.persistentTriggerMet
              ? 'danger'
              : diag.insufficientEvidence
                ? 'warning'
                : diag.status === 'SNOOZED'
                  ? 'neutral'
                  : 'info';
          return (
            <div
              key={diag.id}
              className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border p-3 text-xs"
            >
              <div className="min-w-0 flex-1 space-y-1">
                <div className="flex flex-wrap items-center gap-1.5">
                  <Badge tone={tone}>{diag.periodLabel}</Badge>
                  <Badge tone="neutral">{humanize(diag.status)}</Badge>
                  {diag.persistentTriggerMet && <Badge tone="danger">Persistent trigger met</Badge>}
                  {diag.insufficientEvidence && <Badge tone="warning">Insufficient coverage ({diag.coveragePct}%)</Badge>}
                  {diag.calibrationRequested && <Badge tone="sim">Calibration requested</Badge>}
                </div>
                <p className="font-medium text-ink">
                  {topCause ? topCause.label : 'No likely cause yet'}
                </p>
                <p className="text-muted">
                  vs baseline {fmtPct(diag.baselineDeviationPct)} · weather-adjusted <strong className="text-ink">{fmtPct(diag.adjustedDeviationPct)}</strong>
                </p>
                {diag.snoozeReason && (
                  <p className="text-[11px] text-muted">
                    Snoozed: {diag.snoozeReason} {diag.snoozedUntil ? `(until ${diag.snoozedUntil})` : ''}
                  </p>
                )}
              </div>
              <ButtonLink to={`/app/projects/${projectId}/monitor/review/${diag.id}`} size="sm" variant="secondary" icon={<ArrowRight size={13} />}>
                Open diagnosis
              </ButtonLink>
            </div>
          );
        })}
      </div>
    </div>
  );
}

type StepState = 'done' | 'current' | 'blocked' | 'todo';

function InstallProgressCard({
  milestones,
  loaded,
  adoptionHref,
  onOpenSample,
}: {
  milestones: { id: string; title: string; status: string }[];
  loaded: boolean;
  adoptionHref: string;
  onOpenSample: () => void;
}) {
  const done = milestones.filter((m) => m.status === 'COMPLETED_DEMO').length;
  const firstOpen = milestones.findIndex((m) => m.status !== 'COMPLETED_DEMO');
  const steps = milestones.map((m, i) => {
    const state: StepState =
      m.status === 'COMPLETED_DEMO'
        ? 'done'
        : i === firstOpen
          ? m.status === 'DECLINED_DEMO'
            ? 'blocked'
            : 'current'
          : 'todo';
    return { ...m, state };
  });
  const next = firstOpen >= 0 ? milestones[firstOpen] : null;
  const pct = milestones.length ? Math.round((done / milestones.length) * 100) : 0;

  return (
    <div className="rounded-2xl border border-border bg-surface p-5 shadow-sm sm:p-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
        <div className="min-w-0 space-y-2">
          <Badge tone="warning">Not installed yet</Badge>
          <h2 className="flex items-center gap-1.5 text-lg font-semibold text-ink">
            Road to monitoring
            <InfoTip>
              Monitoring starts once the system is installed and commissioning locks the baseline. Until then this page tracks the steps to get there.
              You can explore a sample installed 200 kWp system meanwhile.
            </InfoTip>
          </h2>
          {next ? (
            <p className="text-sm text-muted">
              Next step: <span className="font-medium text-ink">{next.title}</span>
            </p>
          ) : null}
        </div>
        <div className="flex flex-wrap gap-2">
          <ButtonLink to={adoptionHref} variant="primary" icon={<ArrowRight size={15} />}>
            Continue roadmap
          </ButtonLink>
          <Button variant="secondary" onClick={onOpenSample}>
            View sample system
          </Button>
        </div>
      </div>

      <div className="mt-5">
        <div className="mb-2 flex items-center justify-between text-xs text-muted">
          <span>
            {done} of {milestones.length || '–'} steps done
          </span>
          <span className="font-medium text-ink">{pct}%</span>
        </div>
        <div className="h-2 overflow-hidden rounded-full bg-border/60">
          <div className="h-full rounded-full bg-accent transition-all" style={{ width: `${pct}%` }} />
        </div>
      </div>

      {!loaded ? (
        <p className="mt-5 text-sm text-muted">Loading steps…</p>
      ) : (
        <ol className="mt-5 grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
          {steps.map((s, i) => (
            <li
              key={s.id}
              aria-current={s.state === 'current' ? 'step' : undefined}
              className={
                'flex min-w-0 items-center gap-3 rounded-xl border px-3 py-2.5 text-sm ' +
                (s.state === 'current'
                  ? 'border-accent bg-accent/5'
                  : s.state === 'blocked'
                    ? 'border-warning/40 bg-warning/5'
                    : 'border-border')
              }
            >
              <span
                className={
                  'flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-xs font-semibold ' +
                  (s.state === 'done'
                    ? 'bg-accent text-white'
                    : s.state === 'current'
                      ? 'border-2 border-accent text-accent'
                      : s.state === 'blocked'
                        ? 'bg-warning/15 text-warning'
                        : 'bg-border/60 text-muted')
                }
              >
                {s.state === 'done' ? <CheckCircle2 size={14} /> : s.state === 'blocked' ? <AlertTriangle size={13} /> : i + 1}
              </span>
              <span className="min-w-0 flex-1">
                <span title={s.title} className={'block truncate ' + (s.state === 'todo' ? 'text-muted' : 'font-medium text-ink')}>{s.title}</span>
                <span className="block text-xs text-muted">{s.state === 'current' ? 'In progress' : s.state === 'todo' ? 'Up next' : humanize(s.status)}</span>
              </span>
            </li>
          ))}
        </ol>
      )}
    </div>
  );
}
