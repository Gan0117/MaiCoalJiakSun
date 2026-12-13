import { Badge } from '@/components/ui/Badge';
import { ButtonLink } from '@/components/ui/Button';
import { Card, CardBody, CardHeader } from '@/components/ui/Card';
import { SimulationBanner } from '@/components/evidence/SimulationBanner';
import { ErrorState, LoadingBlock } from '@/components/feedback/States';
import { useAsync } from '@/hooks/useAsync';
import { useP02Project } from '@/hooks/useP02Project';
import { useP02ScenarioDraft } from '@/hooks/useP02ScenarioDraft';
import { useFormat, useT } from '@/i18n';
import { services } from '@/services';
import { useAssessment } from '@/stores/assessment';

const DIM_LABELS = ['technology', 'regulation', 'funding', 'procurement', 'incentives'] as const;

export function EnergyAssessmentSection() {
  const t = useT();
  const f = useFormat();
  const { project, scenarioId } = useP02Project();
  const assessmentDraft = useAssessment((s) => (project ? s.drafts[project.id] : undefined));
  const draft = useP02ScenarioDraft(project?.id ?? '', scenarioId, assessmentDraft);

  const pathways = useAsync(
    () =>
      services.enumeratePathways(
        project?.id ?? '',
        'LIFECYCLE_VALUE',
        draft.scenarioInput ? { scenarioId, input: draft.scenarioInput } : undefined,
      ),
    [project?.id, scenarioId, draft.request?.inputHash],
    Boolean(project?.id && scenarioId),
  );

  if (!project) return null;
  if (draft.evaluation.status === 'loading' && !draft.evaluation.response) return <LoadingBlock rows={4} />;
  if (draft.evaluation.status === 'error' && draft.evaluation.error) {
    return <ErrorState error={draft.evaluation.error} />;
  }

  const bundle = draft.evaluation.response?.evaluation;
  if (!bundle) return null;

  const { energy, tariff } = bundle;

  return (
    <div className="space-y-5">
      {energy.loadProfileAssumed && (
        <SimulationBanner kind="conditional">
          Assumed hourly/monthly demand profile in use ({energy.projectMode === 'FUTURE' ? 'projected future demand' : 'spread from annual demand'}). Interval-level peak coincidence is not proven without half-hourly meter data.
        </SimulationBanner>
      )}

      <Card>
        <CardHeader
          title={t('p02.energyResults')}
          subtitle={`Annual demand, solar generation, energy balance, and ${energy.effectiveExportArrangement} tariff treatment (Revision #${bundle.revision})`}
          action={
            <div className="flex flex-wrap gap-2">
              <ButtonLink to={`/app/projects/${project.id}/policy`} size="sm" variant="secondary">
                {t('nav.policy')}
              </ButtonLink>
              <ButtonLink to={`/app/projects/${project.id}/finance`} size="sm" variant="secondary">
                {t('nav.finance')}
              </ButtonLink>
              <ButtonLink to={`/app/projects/${project.id}/studio`} size="sm" variant="primary">
                {t('nav.studio')}
              </ButtonLink>
            </div>
          }
        />
        <CardBody className="space-y-4">
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
            <Stat label="Annual demand" value={f.kwh(energy.annualDemandKwh)} />
            <Stat label="Delivered solar" value={f.kwh(energy.annualDeliveredGenerationKwh)} />
            <Stat label="Self-consumed" value={f.kwh(energy.annualSelfUseKwh)} />
            <Stat label="Grid export" value={f.kwh(energy.annualExportKwh)} />
            <Stat label="Grid import" value={f.kwh(energy.annualGridImportKwh)} />
            <Stat
              label="On-site RE share"
              value={f.pct(energy.physicalOnsiteSharePct, 1)}
              sub={energy.effectiveExportArrangement === 'SELCO' ? 'SELCO: RM0 export credit' : `Avoided: ${f.rm(tariff.annualAvoidedRetailRm, 0)}/yr`}
            />
          </div>

          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-right text-xs">
              <thead>
                <tr className="border-b border-border text-muted">
                  <th className="py-2 pr-3 text-left font-semibold">Month</th>
                  <th className="px-2.5 py-2 font-semibold">Demand (kWh)</th>
                  <th className="px-2.5 py-2 font-semibold">Delivered PV (kWh)</th>
                  <th className="px-2.5 py-2 font-semibold">Self-use (kWh)</th>
                  <th className="px-2.5 py-2 font-semibold">Export (kWh)</th>
                  <th className="px-2.5 py-2 font-semibold">Curtailment (kWh)</th>
                  <th className="px-2.5 py-2 font-semibold">Grid import (kWh)</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border font-mono">
                {energy.months.map((m) => (
                  <tr key={m.month} className="hover:bg-surface-sunken/60">
                    <td className="py-1.5 pr-3 text-left font-sans font-medium text-ink">{m.label}</td>
                    <td className="px-2.5 py-1.5">{f.number(m.demandKwh)}</td>
                    <td className="px-2.5 py-1.5">{f.number(m.deliveredGenerationKwh)}</td>
                    <td className="px-2.5 py-1.5">{f.number(m.selfUseKwh)}</td>
                    <td className="px-2.5 py-1.5">{f.number(m.exportKwh)}</td>
                    <td className="px-2.5 py-1.5">{f.number(m.curtailmentKwh)}</td>
                    <td className="px-2.5 py-1.5">{f.number(m.gridImportKwh)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </CardBody>
      </Card>

      <Card>
        <CardHeader
          title="Candidate Technology & 5-Dimension Screening"
          subtitle="Technology, regulation, funding, procurement, and incentives evaluated per pathway. Unsupported technologies show insufficient evidence instead of fabricated yield."
        />
        <CardBody className="space-y-3">
          {pathways.status === 'loading' && <LoadingBlock rows={3} />}
          {pathways.status === 'error' && <ErrorState error={pathways.error} onRetry={pathways.reload} />}
          {pathways.status === 'success' && (
            <div className="space-y-3">
              {[...pathways.data.recommendations, ...pathways.data.otherOptions].map((candidate) => (
                <div key={candidate.scenarioId} className="rounded-lg border border-border p-3.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-[13.5px] font-semibold text-ink">{candidate.label}</span>
                      <Badge tone={candidate.readyToCommit ? 'success' : candidate.screening === 'INELIGIBLE' ? 'danger' : 'warning'}>
                        {candidate.screening}
                      </Badge>
                    </div>
                    <span className="text-xs text-muted">{candidate.kind}</span>
                  </div>

                  <div className="mt-2.5 grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-5">
                    {DIM_LABELS.map((dimKey) => {
                      const dim = candidate.dimensions[dimKey];
                      return (
                        <div key={dimKey} className="rounded border border-border bg-surface-sunken p-2 text-[11.5px]">
                          <div className="flex items-center justify-between gap-1">
                            <span className="font-semibold capitalize text-ink">{dimKey}</span>
                            <Badge
                              tone={
                                dim.status === 'SUPPORTED'
                                  ? 'success'
                                  : dim.status === 'CONDITIONAL'
                                    ? 'info'
                                    : dim.status === 'INSUFFICIENT_EVIDENCE'
                                      ? 'warning'
                                      : 'neutral'
                              }
                            >
                              {dim.status}
                            </Badge>
                          </div>
                          <p className="mt-1 text-muted">{dim.summary}</p>
                        </div>
                      );
                    })}
                  </div>
                </div>
              ))}
            </div>
          )}
        </CardBody>
      </Card>
    </div>
  );
}

function Stat({ label, value, sub }: { label: string; value: string; sub?: string }) {
  return (
    <div className="rounded-lg border border-border bg-surface-sunken px-3 py-2.5">
      <p className="text-[11px] font-medium text-muted">{label}</p>
      <p className="mt-0.5 font-mono text-sm font-bold text-ink">{value}</p>
      {sub && <p className="mt-0.5 text-[11px] text-muted">{sub}</p>}
    </div>
  );
}
