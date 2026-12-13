/**
 * Package 04 Adoption Workspace Page (§6.09, FR-067–072, FR-078–079, FR-096, FR-100).
 * - Works on both /app/adoption and /app/projects/:projectId/adoption
 * - Role guard blocks REGIONAL with <UnauthorisedState />
 * - data-tour="procurement" on 4-step Solar Procurement strip
 * - data-tour="adoption-roadmap" on Roadmap + right-rail Next Action card layout
 * - Compact readiness summary (completed / required checks — zero invented probabilities)
 * - List / Kanban toggle across MILE-01–MILE-08 cross-checked with live P02 blockers
 * - Interactive WorkstreamDrawer covering all 9 §6.09 workstreams
 * - Activity / Audit Log (FR-100)
 */
import { humanize } from '@/lib/humanize';
import { InfoTip } from '@/components/ui/InfoTip';
import { useEffect, useMemo, useState } from 'react';
import { Link, useOutletContext, useParams, useSearchParams } from 'react-router-dom';
import {
  AlertTriangle,
  ArrowRight,
  ClipboardList,
  Columns3,
  History,
  List,
  ShieldCheck,
} from 'lucide-react';
import type { ProjectSummary } from '@/contracts/domain';
import type { ProviderDirectoryEntry, WorkstreamId } from '@/contracts/p04';
import { GOLDEN_INPUT_HASH } from '@/services/contracts/ServiceAdapter';
import { services } from '@/services';
import { useSession } from '@/stores/session';
import { useProjects } from '@/stores/projects';
import { useP04Adoption } from '@/stores/p04Adoption';
import { useP04Sharing } from '@/stores/p04Sharing';
import {
  evaluateSharedScenario,
  hashScenarioInputs,
  scenarioEvaluationKey,
  useP02Evaluation,
} from '@/stores/p02Evaluation';
import { readScenarioDraft, useP02Drafts } from '@/stores/p02Drafts';
import { useProjectList } from '@/features/projects/useProjectList';
import { Page } from '@/components/layout/Page';
import { SimulationBanner } from '@/components/evidence/SimulationBanner';
import { CHART_COLORS, Legend, ProgressRing, StackedBar } from '@/components/charts';
import { Badge } from '@/components/ui/Badge';
import { Button, ButtonLink } from '@/components/ui/Button';
import { LoadingBlock, UnauthorisedState } from '@/components/feedback/States';
import { ProjectContextHeader } from '@/components/p04/ProjectContextHeader';
import { canAccessBusinessWorkspace, canMutateProject, roleReadOnlyNotice } from '@/features/auth/permissions';
import { useT } from '@/i18n';
import { WorkstreamDrawer } from './WorkstreamDrawer';

type ViewMode = 'list' | 'kanban';

const SCENARIO_OPTIONS = [
  { id: 'P-LOAN', label: 'P-LOAN · 200 kWp Solar Loan' },
  { id: 'P-PPA', label: 'P-PPA · 200 kWp Zero-Upfront PPA' },
  { id: 'P-LOAN-150', label: 'P-LOAN-150 · 150 kWp Staged Loan' },
];

const PROCUREMENT_STEPS: {
  step: number;
  title: string;
  subtitle: string;
  workstreamId: WorkstreamId;
  routeSuffix?: 'finance';
}[] = [
  { step: 1, title: 'Shortlist suppliers', subtitle: 'SEDA public directory vs demo installers', workstreamId: 'RFQ' },
  { step: 2, title: 'Scoped RFQ', subtitle: 'Redacted technical scope & handoff', workstreamId: 'RFQ' },
  { step: 3, title: 'Compare quotes', subtitle: '12-field normalised comparison', workstreamId: 'FINANCING', routeSuffix: 'finance' },
  { step: 4, title: 'Confirm funding', subtitle: 'Readiness pack & 12-state loan', workstreamId: 'FINANCING', routeSuffix: 'finance' },
];

