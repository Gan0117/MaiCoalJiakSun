import { useEffect, useMemo, useState } from 'react';
import { CircleHelp, RotateCcw, ShieldCheck } from 'lucide-react';
import { Page } from '@/components/layout/Page';
import { SimulationBanner } from '@/components/evidence/SimulationBanner';
import { EmptyState, ErrorState, LoadingBlock } from '@/components/feedback/States';
import { Badge } from '@/components/ui/Badge';
import { Button, ButtonLink } from '@/components/ui/Button';
import { Card, CardBody, CardHeader, PageHeader } from '@/components/ui/Card';
import { SelectInput, TextInput } from '@/components/ui/Field';
import { Tabs } from '@/components/ui/Tabs';
import { useAsync } from '@/hooks/useAsync';
import { useP02Project } from '@/hooks/useP02Project';
import { useP02ScenarioDraft } from '@/hooks/useP02ScenarioDraft';
import { useFormat, useT } from '@/i18n';
import { services } from '@/services';
import type { ScenarioDraftInput } from '@/services/contracts/ServiceAdapter';
import { useAssessment } from '@/stores/assessment';
import { useSession } from '@/stores/session';
import { CapacitySummary, PolicyChecks } from './PolicyChecks';
import { PolicyActionChecklist, PolicyDecisionSummary } from './PolicyDecisions';
import { PolicyImpactNotice } from './PolicyImpactNotice';
import { programmeGuide } from './programmeGuides';

type PolicyTab = 'eligibility' | 'conflicts';

