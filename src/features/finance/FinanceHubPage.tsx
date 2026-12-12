/**
 * Package 04 Finance Hub Page (§6.08, FR-072–078, FR-096).
 * - Works on both /app/finance (defaulting to active project or PROJ-A) and /app/projects/:projectId/finance
 * - Blocks REGIONAL role with <UnauthorisedState />
 * - Top Scenario & Liquidity Summary bar consuming P02 evaluateSharedScenario
 *   (strictly distinguishes Avoided electricity bill, Net operating benefit, and Annual equity cashflow)
 * - Clean labelled slot for P02 modelling panels alongside P4's 4 Execution tabs:
 *   Quotes, Readiness & Bank Pack, Loan Workflow, Funding Sources
 */
import { useEffect, useMemo, useState } from 'react';
import { Link, useOutletContext, useParams } from 'react-router-dom';
import { ArrowUpRight, Calculator, ShieldCheck, Wallet } from 'lucide-react';
import type { ProjectSummary } from '@/contracts/domain';
import type { FundingSourceRecord, Quote } from '@/contracts/p04';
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
import { readScenarioDraft, saveScenarioDraft, useP02Drafts } from '@/stores/p02Drafts';
import { useProjectList } from '@/features/projects/useProjectList';
import { Page } from '@/components/layout/Page';
import { Tabs } from '@/components/ui/Tabs';
import { Badge } from '@/components/ui/Badge';
import { ButtonLink } from '@/components/ui/Button';
import { EmptyState, LoadingBlock, UnauthorisedState } from '@/components/feedback/States';
import { ProjectContextHeader } from '@/components/p04/ProjectContextHeader';
import { EvidenceBadge } from '@/components/evidence/EvidenceBadge';
import { useT } from '@/i18n';
import { QuoteComparisonPanel } from './workflow/QuoteComparisonPanel';
import { FinanceReadinessPanel } from './workflow/FinanceReadinessPanel';
import { LoanWorkflowPanel } from './workflow/LoanWorkflowPanel';
import { FundingSourcesPanel } from './workflow/FundingSourcesPanel';

type FinanceTab = 'quotes' | 'readiness' | 'loan' | 'sources' | 'modelling';

const SCENARIO_OPTIONS = [
  { id: 'P-LOAN', label: 'P-LOAN · 200 kWp Solar Loan' },
  { id: 'P-PPA', label: 'P-PPA · 200 kWp Zero-Upfront PPA' },
  { id: 'P-LOAN-150', label: 'P-LOAN-150 · 150 kWp Staged Loan' },
  { id: 'P-CASH', label: 'P-CASH · 200 kWp Cash Purchase' },
];

const fmtRm = (v: number | null | undefined) =>
  v == null ? 'N/A' : `RM ${Math.round(v).toLocaleString('en-MY')}`;