export default function AdoptionPage() {
  const t = useT();
  const role = useSession((s) => s.role);
  const { projectId: paramProjectId } = useParams();
  const outletProject = useOutletContext<ProjectSummary | null>();
  const { projects } = useProjectList();
  const activeProjectId = useProjects((s) => s.activeProjectId);
  const scenarioSelections = useProjects((s) => s.scenarioSelections);
  const selectScenario = useProjects((s) => s.selectScenario);

  const projectId = paramProjectId ?? outletProject?.id ?? activeProjectId ?? 'PROJ-A';
  const projectSummary = useMemo(
    () => outletProject ?? projects.find((p) => p.id === projectId) ?? null,
    [outletProject, projects, projectId],
  );
  const scenarioId = scenarioSelections[projectId] || projectSummary?.selectedScenarioId || 'P-LOAN';

  const [searchParams] = useSearchParams();
  const [viewMode, setViewMode] = useState<ViewMode>('list');
  const [activeWorkstreamId, setActiveWorkstreamId] = useState<WorkstreamId | null>(null);
  const [providers, setProviders] = useState<ProviderDirectoryEntry[]>([]);

  useEffect(() => {
    const scenarioParam = searchParams.get('scenario');
    if (scenarioParam && SCENARIO_OPTIONS.some((o) => o.id === scenarioParam)) {
      selectScenario(projectId, scenarioParam);
    }
    const tabParam = searchParams.get('tab');
    if (!tabParam) return;
    const map: Record<string, WorkstreamId> = {
      landlord: 'PROPERTY_CONSENT',
      consent: 'PROPERTY_CONSENT',
      rfq: 'RFQ',
      approval: 'INTERNAL_APPROVAL',
      checklist: 'FINANCING',
      financing: 'FINANCING',
      inspection: 'SITE_INSPECTION',
      regulatory: 'REGULATORY',
      contract: 'CONTRACT',
      installation: 'INSTALLATION',
      verification: 'VERIFICATION',
    };
    const target = map[tabParam.toLowerCase()];
    if (target) setActiveWorkstreamId(target);
  }, [searchParams, projectId, selectScenario]);

  // P04 stores
  const slice = useP04Adoption((s) => s.byProject[projectId]);
  const loadingAdoption = useP04Adoption((s) => s.loading);
  const adoptionAuditLog = useP04Adoption((s) => s.auditLog);
  const loadProjectAdoption = useP04Adoption((s) => s.loadProjectAdoption);
  const recomputeMilestones = useP04Adoption((s) => s.recomputeMilestones);
  const recordInternalApproval = useP04Adoption((s) => s.recordInternalApproval);
  const transitionAdoptionWorkstream = useP04Adoption((s) => s.transitionAdoptionWorkstream);
  const saveRfqDraft = useP04Adoption((s) => s.saveRfqDraft);

  const grants = useP04Sharing((s) => s.grants);
  const sharingAuditLog = useP04Sharing((s) => s.auditLog);
  const createShareGrant = useP04Sharing((s) => s.createShareGrant);
  const revokeShareGrant = useP04Sharing((s) => s.revokeShareGrant);

  // P02 shared evaluation for live blockers
  const draftRecord = useP02Drafts((s) => s.records[`${projectId}::${scenarioId}`]);
  const evalRecords = useP02Evaluation((s) => s.records);
  const evalKey = useMemo(() => {
    if (draftRecord) {
      return scenarioEvaluationKey({
        projectId,
        scenarioId,
        revision: draftRecord.revision,
        inputHash: hashScenarioInputs(draftRecord.input),
      });
    }
    return scenarioEvaluationKey({
      projectId,
      scenarioId,
      revision: 1,
      inputHash: GOLDEN_INPUT_HASH,
    });
  }, [projectId, scenarioId, draftRecord]);

  const evalState = evalRecords[evalKey];
  const evaluation = evalState?.response?.evaluation;
  const scenarioResult = evalState?.response?.result ?? null;
  const liveBlockers = scenarioResult?.blockers ?? [];

  useEffect(() => {
    if (role === 'REGIONAL') return;
    void loadProjectAdoption(projectId, liveBlockers);
    let cancelled = false;
    services
      .listProviderDirectory()
      .then((list) => {
        if (!cancelled) setProviders(list);
      })
      .catch(() => {
        if (!cancelled) setProviders([]);
      });
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [projectId, role, loadProjectAdoption]);

  useEffect(() => {
    if (!canAccessBusinessWorkspace(role)) return;
    const ac = new AbortController();
    const draft = readScenarioDraft(projectId, scenarioId);
    if (draft) {
      void evaluateSharedScenario(
        {
          projectId,
          scenarioId,
          revision: draft.revision,
          inputHash: hashScenarioInputs(draft.input),
          scenarioInput: draft.input,
        },
        ac.signal,
      );
    } else {
      void evaluateSharedScenario(
        {
          projectId,
          scenarioId,
          revision: 1,
          inputHash: GOLDEN_INPUT_HASH,
        },
        ac.signal,
      );
    }
    return () => ac.abort();
  }, [projectId, scenarioId, draftRecord?.revision, role]);

  // Cross-check milestones whenever live P02 blockers update
  useEffect(() => {
    if (slice?.loaded && liveBlockers.length > 0) {
      recomputeMilestones(projectId, liveBlockers);
    }
  }, [projectId, slice?.loaded, liveBlockers, recomputeMilestones]);

  // Combined Audit Log (FR-100) — must stay above early returns to preserve React hook order
  const combinedAudit = useMemo(() => {
    return [...adoptionAuditLog, ...sharingAuditLog].sort((a, b) => (a.at < b.at ? 1 : -1));
  }, [adoptionAuditLog, sharingAuditLog]);

  if (!canAccessBusinessWorkspace(role)) {
    return (
      <Page title={t('nav.adoption')}>
        <UnauthorisedState
          action={
            <ButtonLink to="/app/reports" variant="primary" size="sm">
              Open Regional Reports
            </ButtonLink>
          }
        />
      </Page>
    );
  }

  const workstreams = slice?.workstreams ?? [];
  const milestones = slice?.milestones ?? [];
  const activeWorkstream = workstreams.find((w) => w.id === activeWorkstreamId) ?? null;

  // Compact readiness summary (completed / required checks — zero invented probabilities)
  const completedChecks = workstreams.filter(
    (w) => w.status === 'APPROVED_DEMO' || w.status === 'COMPLETED_DEMO',
  ).length;
  const requiredChecks = workstreams.length || 9;
  const openBlockingCount = liveBlockers.filter(
    (b) => b.severity === 'BLOCKING' && b.status !== 'RESOLVED',
  ).length;

  // Determine next actionable milestone for right-rail Next Action card
  const nextMilestone =
    milestones.find((m) => m.status === 'PENDING' || m.status === 'IN_REVIEW') ??
    milestones.find((m) => m.status === 'BLOCKED') ??
    milestones[0] ??
    null;

  return (
    <Page title={t('nav.adoption')}>
      <div className="space-y-5">
        <ProjectContextHeader
          title={t('nav.adoption')}
          projectId={projectId}
          projectName={projectSummary?.name ?? `Factory ${projectId}`}
          scenarioId={scenarioId}
          scenarioRevision={draftRecord?.revision ?? scenarioResult?.revision ?? 1}
          scenarioStatus={projectId === 'PROJ-C' ? 'INSTALLED_SIMULATED' : 'DRAFT'}
          availableScenarios={SCENARIO_OPTIONS}
          onSelectScenario={(nextId) => selectScenario(projectId, nextId)}
          role={role}
          hasUnsavedDraft={Boolean(draftRecord)}
          staleNotice={slice?.staleNotice ?? null}
        />

        {!canMutateProject(role) && (
          <SimulationBanner kind="conditional" title="View only">{roleReadOnlyNotice(role)}</SimulationBanner>
        )}

        {/* 4-Step Solar Procurement Strip (required data-tour="procurement") */}
        <section
          data-tour="procurement"
          aria-label="Solar procurement steps"
          className="rounded-2xl border border-border bg-surface p-4 space-y-3"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-sm font-semibold text-ink">Procurement steps</h2>
            <Badge tone="neutral">
              {completedChecks}/{requiredChecks} done · {openBlockingCount} blocker(s)
            </Badge>
          </div>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            {PROCUREMENT_STEPS.map((st) => (
              <div
                key={st.step}
                className="flex flex-col justify-between rounded-xl border border-border bg-surface-sunken/50 p-3"
              >
                <div>
                  <div className="flex items-center justify-between">
                    <span className="text-[11px] font-semibold uppercase tracking-wide text-accent-strong">
                      Step {st.step}
                    </span>
                    <ArrowRight size={13} className="text-subtle" />
                  </div>
                  <div className="mt-1 flex items-center gap-1 text-xs font-semibold text-ink">{st.title}<InfoTip size={12}>{st.subtitle}</InfoTip></div>
                </div>
                <div className="mt-2.5">
                  {st.routeSuffix ? (
                    <Link to={`/app/projects/${projectId}/${st.routeSuffix}`} className="text-[11px] font-medium text-accent-strong underline">
                      Open →
                    </Link>
                  ) : (
                    <button
                      type="button"
                      onClick={() => setActiveWorkstreamId(st.workstreamId)}
                      className="text-[11px] font-medium text-accent-strong underline"
                    >
                      Open →
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>
        </section>

        {loadingAdoption && !slice?.loaded ? (
          <LoadingBlock rows={4} label="Loading adoption roadmap" />
        ) : (
          /* Roadmap + Right-Rail Next Action Card (required data-tour="adoption-roadmap") */
          <div data-tour="adoption-roadmap" className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_320px]">
            {/* Left: 8-Stage Milestone Roadmap + All 9 Workstreams */}
            <div className="space-y-5">
              <section className="rounded-2xl border border-border bg-surface p-4 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h2 className="flex items-center gap-1.5 text-sm font-semibold text-ink">
                      Adoption roadmap
                      <InfoTip>Checked against policy blockers and prerequisite milestones. Open a milestone to manage its workstream.</InfoTip>
                    </h2>
                  </div>
                  <div className="inline-flex rounded-lg border border-border bg-surface-sunken p-0.5">
                    <button
                      type="button"
                      onClick={() => setViewMode('list')}
                      className={
                        viewMode === 'list'
                          ? 'inline-flex items-center gap-1 rounded-md bg-surface px-2.5 py-1 text-xs font-medium text-ink shadow-sm'
                          : 'inline-flex items-center gap-1 rounded-md px-2.5 py-1 text-xs text-muted hover:text-ink'
                      }
                    >
                      <List size={13} /> List
                    </button>
                    <button
                      type="button"
                      onClick={() => setViewMode('kanban')}
                      className={
                        viewMode === 'kanban'
                          ? 'inline-flex items-center gap-1 rounded-md bg-surface px-2.5 py-1 text-xs font-medium text-ink shadow-sm'
                          : 'inline-flex items-center gap-1 rounded-md px-2.5 py-1 text-xs text-muted hover:text-ink'
                      }
                    >
                      <Columns3 size={13} /> Kanban
                    </button>
                  </div>
                </div>

                {viewMode === 'list' ? (
                  <div className="divide-y divide-border rounded-xl border border-border">
                    {milestones.map((m) => (
                      <div
                        key={m.id}
                        className="flex flex-wrap items-start justify-between gap-3 p-3.5 hover:bg-surface-sunken/40"
                      >
                        <div className="min-w-0 flex-1 space-y-1">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="text-xs font-semibold text-ink">{m.title}</span>
                            <Badge
                              tone={
                                m.status === 'COMPLETED_DEMO'
                                  ? 'success'
                                  : m.status === 'BLOCKED' || m.status === 'DECLINED_DEMO'
                                    ? 'danger'
                                    : m.status === 'IN_REVIEW'
                                      ? 'info'
                                      : 'warning'
                              }
                            >
                              {humanize(m.status)}
                            </Badge>
                            <Badge tone="neutral">{humanize(m.ownerRole)}</Badge>
                          </div>
                          <p className="text-xs text-muted">{m.nextAction}</p>
                          {m.blockedReason && (
                            <div className="flex items-center gap-1 text-[11px] text-danger">
                              <AlertTriangle size={12} className="shrink-0" />
                              <span>Waiting on earlier steps</span>
                              <InfoTip size={12}>{m.blockedReason}</InfoTip>
                            </div>
                          )}
                        </div>
                        <Button
                          size="sm"
                          variant="secondary"
                          onClick={() => setActiveWorkstreamId(m.workstreamId)}
                        >
                          Open workstream
                        </Button>
                      </div>
                    ))}
                  </div>
                ) : (
                  <div className="grid gap-3 md:grid-cols-3">
                    {(
                      [
                        { key: 'blocked', label: 'Blocked / Declined', items: milestones.filter((m) => m.status === 'BLOCKED' || m.status === 'DECLINED_DEMO') },
                        { key: 'active', label: 'Pending / In Review', items: milestones.filter((m) => m.status === 'PENDING' || m.status === 'IN_REVIEW' || m.status === 'NOT_STARTED') },
                        { key: 'done', label: 'Completed', items: milestones.filter((m) => m.status === 'COMPLETED_DEMO') },
                      ] as const
                    ).map((col) => (
                      <div key={col.key} className="rounded-xl border border-border bg-surface-sunken/40 p-3 space-y-2">
                        <div className="flex items-center justify-between text-xs font-semibold text-ink">
                          <span>{col.label}</span>
                          <Badge tone="neutral">{col.items.length}</Badge>
                        </div>
                        {col.items.map((m) => (
                          <button
                            key={m.id}
                            type="button"
                            onClick={() => setActiveWorkstreamId(m.workstreamId)}
                            className="w-full rounded-lg border border-border bg-surface p-2.5 text-left hover:border-accent-strong"
                          >
                            <div className="flex items-center justify-between gap-1">
                              <span className="text-xs font-semibold text-ink">{m.title}</span>
                              <Badge tone="neutral">{humanize(m.ownerRole)}</Badge>
                            </div>
                            {m.blockedReason && (
                              <div className="mt-1 text-[11px] text-danger">Waiting on earlier steps</div>
                            )}
                          </button>
                        ))}
                      </div>
                    ))}
                  </div>
                )}
              </section>

              {/* All 9 §6.09 Workstreams Grid */}
              <section className="rounded-2xl border border-border bg-surface p-4 space-y-3">
                <div className="flex items-center gap-2">
                  <ClipboardList size={15} className="text-accent-strong" />
                  <h2 className="text-sm font-semibold text-ink">Workstreams</h2>
                </div>
                <div className="grid gap-2.5 sm:grid-cols-3">
                  {workstreams.map((ws) => (
                    <button
                      key={ws.id}
                      type="button"
                      onClick={() => setActiveWorkstreamId(ws.id)}
                      className="flex flex-col justify-between rounded-xl border border-border p-3 text-left transition-colors hover:border-accent-strong hover:bg-surface-sunken/40"
                    >
                      <div>
                        <div className="flex items-center justify-between gap-1.5">
                          <span className="flex items-center gap-1 text-xs font-semibold text-ink">{ws.title}{ws.notes && <InfoTip size={12}>{ws.notes}</InfoTip>}</span>
                          <Badge
                            tone={
                              ws.status === 'APPROVED_DEMO' || ws.status === 'COMPLETED_DEMO'
                                ? 'success'
                                : ws.status === 'DECLINED_DEMO' || ws.status === 'BLOCKED'
                                  ? 'danger'
                                  : 'neutral'
                            }
                          >
                            {humanize(ws.status)}
                          </Badge>
                        </div>
                      </div>
                      <div className="mt-2 flex items-center justify-between text-[11px] text-subtle">
                        <span>{humanize(ws.ownerRole)}</span>
                        <span className="font-medium text-accent-strong">Manage →</span>
                      </div>
                    </button>
                  ))}
                </div>
              </section>
            </div>

            {/* Right Rail: Compact Readiness Summary + Next Action Card + Audit Log */}
            <div className="space-y-4">
              {/* Compact Readiness Summary */}
              <div className="rounded-2xl border border-border bg-surface p-4 space-y-3">
                <div className="flex items-center gap-2">
                  <ShieldCheck size={16} className="text-accent-strong" />
                  <h3 className="text-sm font-semibold text-ink">Readiness</h3>
                </div>
                <div className="flex items-center gap-4">
                  <ProgressRing size={84} value={completedChecks} max={Math.max(1, requiredChecks)} label={`${completedChecks} of ${requiredChecks} workstreams complete`}>
                    <div className="text-center"><div className="text-base font-bold text-ink">{completedChecks}/{requiredChecks}</div><div className="text-[10px] text-muted">workstreams</div></div>
                  </ProgressRing>
                  <div className="min-w-0 flex-1 space-y-2">
                    <div className="text-[11px] font-semibold text-muted">{milestones.length} milestones</div>
                    <StackedBar
                      label="Milestones by status"
                      segments={[
                        { label: 'Completed', value: milestones.filter((m) => m.status === 'COMPLETED_DEMO').length, color: CHART_COLORS.success },
                        { label: 'In progress', value: milestones.filter((m) => m.status === 'PENDING' || m.status === 'IN_REVIEW' || m.status === 'NOT_STARTED').length, color: CHART_COLORS.amber },
                        { label: 'Blocked', value: milestones.filter((m) => m.status === 'BLOCKED' || m.status === 'DECLINED_DEMO').length, color: CHART_COLORS.danger },
                      ]}
                    />
                    <Legend
                      items={[
                        { label: 'Completed', value: milestones.filter((m) => m.status === 'COMPLETED_DEMO').length, color: CHART_COLORS.success },
                        { label: 'In progress', value: milestones.filter((m) => m.status === 'PENDING' || m.status === 'IN_REVIEW' || m.status === 'NOT_STARTED').length, color: CHART_COLORS.amber },
                        { label: 'Blocked', value: milestones.filter((m) => m.status === 'BLOCKED' || m.status === 'DECLINED_DEMO').length, color: CHART_COLORS.danger },
                      ]}
                    />
                  </div>
                </div>
                <p className="text-[11px] text-muted">{openBlockingCount} open blocker(s)</p>
              </div>

              {/* Next Action Card */}
              {nextMilestone && (
                <div className="rounded-2xl border border-accent-strong/40 bg-accent-soft/40 p-4 space-y-2.5">
                  <div className="flex items-center justify-between">
                    <span className="text-[11px] font-semibold uppercase tracking-wide text-accent-strong">
                      Next step
                    </span>
                  </div>
                  <h3 className="text-sm font-semibold text-ink">{nextMilestone.title}</h3>
                  <p className="text-xs text-muted">{nextMilestone.nextAction}</p>
                  {nextMilestone.blockedReason && (
                    <p className="flex items-center gap-1 text-[11px] text-danger">Waiting on earlier steps<InfoTip size={12}>{nextMilestone.blockedReason}</InfoTip></p>
                  )}
                  <Button
                    size="sm"
                    variant="primary"
                    className="w-full"
                    onClick={() => setActiveWorkstreamId(nextMilestone.workstreamId)}
                  >
                    Open
                  </Button>
                </div>
              )}

              {/* Activity / Audit Log (FR-100) */}
              <div className="rounded-2xl border border-border bg-surface p-4 space-y-2.5">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-1.5">
                    <History size={15} className="text-muted" />
                    <h3 className="text-sm font-semibold text-ink">Activity</h3>
                  </div>
                  <Badge tone="neutral">{combinedAudit.length}</Badge>
                </div>
                {combinedAudit.length === 0 ? (
                  <p className="text-xs text-muted">No activity yet</p>
                ) : (
                  <ul className="max-h-72 space-y-2 overflow-y-auto pr-1 text-xs">
                    {combinedAudit.slice(0, 12).map((entry) => (
                      <li key={entry.id} className="rounded-lg border border-border bg-surface-sunken/50 p-2">
                        <div className="flex items-center justify-between gap-1">
                          <span className="font-semibold text-ink">{entry.action}</span>
                          <Badge tone="neutral">{humanize(entry.actorRole)}</Badge>
                        </div>
                        <p className="mt-0.5 text-[11px] text-muted">{entry.detail}</p>
                        <div className="mt-1 flex items-center justify-between text-[10px] text-subtle">
                          <span>{entry.versionRef}</span>
                          <span>{entry.at.slice(11, 19)} UTC</span>
                        </div>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            </div>
          </div>
        )}

        {/* Interactive 9-Workstream Drawer */}
        <WorkstreamDrawer
          workstream={activeWorkstream}
          onClose={() => setActiveWorkstreamId(null)}
          projectId={projectId}
          scenarioId={scenarioId}
          scenarioRevision={draftRecord?.revision ?? scenarioResult?.revision ?? 1}
          scenarioResult={scenarioResult}
          calculationVersion={evaluation?.calculationVersion ?? 'p02-1.0.0'}
          policyVersionIds={evaluation?.scenarioInput.policyVersionIds ?? ['POL-ATAP-2026-01']}
          role={role}
          blockers={liveBlockers}
          approvals={slice?.approvals ?? []}
          landlordProposal={slice?.landlordProposal ?? null}
          rfqDraft={slice?.rfqDraft ?? null}
          financeApplication={slice?.financeApplication ?? null}
          providers={providers}
          grants={grants}
          onRecordInternalApproval={(decision, reason, snapshotId) => {
            recordInternalApproval(
              projectId,
              {
                scenarioId,
                scenarioRevision: draftRecord?.revision ?? 1,
                snapshotId,
                calculationVersion: evaluation?.calculationVersion ?? 'p02-1.0.0',
                policyVersionIds: evaluation?.scenarioInput.policyVersionIds ?? ['POL-ATAP-2026-01'],
                decision,
                reviewerRole: role,
                reviewerName: `${role} user`,
                reason,
                doNothingBaselineSummary: 'Maintain existing grid electricity supply with RM 0 upfront solar outlay.',
                assumptionsSnapshot: [`Capacity: ${scenarioResult?.capacityKwp.value ?? 200} kWp DC`],
                remainingBlockers: liveBlockers.filter((b) => b.status !== 'RESOLVED').map((b) => b.id),
              },
              liveBlockers,
            );
          }}
          onTransitionWorkstream={(targetStatus, opts) => {
            if (!activeWorkstream) return { ok: false, error: 'No workstream selected.' };
            return transitionAdoptionWorkstream(projectId, activeWorkstream.id, targetStatus, {
              actor: role,
              hasExternalProof: opts.hasExternalProof,
              note: opts.note,
              blockers: liveBlockers,
            });
          }}
          onSaveRfqDraft={(draft) => saveRfqDraft(projectId, draft)}
          onCreateShareGrant={(payload, templateId) =>
            createShareGrant({
              projectId,
              scenarioId,
              scenarioRevision: draftRecord?.revision ?? 1,
              templateId,
              recipientRole: payload.recipientRole,
              recipientLabel: payload.recipientLabel,
              purpose: payload.purpose,
              includedFields: payload.includedFields,
              excludedFields: payload.excludedFields,
              expiresInDays: payload.expiresInDays,
              grantedByRole: role,
              staticExportDisclaimerAccepted: payload.staticExportDisclaimerAccepted,
            })
          }
          onRevokeShareGrant={(grantId) => revokeShareGrant(grantId, role)}
        />
      </div>
    </Page>
  );
}