export default function PolicyCentrePage() {
  const t = useT();
  const f = useFormat();
  const role = useSession((s) => s.role);
  const { project, scenarioId, projects, status: projectStatus, error: projectError, reload: reloadProjects, setActive } = useP02Project();
  const assessmentDraft = useAssessment((s) => (project ? s.drafts[project.id] : undefined));
  const versions = useAsync(() => services.listPolicyVersions(), [], true);

  const [tab, setTab] = useState<PolicyTab>('eligibility');
  const [query, setQuery] = useState('');
  const [authorityFilter, setAuthorityFilter] = useState('ALL');
  const [focusedId, setFocusedId] = useState<string>('');
  const [counterfactual, setCounterfactual] = useState<ScenarioDraftInput | undefined>(undefined);
  const [revisionBump, setRevisionBump] = useState(0);

  useEffect(() => {
    setCounterfactual(undefined);
    setRevisionBump(0);
  }, [project?.id, scenarioId]);

  const draft = useP02ScenarioDraft(project?.id ?? '', scenarioId, assessmentDraft, counterfactual, revisionBump);
  const bundle = draft.evaluation.response?.evaluation;

  const catalogue = useMemo(() => {
    const base = versions.data ?? [];
    const extra = bundle?.policyVersions ?? [];
    const map = new Map(base.map((v) => [v.id, v]));
    for (const v of extra) {
      if (!map.has(v.id)) map.set(v.id, v);
    }
    return [...map.values()];
  }, [versions.data, bundle?.policyVersions]);

  const authorities = useMemo(
    () => ['ALL', ...Array.from(new Set(catalogue.map((v) => v.authority)))],
    [catalogue],
  );

  const filteredCatalogue = useMemo(() => {
    const q = query.trim().toLowerCase();
    return catalogue.filter((item) => {
      if (authorityFilter !== 'ALL' && item.authority !== authorityFilter) return false;
      if (!q) return true;
      return (
        item.id.toLowerCase().includes(q) ||
        item.programme.toLowerCase().includes(q) ||
        item.authority.toLowerCase().includes(q)
      );
    });
  }, [catalogue, authorityFilter, query]);

  const selectedIds = draft.scenarioInput?.policyVersionIds ?? [];

  useEffect(() => {
    if (!focusedId && catalogue.length > 0) {
      setFocusedId(selectedIds[0] ?? catalogue[0].id);
    }
  }, [focusedId, catalogue, selectedIds]);

  const focusedRecord = catalogue.find((v) => v.id === focusedId) ?? catalogue[0];
  const focusedEval =
    bundle && focusedRecord
      ? bundle.policyResults.find((r) => r.policyId === focusedRecord.id) ??
        (bundle.policy.policyId === focusedRecord.id ? bundle.policy : undefined)
      : undefined;

  function updateCounterfactual(mutator: (next: ScenarioDraftInput) => void) {
    const source = counterfactual ?? draft.scenarioInput;
    if (!source) return;
    const next = structuredClone(source);
    mutator(next);
    setCounterfactual(next);
    setRevisionBump((n) => n + 1);
  }

  function toggleProgramme(id: string) {
    updateCounterfactual((next) => {
      const exists = next.policyVersionIds.includes(id);
      const updated = exists ? next.policyVersionIds.filter((item) => item !== id) : [...next.policyVersionIds, id];
      next.policyVersionIds = updated.length > 0 ? updated : [id];
    });
  }

  function keepProgramme(keepId: string, dropIds: string[]) {
    updateCounterfactual((next) => {
      const filtered = next.policyVersionIds.filter((id) => !dropIds.includes(id));
      next.policyVersionIds = filtered.includes(keepId) ? filtered : [...filtered, keepId];
    });
    setFocusedId(keepId);
  }

  if (projectStatus === 'loading' || projectStatus === 'idle' || versions.status === 'loading' || versions.status === 'idle') {
    return (
      <Page title={t('nav.policy')}>
        <LoadingBlock rows={5} />
      </Page>
    );
  }

  if (projectError) {
    return (
      <Page title={t('nav.policy')}>
        <ErrorState error={projectError} onRetry={reloadProjects} />
      </Page>
    );
  }

  if (versions.status === 'error') {
    return (
      <Page title={t('nav.policy')}>
        <ErrorState error={versions.error} onRetry={versions.reload} />
      </Page>
    );
  }

  if (!project) {
    return (
      <Page title={t('nav.policy')}>
        <EmptyState
          title="No project selected"
          body="Select or create a project from the Factory Map or Assessment to review policy eligibility."
          action={<ButtonLink to="/app/explore" variant="primary">{t('nav.factoryMap')}</ButtonLink>}
        />
      </Page>
    );
  }

  return (
    <Page title={t('nav.policy')}>
      <PageHeader
        meta={
          <>
            <Badge tone="sim">DEMO · Synthetic rules</Badge>
            <Badge tone="neutral">{project.name}</Badge>
            {bundle && <Badge tone="info">Revision #{bundle.revision}</Badge>}
          </>
        }
        title={t('nav.policy')}
        subtitle="Versioned programme eligibility, rule-by-rule evidence trace, spatial conflict checks, and isolated counterfactual exploration."
        actions={
          <div className="flex flex-wrap items-center gap-2">
            {projects.length > 1 && (
              <SelectInput
                label=""
                aria-label="Active project"
                value={project.id}
                onChange={(e) => setActive(e.target.value)}
                options={projects.map((p) => ({ value: p.id, label: p.name }))}
              />
            )}
            {role === 'POLICY_ADMIN' && (
              <ButtonLink to="/admin/policies" variant="secondary" icon={<ShieldCheck size={15} />}>
                Policy Administration
              </ButtonLink>
            )}
            {counterfactual && (
              <Button size="sm" variant="secondary" icon={<RotateCcw size={14} />} onClick={() => setCounterfactual(undefined)}>
                {t('p02.resetExploration')}
              </Button>
            )}
          </div>
        }
      />

      <div className="space-y-5">
        <PolicyImpactNotice
          updates={draft.policyUpdates}
          stale={draft.evaluation.stale}
          onApply={draft.applyPolicyUpdates}
        />

        {counterfactual && (
          <SimulationBanner kind="conditional">
            <span className="font-semibold">{t('p02.counterfactual')}:</span> You are previewing isolated what-if assumptions. Real project consent, capacity, and approved snapshots remain unchanged.
          </SimulationBanner>
        )}

        {draft.evaluation.status === 'error' && draft.evaluation.error && (
          <ErrorState error={draft.evaluation.error} onRetry={() => setRevisionBump((n) => n + 1)} />
        )}

        {draft.evaluation.status === 'loading' && !bundle && <LoadingBlock rows={4} />}

        {bundle && (
          <>
            <PolicyDecisionSummary
              policy={bundle.policy}
              compatibility={bundle.compatibility}
              selectedPolicyIds={selectedIds}
              onKeepProgramme={keepProgramme}
            />

            <Tabs
              value={tab}
              onChange={setTab}
              label="Policy Centre views"
              tabs={[
                { value: 'eligibility', label: 'Eligibility & Rule Trace', count: selectedIds.length },
                { value: 'conflicts', label: 'Spatial & Site Conflicts', count: bundle.spatial?.layers.filter((l) => l.status !== 'NO_CONFLICT_REPORTED').length ?? 0 },
              ]}
            />

            {tab === 'eligibility' && (
              <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
                {/* Left: Searchable Programme Register */}
                <div className="space-y-4 lg:col-span-4">
                  <Card>
                    <CardHeader
                      title={t('p02.policyRegister')}
                      subtitle="Select programmes to include in combined compatibility"
                    />
                    <CardBody className="space-y-3">
                      <TextInput
                        label="Search programme or authority"
                        placeholder="e.g. ATAP, SELCO, SEDA..."
                        value={query}
                        onChange={(e) => setQuery(e.target.value)}
                      />
                      <SelectInput
                        label="Authority"
                        value={authorityFilter}
                        onChange={(e) => setAuthorityFilter(e.target.value)}
                        options={authorities.map((a) => ({ value: a, label: a === 'ALL' ? 'All authorities' : a }))}
                      />

                      <div className="space-y-2 pt-1">
                        {filteredCatalogue.map((item) => {
                          const isSelected = selectedIds.includes(item.id);
                          const isFocused = focusedRecord?.id === item.id;
                          return (
                            <div
                              key={item.id}
                              className={`rounded-lg border p-2.5 transition-colors ${
                                isFocused ? 'border-accent-strong bg-accent-soft' : 'border-border bg-surface hover:bg-surface-sunken'
                              }`}
                            >
                              <div className="flex items-start justify-between gap-2">
                                <button
                                  type="button"
                                  onClick={() => setFocusedId(item.id)}
                                  className="min-w-0 flex-1 text-left"
                                >
                                  <p className="text-[13px] font-semibold text-ink">{item.programme}</p>
                                  <p className="mt-0.5 text-[11.5px] text-muted">
                                    {item.id} · {item.authority}
                                  </p>
                                </button>
                                <label className="inline-flex cursor-pointer items-center gap-1.5 text-xs text-muted">
                                  <input
                                    type="checkbox"
                                    checked={isSelected}
                                    onChange={() => toggleProgramme(item.id)}
                                    className="h-4 w-4 accent-[var(--color-accent)]"
                                  />
                                  Active
                                </label>
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    </CardBody>
                  </Card>

                  {/* Isolated Counterfactual Controls */}
                  <Card>
                    <CardHeader
                      title={t('p02.counterfactual')}
                      subtitle="Test hypothetical fixes without altering real records"
                    />
                    <CardBody className="space-y-3">
                      <div className="flex flex-wrap gap-2">
                        <Button
                          size="sm"
                          variant="secondary"
                          onClick={() =>
                            updateCounterfactual((next) => {
                              next.policyInput.ownership = 'RENTED';
                              next.policyInput.consent = 'UNKNOWN';
                            })
                          }
                        >
                          Simulate Rented (no consent)
                        </Button>
                        <Button
                          size="sm"
                          variant="secondary"
                          onClick={() =>
                            updateCounterfactual((next) => {
                              next.policyInput.consent = 'GRANTED';
                              next.policyInput.propertyRightsVerified = true;
                            })
                          }
                        >
                          Simulate Consent Granted
                        </Button>
                      </div>
                      <p className="text-xs text-muted">
                        Current input ownership: <span className="font-medium text-ink">{bundle.scenarioInput.policyInput.ownership}</span> · Consent:{' '}
                        <span className="font-medium text-ink">{bundle.scenarioInput.policyInput.consent}</span>
                      </p>
                    </CardBody>
                  </Card>
                </div>

                {/* Right: Focused Programme Detail, Rule Trace & Blockers */}
                <div className="space-y-4 lg:col-span-8">
                  {focusedRecord && (
                    <Card>
                      <CardHeader
                        title={focusedRecord.programme}
                        subtitle={`${focusedRecord.id} · ${focusedRecord.authority}`}
                        action={
                          <div className="flex flex-wrap gap-1.5">
                            <Badge tone="neutral">{focusedRecord.verificationState}</Badge>
                            {focusedRecord.effectiveFrom && (
                              <Badge tone="info">
                                Effective {f.date(focusedRecord.effectiveFrom)}
                                {focusedRecord.effectiveTo ? ` – ${f.date(focusedRecord.effectiveTo)}` : ''}
                              </Badge>
                            )}
                          </div>
                        }
                      />
                      <CardBody className="space-y-4">
                        {(() => {
                          const guide = programmeGuide(focusedRecord.id, focusedRecord.ruleSetId);
                          return (
                            <div className="grid grid-cols-1 gap-3 rounded-lg border border-border bg-surface-sunken p-3.5 text-xs sm:grid-cols-2">
                              <div>
                                <p className="flex items-center gap-1 font-semibold text-ink">
                                  <CircleHelp size={13} className="text-accent-strong" /> What it is
                                </p>
                                <p className="mt-1 text-muted">{guide.what}</p>
                              </div>
                              <div>
                                <p className="font-semibold text-ink">Key benefit</p>
                                <p className="mt-1 text-muted">{guide.benefit}</p>
                              </div>
                              <div>
                                <p className="font-semibold text-ink">Applicability</p>
                                <p className="mt-1 text-muted">{guide.applicability}</p>
                              </div>
                              <div>
                                <p className="font-semibold text-ink">Preparation</p>
                                <p className="mt-1 text-muted">{guide.preparation}</p>
                              </div>
                            </div>
                          );
                        })()}

                        <CapacitySummary
                          acCapacityKw={bundle.scenarioInput.policyInput.acCapacityKw}
                          networkCapKwac={bundle.scenarioInput.policyInput.networkCapKwac}
                        />

                        <div>
                          <h3 className="mb-2 text-[13px] font-semibold text-ink">{t('p02.trace')}</h3>
                          {focusedEval ? (
                            <PolicyChecks rules={focusedEval.ruleTrace} />
                          ) : (
                            <p className="text-[13px] text-muted">
                              Enable “Active” on this programme in the register to run its rule trace against the current scenario.
                            </p>
                          )}
                        </div>
                      </CardBody>
                    </Card>
                  )}

                  <Card>
                    <CardHeader
                      title={t('p02.blockers')}
                      subtitle="Prioritised action checklist across policy, consent, and technical prerequisites"
                    />
                    <CardBody>
                      <PolicyActionChecklist blockers={bundle.blockers} />
                    </CardBody>
                  </Card>
                </div>
              </div>
            )}

            {tab === 'conflicts' && (
              <Card>
                <CardHeader
                  title="Spatial & Site Conflict Intelligence"
                  subtitle="Geometry bounds, setbacks, shading, zoning, and environmental evidence layers"
                />
                <CardBody className="space-y-3">
                  {bundle.spatial && bundle.spatial.layers.length > 0 ? (
                    bundle.spatial.layers.map((layer) => (
                      <div key={layer.id} className="rounded-lg border border-border p-3.5">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="flex items-center gap-2">
                            <Badge
                              tone={
                                layer.status === 'CONFLICT'
                                  ? 'danger'
                                  : layer.status === 'REVIEW' || layer.status === 'UNKNOWN'
                                    ? 'warning'
                                    : 'success'
                              }
                            >
                              {layer.status}
                            </Badge>
                            <span className="text-[13px] font-semibold text-ink">{layer.kind}</span>
                          </div>
                          <span className="text-xs text-muted">
                            {layer.basis} · {layer.sourceLabel}
                          </span>
                        </div>
                        <p className="mt-1.5 text-[13px] text-ink">{layer.explanation}</p>
                      </div>
                    ))
                  ) : (
                    <p className="text-[13px] text-muted">
                      No hard geometric or spatial conflicts reported for the current evaluated layers. Missing authorised layers remain unverified rather than certified safe.
                    </p>
                  )}
                </CardBody>
              </Card>
            )}
          </>
        )}
      </div>
    </Page>
  );
}