export default function FinanceHubPage() {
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

  const [tab, setTab] = useState<FinanceTab>('quotes');
  const [fundingSources, setFundingSources] = useState<FundingSourceRecord[]>([]);
  const [uploadedQuotes, setUploadedQuotes] = useState<Quote[]>([]);

  // P04 stores
  const slice = useP04Adoption((s) => s.byProject[projectId]);
  const loadingAdoption = useP04Adoption((s) => s.loading);
  const loadProjectAdoption = useP04Adoption((s) => s.loadProjectAdoption);
  const updateQuote = useP04Adoption((s) => s.updateQuote);
  const confirmQuoteForDraft = useP04Adoption((s) => s.confirmQuoteForDraft);
  const runQuoteBSensitivity = useP04Adoption((s) => s.runQuoteBSensitivity);
  const updateFinanceDocument = useP04Adoption((s) => s.updateFinanceDocument);
  const transitionLoan = useP04Adoption((s) => s.transitionLoan);
  const recordDisbursement = useP04Adoption((s) => s.recordDisbursement);

  const grants = useP04Sharing((s) => s.grants);
  const createShareGrant = useP04Sharing((s) => s.createShareGrant);
  const revokeShareGrant = useP04Sharing((s) => s.revokeShareGrant);

  // P02 shared evaluation & drafts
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
  const result = evalState?.response?.result;

  // Load P4 adoption slice and funding sources
  useEffect(() => {
    if (role === 'REGIONAL') return;
    void loadProjectAdoption(projectId);
    let cancelled = false;
    services
      .listFundingSources()
      .then((list) => {
        if (!cancelled) setFundingSources(list);
      })
      .catch(() => {
        if (!cancelled) setFundingSources([]);
      });
    return () => {
      cancelled = true;
    };
  }, [projectId, role, loadProjectAdoption]);

  // Evaluate active scenario via P02 shared evaluation
  useEffect(() => {
    if (role === 'REGIONAL') return;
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

  // Role guard (FR-096): REGIONAL cannot view individual factory financial records
  if (role === 'REGIONAL') {
    return (
      <Page title={t('nav.finance')}>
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

  const allQuotes = useMemo(() => {
    const base = slice?.quotes ?? [];
    return [...base, ...uploadedQuotes];
  }, [slice?.quotes, uploadedQuotes]);

  const handleUpdateQuote = (quoteId: string, patch: Partial<Quote>) => {
    if (uploadedQuotes.some((q) => q.id === quoteId)) {
      setUploadedQuotes((prev) => prev.map((q) => (q.id === quoteId ? { ...q, ...patch } : q)));
    } else {
      updateQuote(projectId, quoteId, patch);
    }
  };

  const handleConfirmQuoteForDraft = async (quote: Quote) => {
    confirmQuoteForDraft(projectId, scenarioId, quote.id, role);
    const baseDraft =
      readScenarioDraft(projectId, scenarioId)?.input ??
      (await services.getScenarioDraft(projectId, scenarioId));
    if (baseDraft && quote.capexRm != null) {
      const nextInput = structuredClone(baseDraft);
      nextInput.financeInput.systemCapexRm = quote.capexRm;
      if (quote.capacityKwp > 0) {
        nextInput.financeInput.assumptions.capexRmPerKwp = Math.round(quote.capexRm / quote.capacityKwp);
        if (quote.annualOmAfterIncludedRm != null && quote.capexRm > 0) {
          nextInput.financeInput.assumptions.annualOmFraction =
            quote.annualOmAfterIncludedRm / quote.capexRm;
        }
      }
      const saved = saveScenarioDraft(projectId, scenarioId, nextInput);
      await evaluateSharedScenario({
        projectId,
        scenarioId,
        revision: saved.revision,
        inputHash: hashScenarioInputs(saved.input),
        scenarioInput: saved.input,
      });
    }
  };

  // Distinct financial metrics (never vague "Savings")
  const year1 = evaluation?.finance.timeline[0];
  const avoidedBillRm = year1?.avoidedRm ?? null;
  const omRm = year1?.omRm ?? 0;
  const ppaRm = year1?.ppaPaymentRm ?? 0;
  const netOperatingBenefitRm =
    avoidedBillRm != null ? avoidedBillRm - (omRm ?? 0) - (ppaRm ?? 0) : null;
  const annualEquityCashflowRm =
    evaluation?.finance.yearOneNetBenefitRm ?? result?.annualNetRm.value ?? null;
  const deployableCapitalRm = evaluation?.finance.deployableCapitalRm ?? null;
  const fundingGapRm = evaluation?.finance.fundingGapRm ?? null;
  const targetCapacityKwp = result?.capacityKwp.value ?? 200;

  return (
    <Page title={t('nav.finance')}>
      <div data-tour="finance-areas" className="space-y-5">
        <ProjectContextHeader
          projectId={projectId}
          projectName={projectSummary?.name ?? `Factory ${projectId}`}
          scenarioId={scenarioId}
          scenarioRevision={draftRecord?.revision ?? result?.revision ?? 1}
          scenarioStatus={projectId === 'PROJ-C' ? 'INSTALLED_SIMULATED' : 'DRAFT'}
          availableScenarios={SCENARIO_OPTIONS}
          onSelectScenario={(nextId) => selectScenario(projectId, nextId)}
          role={role}
          hasUnsavedDraft={Boolean(draftRecord)}
          staleNotice={slice?.staleNotice ?? (evalState?.stale ? 'Upstream assessment or policy version changed — re-evaluate draft before committing.' : null)}
        />

        {/* Top Scenario & Liquidity Summary Bar (P02 evaluateSharedScenario) */}
        <section
          aria-label="Scenario and liquidity summary"
          className="rounded-2xl border border-border bg-surface p-4 space-y-3"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Wallet size={16} className="text-accent-strong" />
              <h2 className="text-sm font-semibold text-ink">
                Scenario Economics &amp; Liquidity Summary ({scenarioId})
              </h2>
              {result && (
                <Badge tone={result.screening === 'ELIGIBLE' ? 'success' : result.screening === 'CONDITIONAL' ? 'warning' : 'danger'}>
                  {result.screening}
                </Badge>
              )}
              <EvidenceBadge
                evidence={{
                  quality: 'ESTIMATED',
                  origin: 'MODEL',
                  sourceLabel: `P02 shared evaluation (${evaluation?.calculationVersion ?? 'p02-1.0.0'})`,
                  date: result?.evaluatedAt?.slice(0, 10) ?? '2026-12-05',
                  limitations: ['Indicative model output; distinguishes bill avoidance from net operating benefit and equity cashflow.'],
                }}
              />
            </div>
            <div className="flex items-center gap-2">
              <ButtonLink to="/app/adoption" size="sm" variant="secondary" icon={<ArrowUpRight size={13} />}>
                Adoption roadmap
              </ButtonLink>
              <ButtonLink to="/app/studio" size="sm" variant="ghost" icon={<Calculator size={13} />}>
                Open Energy Studio
              </ButtonLink>
            </div>
          </div>

          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
            <div className="rounded-xl border border-border bg-surface-sunken/60 p-3">
              <div className="text-[11px] font-medium text-muted">Avoided electricity bill (Yr 1)</div>
              <div className="mt-1 text-base font-semibold text-ink">{fmtRm(avoidedBillRm)}/yr</div>
              <div className="mt-0.5 text-[11px] text-subtle">Gross grid bill reduction before O&amp;M &amp; debt</div>
            </div>

            <div className="rounded-xl border border-border bg-surface-sunken/60 p-3">
              <div className="text-[11px] font-medium text-muted">Net operating benefit (Yr 1)</div>
              <div className="mt-1 text-base font-semibold text-ink">{fmtRm(netOperatingBenefitRm)}/yr</div>
              <div className="mt-0.5 text-[11px] text-subtle">Avoided bill less O&amp;M &amp; PPA payments</div>
            </div>

            <div className="rounded-xl border border-border bg-surface-sunken/60 p-3">
              <div className="text-[11px] font-medium text-muted">Annual equity cashflow (Yr 1)</div>
              <div className="mt-1 text-base font-semibold text-accent-strong">{fmtRm(annualEquityCashflowRm)}/yr</div>
              <div className="mt-0.5 text-[11px] text-subtle">Net operating benefit after debt service</div>
            </div>

            <div className="rounded-xl border border-border bg-surface-sunken/60 p-3">
              <div className="text-[11px] font-medium text-muted">Upfront equity &amp; NPV</div>
              <div className="mt-1 text-base font-semibold text-ink">{fmtRm(result?.upfrontRm.value)}</div>
              <div className="mt-0.5 text-[11px] text-subtle">NPV: {fmtRm(result?.npvRm.value)}</div>
            </div>

            <div className="rounded-xl border border-border bg-surface-sunken/60 p-3">
              <div className="text-[11px] font-medium text-muted">Deployable capital &amp; gap</div>
              <div className="mt-1 text-base font-semibold text-ink">{fmtRm(deployableCapitalRm)}</div>
              <div className="mt-0.5 text-[11px] text-subtle">
                {fundingGapRm != null && fundingGapRm > 0
                  ? `Funding gap: ${fmtRm(fundingGapRm)}`
                  : 'Operating reserve preserved'}
              </div>
            </div>
          </div>
        </section>

        {/* P4 Execution Tabs + Labelled P02 Modelling Slot */}
        <Tabs<FinanceTab>
          label="Finance Hub sections"
          value={tab}
          onChange={setTab}
          tabs={[
            { value: 'quotes', label: 'Quote Comparison', count: allQuotes.length },
            {
              value: 'readiness',
              label: 'Readiness & Bank Pack',
              count: slice?.financeApplication?.documents.filter((d) => d.state === 'MISSING').length,
            },
            { value: 'loan', label: 'Loan Workflow' },
            { value: 'sources', label: 'Funding Sources', count: fundingSources.length },
            { value: 'modelling', label: 'P02 Modelling Slot' },
          ]}
        />

        {loadingAdoption && !slice?.loaded ? (
          <LoadingBlock rows={4} label="Loading Finance Hub workflow data" />
        ) : (
          <div>
            {tab === 'quotes' && (
              allQuotes.length > 0 ? (
                <QuoteComparisonPanel
                  projectId={projectId}
                  scenarioId={scenarioId}
                  targetCapacityKwp={targetCapacityKwp}
                  quotes={allQuotes}
                  selectedQuoteId={slice?.selectedQuoteId ?? null}
                  quoteBSensitivity={slice?.quoteBSensitivity ?? null}
                  role={role}
                  onUpdateQuote={handleUpdateQuote}
                  onAddMockQuote={(q) => setUploadedQuotes((prev) => [...prev, q])}
                  onRunQuoteBSensitivity={() => runQuoteBSensitivity(projectId)}
                  onConfirmQuoteForDraft={handleConfirmQuoteForDraft}
                />
              ) : (
                <EmptyState
                  title="No supplier quotes loaded for this project"
                  body="Switch to PROJ-A to inspect normalised demo quotes (QUOTE-A, QUOTE-B, QUOTE-C) or upload a mock quotation."
                />
              )
            )}

            {tab === 'readiness' && (
              slice?.financeApplication ? (
                <FinanceReadinessPanel
                  projectId={projectId}
                  application={slice.financeApplication}
                  role={role}
                  grants={grants}
                  onUpdateDocument={(docId, patch) => updateFinanceDocument(projectId, docId, patch)}
                  onCreateBankShare={(payload) =>
                    createShareGrant({
                      projectId,
                      scenarioId,
                      scenarioRevision: draftRecord?.revision ?? 1,
                      templateId: 'FINANCE',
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
                  onRevokeGrant={(grantId) => revokeShareGrant(grantId, role)}
                />
              ) : (
                <EmptyState
                  title="No financing application active for this project"
                  body="Select PROJ-A to track the 7-item FIN-A readiness checklist and consent-gated Bank Pack."
                />
              )
            )}

            {tab === 'loan' && (
              slice?.financeApplication ? (
                <LoanWorkflowPanel
                  application={slice.financeApplication}
                  role={role}
                  calculationVersion={evaluation?.calculationVersion ?? 'p02-1.0.0'}
                  policyVersionIds={evaluation?.scenarioInput.policyVersionIds ?? ['POL-ATAP-2026-01']}
                  onTransitionLoan={(target, opts) => transitionLoan(projectId, target, opts)}
                  onRecordDisbursement={(actor) => recordDisbursement(projectId, actor)}
                  onExploreAlternativeScenario={(altScenarioId) => {
                    selectScenario(projectId, altScenarioId);
                  }}
                />
              ) : (
                <EmptyState
                  title="No loan workflow active for this project"
                  body="Switch to PROJ-A to step through the 12-state financing workflow and decline recovery paths."
                />
              )
            )}

            {tab === 'sources' && <FundingSourcesPanel sources={fundingSources} />}

            {tab === 'modelling' && (
              <div
                data-slot="p02-finance-modelling"
                className="rounded-2xl border border-dashed border-border-strong bg-surface-sunken/50 p-6 space-y-3"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <ShieldCheck size={16} className="text-accent-strong" />
                    <h3 className="text-sm font-semibold text-ink">
                      P02 Financial Modelling &amp; Sensitivity Slot
                    </h3>
                    <Badge tone="info">P02 Integration Surface</Badge>
                  </div>
                  <Link
                    to="/app/studio"
                    className="text-xs font-medium text-accent-strong underline"
                  >
                    Adjust assumptions in Energy Studio →
                  </Link>
                </div>
                <p className="text-xs text-muted">
                  This labelled slot hosts P02’s interactive financial simulator, pathway comparison, and weather/resource sensitivity panels. Current active evaluation: <strong>{scenarioId}</strong> (rev {draftRecord?.revision ?? 1}) · Payback:{' '}
                  <strong>{result?.paybackYears.value != null ? `${result.paybackYears.value.toFixed(1)} yrs` : 'N/A'}</strong> · IRR:{' '}
                  <strong>{result?.irRPercent.value != null ? `${result.irRPercent.value.toFixed(1)}%` : 'N/A'}</strong>.
                </p>
                {evaluation?.sensitivities && evaluation.sensitivities.length > 0 && (
                  <div className="grid gap-3 pt-2 sm:grid-cols-3">
                    {evaluation.sensitivities.map((s) => (
                      <div key={s.label} className="rounded-xl border border-border bg-surface p-3 text-xs">
                        <div className="flex items-center justify-between">
                          <span className="font-semibold text-ink">{s.label}</span>
                          <Badge tone="neutral">{Math.round(s.weatherFactor * 100)}% yield</Badge>
                        </div>
                        <div className="mt-2 space-y-1 text-muted">
                          <div>Annual equity cashflow: <strong className="text-ink">{fmtRm(s.result.yearOneNetBenefitRm)}/yr</strong></div>
                          <div>NPV: <strong className="text-ink">{fmtRm(s.result.npvRm)}</strong></div>
                          <div>Payback: <strong className="text-ink">{s.result.paybackYears != null ? `${s.result.paybackYears.toFixed(1)} yrs` : 'N/A'}</strong></div>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}
          </div>
        )}
      </div>
    </Page>
  );
}
