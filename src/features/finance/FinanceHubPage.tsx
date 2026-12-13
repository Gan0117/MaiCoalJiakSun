import { useEffect, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import type { FinanceInput } from '@/domain/finance/calculations';
import type { RankingObjective } from '@/domain/optimisation/ranking';
import { Page } from '@/components/layout/Page';
import { SimulationBanner } from '@/components/evidence/SimulationBanner';
import { EmptyState, ErrorState, LoadingBlock, UnauthorisedState } from '@/components/feedback/States';
import { Badge } from '@/components/ui/Badge';
import { ButtonLink } from '@/components/ui/Button';
import { Card, CardBody, CardHeader, PageHeader } from '@/components/ui/Card';
import { SelectInput } from '@/components/ui/Field';
import { Tabs } from '@/components/ui/Tabs';
import { useAsync } from '@/hooks/useAsync';
import { useP02Project } from '@/hooks/useP02Project';
import { useP02ScenarioDraft } from '@/hooks/useP02ScenarioDraft';
import { useFormat, useT } from '@/i18n';
import { services } from '@/services';
import { useAssessment } from '@/stores/assessment';
import { useProjects } from '@/stores/projects';
import { useSession } from '@/stores/session';
import { clearScenarioDraft, saveScenarioDraft } from '@/stores/p02Drafts';
import { canAccessBusinessWorkspace, canMutateProject, roleReadOnlyNotice } from '@/features/auth/permissions';
import { PolicyImpactNotice } from '@/features/policy/PolicyImpactNotice';
import { FinanceDataTable } from './FinanceDataTable';
import { FinanceForecast } from './FinanceForecast';
import { FinanceInputsPanel } from './FinanceInputsPanel';
import { FinancingExecutionSection } from './workflow/FinancingExecutionSection';

type FinanceTab = 'overview' | 'comparison' | 'data' | 'sensitivity';

export default function FinanceHubPage({ showHeader = true }: { showHeader?: boolean }) {
  const t = useT();
  const f = useFormat();
  const role = useSession((s) => s.role);
  const selectScenario = useProjects((s) => s.selectScenario);
  const { project, scenarioId, projects, status: projectStatus, error: projectError, reload: reloadProjects, setActive } = useP02Project();
  const assessmentDraft = useAssessment((s) => (project ? s.drafts[project.id] : undefined));
  const draft = useP02ScenarioDraft(project?.id ?? '', scenarioId, assessmentDraft);

  const [searchParams] = useSearchParams();
  const whatIfParam = searchParams.get('whatIf');
  const weatherFactorParam = searchParams.get('weatherFactor');
  const tabParam = searchParams.get('tab');

  const [tab, setTab] = useState<FinanceTab>('overview');
  const [objective, setObjective] = useState<RankingObjective>('LIFECYCLE_VALUE');
  const [retryCount, setRetryCount] = useState(0);
  const [whatIfBanner, setWhatIfBanner] = useState<string | null>(null);
  const [executionInitialTab, setExecutionInitialTab] = useState<'quotes' | 'readiness' | 'loan' | 'sources' | undefined>(undefined);
  const executionRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (whatIfParam) {
      setTab('sensitivity');
      const wfText = weatherFactorParam ? ` (weather factor ${weatherFactorParam}×)` : '';
      setWhatIfBanner(`Opened Copilot sensitivity draft ${whatIfParam}${wfText}. Approved scenario baselines remain unchanged.`);
    } else {
      setWhatIfBanner(null);
    }
    if (tabParam === 'checklist' || tabParam === 'readiness') {
      setExecutionInitialTab('readiness');
      requestAnimationFrame(() => {
        executionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
      });
    } else if (tabParam === 'loan' || tabParam === 'quotes' || tabParam === 'sources') {
      setExecutionInitialTab(tabParam);
    }
  }, [whatIfParam, weatherFactorParam, tabParam]);

  const canMutate = canMutateProject(role);
  const bundle = draft.evaluation.response?.evaluation;
  const pathways = useAsync(
    () =>
      services.enumeratePathways(
        project?.id ?? '',
        objective,
        draft.scenarioInput ? { scenarioId, input: draft.scenarioInput } : undefined,
      ),
    [project?.id, scenarioId, objective, draft.request?.inputHash, retryCount],
    canAccessBusinessWorkspace(role) && Boolean(project?.id && scenarioId),
  );

  function patchFinance(mutator: (next: FinanceInput) => void) {
    if (!canMutate || !project || !draft.scenarioInput) return;
    const next = structuredClone(draft.scenarioInput);
    mutator(next.financeInput);
    next.policyInput.acCapacityKw = next.financeInput.energy.generation.capacityKwp;
    saveScenarioDraft(project.id, scenarioId, next);
  }

  function resetDraft() {
    if (!canMutate || !project) return;
    clearScenarioDraft(project.id, scenarioId);
  }

  const content = (() => {
    if (!canAccessBusinessWorkspace(role)) {
      return (
        <UnauthorisedState
          action={
            <ButtonLink to="/app/reports" variant="primary" size="sm">
              Open Regional Reports
            </ButtonLink>
          }
        />
      );
    }
    if (projectStatus === 'loading' || projectStatus === 'idle') return <LoadingBlock rows={5} />;
    if (projectError) return <ErrorState error={projectError} onRetry={reloadProjects} />;
    if (!project) {
      return (
        <EmptyState
          title="No project selected"
          body="Select or create a project from the Factory Map to model capital, loans, PPA, and lifecycle cashflow."
          action={<ButtonLink to="/app/explore" variant="primary">{t('nav.factoryMap')}</ButtonLink>}
        />
      );
    }

    const fin = bundle?.finance;

    return (
      <div data-tour="finance-areas" className="space-y-5">
        {showHeader && (
          <PageHeader
            meta={
              <>
                <Badge tone="sim">DEMO · Illustrative economics</Badge>
                <Badge tone="neutral">{project.name}</Badge>
                {bundle && <Badge tone="info">Revision #{bundle.revision}</Badge>}
              </>
            }
            title={t('nav.finance')}
            subtitle="Working-capital guardrails, loan/PPA/cash comparison, 25-year cashflow projection, and financing execution."
            actions={
              projects.length > 1 ? (
                <SelectInput
                  label=""
                  aria-label="Active project"
                  value={project.id}
                  onChange={(e) => setActive(e.target.value)}
                  options={projects.map((p) => ({ value: p.id, label: p.name }))}
                />
              ) : undefined
            }
          />
        )}

        <PolicyImpactNotice updates={draft.policyUpdates} stale={draft.evaluation.stale} onApply={draft.applyPolicyUpdates} />

        {!canMutate && (
          <SimulationBanner kind="conditional">
            {roleReadOnlyNotice(role)}
          </SimulationBanner>
        )}

        {whatIfBanner && (
          <SimulationBanner kind="conditional">
            {whatIfBanner}
          </SimulationBanner>
        )}

        {draft.evaluation.status === 'error' && draft.evaluation.error && (
          <ErrorState error={draft.evaluation.error} onRetry={() => setRetryCount((n) => n + 1)} />
        )}

        {draft.evaluation.status === 'loading' && !bundle && <LoadingBlock rows={4} />}

        {bundle && fin && (
          <>
            {/* Six key investment outcomes */}
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6">
              <MetricBox label="System CAPEX" value={f.rm(fin.systemCapexRm, 0)} sub={fin.financingModel} />
              <MetricBox
                label="Deployable capital"
                value={f.rm(fin.deployableCapitalRm, 0)}
                sub={fin.fundingGapRm && fin.fundingGapRm > 0 ? `Gap: ${f.rm(fin.fundingGapRm, 0)}` : 'Within capital reserve'}
                tone={fin.fundingGapRm && fin.fundingGapRm > 0 ? 'danger' : 'success'}
              />
              <MetricBox label="Upfront equity" value={fin.upfrontRm === null ? 'Unknown' : f.rm(fin.upfrontRm, 0)} sub={`Monthly debt: ${f.rm(fin.monthlyDebtRm, 0)}`} />
              <MetricBox label="Year 1 net benefit" value={f.rm(fin.yearOneNetBenefitRm, 0)} sub="After O&M & debt/PPA" />
              <MetricBox label="Project NPV" value={f.rm(fin.npvRm, 0)} sub={`${bundle.scenarioInput.financeInput.assumptions.horizonYears}-year horizon`} />
              <MetricBox
                label="Simple payback"
                value={fin.paybackYears !== null ? `${f.number(fin.paybackYears, 1)} yrs` : 'N/A'}
                sub={fin.paybackNotAvailableReason ?? (fin.irrPercent !== null ? `IRR ${f.pct(fin.irrPercent, 1)}` : fin.irrNotAvailableReason ?? '')}
              />
            </div>

            <Tabs
              value={tab}
              onChange={setTab}
              label="Finance Hub sections"
              tabs={[
                { value: 'overview', label: 'Simulator & Forecast' },
                { value: 'comparison', label: t('p02.comparison'), count: pathways.data?.recommendations.length },
                { value: 'data', label: 'Year 0–25 Data' },
                { value: 'sensitivity', label: t('p02.sensitivity'), count: bundle.sensitivities.length },
              ]}
            />

            {tab === 'overview' && (
              <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
                <div className="lg:col-span-5">
                  <FinanceInputsPanel
                    input={bundle.scenarioInput.financeInput}
                    edited={draft.edited}
                    readOnly={!canMutate}
                    onPatch={patchFinance}
                    onReset={resetDraft}
                  />
                </div>
                <div className="space-y-4 lg:col-span-7">
                  <FinanceForecast finance={fin} assumptions={bundle.scenarioInput.financeInput.assumptions} />
                  <SimulationBanner kind="demo">
                    Financing comparisons and indicative loan figures are deterministic prototype calculations. External lender approval and bank disbursement are tracked separately in Financing Readiness.
                  </SimulationBanner>
                </div>
              </div>
            )}

            {tab === 'comparison' && (
              <Card>
                <CardHeader
                  title={t('p02.comparison')}
                  subtitle="Live ranking across feasible pathways respecting working-capital guardrails and policy constraints"
                  action={
                    <SelectInput
                      label=""
                      aria-label="Ranking objective"
                      value={objective}
                      onChange={(e) => setObjective(e.target.value as RankingObjective)}
                      options={[
                        { value: 'LIFECYCLE_VALUE', label: 'Best overall lifecycle value' },
                        { value: 'LOW_UPFRONT', label: 'Lowest upfront capital' },
                        { value: 'TARGET', label: 'Highest RE target share' },
                        { value: 'LOW_RISK', label: 'Lowest risk' },
                      ]}
                    />
                  }
                />
                <CardBody className="space-y-4">
                  {pathways.status === 'loading' && <LoadingBlock rows={3} />}
                  {pathways.status === 'error' && <ErrorState error={pathways.error} onRetry={pathways.reload} />}
                  {pathways.status === 'success' && (
                    <>
                      <div className="overflow-x-auto">
                        <table className="w-full border-collapse text-left text-xs">
                          <thead>
                            <tr className="border-b border-border text-muted">
                              <th className="py-2 pr-3 font-semibold">Pathway</th>
                              <th className="px-3 py-2 font-semibold">Status</th>
                              <th className="px-3 py-2 text-right font-semibold">Upfront</th>
                              <th className="px-3 py-2 text-right font-semibold">Year 1 net</th>
                              <th className="px-3 py-2 text-right font-semibold">NPV</th>
                              <th className="px-3 py-2 text-right font-semibold">RE share</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-border">
                            {pathways.data.baseline && (
                              <tr className="bg-surface-sunken/50">
                                <td className="py-2.5 pr-3 font-medium text-ink">Baseline: {pathways.data.baseline.label}</td>
                                <td className="px-3 py-2.5"><Badge tone="neutral">BASELINE</Badge></td>
                                <td className="px-3 py-2.5 text-right font-mono">{f.rm(pathways.data.baseline.upfrontRm, 0)}</td>
                                <td className="px-3 py-2.5 text-right font-mono">{f.rm(pathways.data.baseline.yearOneNetBenefitRm, 0)}</td>
                                <td className="px-3 py-2.5 text-right font-mono">{f.rm(pathways.data.baseline.npvRm, 0)}</td>
                                <td className="px-3 py-2.5 text-right font-mono">{f.pct(pathways.data.baseline.targetClaimPct, 1)}</td>
                              </tr>
                            )}
                            {pathways.data.recommendations.map((rec) => (
                              <tr key={rec.scenarioId}>
                                <td className="py-2.5 pr-3">
                                  <p className="font-semibold text-ink">#{rec.rank} {rec.label}</p>
                                  <p className="text-[11px] text-muted">{rec.reason}</p>
                                </td>
                                <td className="px-3 py-2.5">
                                  <Badge tone={rec.readyToCommit ? 'success' : 'warning'}>{rec.screening}</Badge>
                                </td>
                                <td className="px-3 py-2.5 text-right font-mono">{f.rm(rec.upfrontRm, 0)}</td>
                                <td className="px-3 py-2.5 text-right font-mono">{f.rm(rec.yearOneNetBenefitRm, 0)}</td>
                                <td className="px-3 py-2.5 text-right font-mono">{f.rm(rec.npvRm, 0)}</td>
                                <td className="px-3 py-2.5 text-right font-mono">{f.pct(rec.targetClaimPct, 1)}</td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>

                      {pathways.data.otherOptions.length > 0 && (
                        <div className="border-t border-border pt-3">
                          <h3 className="mb-2 text-xs font-semibold text-ink">Other assessed / excluded pathways</h3>
                          <div className="space-y-1.5 text-xs">
                            {pathways.data.otherOptions.map((opt) => (
                              <div key={opt.scenarioId} className="flex flex-wrap items-center justify-between gap-2 rounded border border-border px-3 py-2">
                                <span className="font-medium text-ink">{opt.label}</span>
                                <span className="text-muted">{opt.explanation}</span>
                              </div>
                            ))}
                          </div>
                        </div>
                      )}
                    </>
                  )}
                </CardBody>
              </Card>
            )}

            {tab === 'data' && (
              <Card>
                <CardHeader title="Year 0–25 Financial & Energy Records" subtitle="Traceable projection matching the active scenario revision" />
                <CardBody>
                  <FinanceDataTable projectId={project.id} scenarioId={scenarioId} revision={bundle.revision} finance={fin} />
                </CardBody>
              </Card>
            )}

            {tab === 'sensitivity' && (
              <Card>
                <CardHeader title={t('p02.sensitivity')} subtitle="Stress tests across irradiation, demand shifts, tariff changes, and CAPEX overruns" />
                <CardBody>
                  <div className="overflow-x-auto">
                    <table className="w-full border-collapse text-left text-xs">
                      <thead>
                        <tr className="border-b border-border text-muted">
                          <th className="py-2 pr-3 font-semibold">Case</th>
                          <th className="px-3 py-2 text-right font-semibold">Year 1 net</th>
                          <th className="px-3 py-2 text-right font-semibold">NPV</th>
                          <th className="px-3 py-2 text-right font-semibold">Payback</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-border">
                        {bundle.sensitivities.map((s) => (
                          <tr key={s.label}>
                            <td className="py-2.5 pr-3">
                              <p className="font-semibold text-ink">{s.label} (weather factor {s.weatherFactor}×)</p>
                              <p className="text-[11px] text-muted">{s.explanation}</p>
                            </td>
                            <td className="px-3 py-2.5 text-right font-mono">{f.rm(s.result.yearOneNetBenefitRm, 0)}</td>
                            <td className="px-3 py-2.5 text-right font-mono">{f.rm(s.result.npvRm, 0)}</td>
                            <td className="px-3 py-2.5 text-right font-mono">
                              {s.result.paybackYears !== null ? `${f.number(s.result.paybackYears, 1)} yrs` : 'N/A'}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </CardBody>
              </Card>
            )}
          </>
        )}

        {/* Package 04 Financing Readiness, Quotations & Loan Execution */}
        <div ref={executionRef} data-p04-slot="funding-readiness">
          <FinancingExecutionSection
            projectId={project.id}
            scenarioId={scenarioId}
            scenarioRevision={bundle?.revision ?? 1}
            targetCapacityKwp={bundle?.result.capacityKwp.value ?? 200}
            initialTab={executionInitialTab}
            systemCapexRm={fin?.systemCapexRm ?? null}
            upfrontRm={fin?.upfrontRm ?? null}
            monthlyDebtRm={fin?.monthlyDebtRm ?? null}
            calculationVersion={bundle?.result.calculationVersion}
            policyVersionIds={bundle?.scenarioInput.policyVersionIds}
            onSelectScenario={(nextId) => selectScenario(project.id, nextId)}
          />
        </div>
      </div>
    );
  })();

  return showHeader ? <Page title={t('nav.finance')}>{content}</Page> : content;
}

function MetricBox({
  label,
  value,
  sub,
  tone = 'neutral',
}: {
  label: string;
  value: string;
  sub: string;
  tone?: 'neutral' | 'success' | 'danger';
}) {
  const border = tone === 'danger' ? 'border-[#f8c4c4] bg-danger-soft/40' : tone === 'success' ? 'border-[#bbf0cc] bg-success-soft/30' : 'border-border bg-surface';
  return (
    <div className={`rounded-lg border p-3.5 shadow-[var(--shadow-card)] ${border}`}>
      <p className="text-[11.5px] font-medium text-muted">{label}</p>
      <p className="mt-1 font-mono text-lg font-bold text-ink">{value}</p>
      <p className="mt-0.5 truncate text-[11px] text-muted" title={sub}>
        {sub}
      </p>
    </div>
  );
}
