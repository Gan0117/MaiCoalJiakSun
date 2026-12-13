/**
 * Package 04 Financing Execution workflow section (§6.08, FR-072–078).
 * Composed cleanly inside P02's FinanceHubPage slot (`data-p04-slot="funding-readiness"`).
 */
import { useEffect, useMemo, useState } from 'react';
import { Wallet } from 'lucide-react';
import type { FundingSourceRecord, Quote } from '@/contracts/p04';
import { services } from '@/services';
import { useSession } from '@/stores/session';
import { useP04Adoption } from '@/stores/p04Adoption';
import { useP04Sharing } from '@/stores/p04Sharing';
import { evaluateSharedScenario, hashScenarioInputs } from '@/stores/p02Evaluation';
import { readScenarioDraft, saveScenarioDraft } from '@/stores/p02Drafts';
import { Tabs } from '@/components/ui/Tabs';
import { Badge } from '@/components/ui/Badge';
import { EmptyState, LoadingBlock } from '@/components/feedback/States';
import { QuoteComparisonPanel } from './QuoteComparisonPanel';
import { FinanceReadinessPanel } from './FinanceReadinessPanel';
import { LoanWorkflowPanel } from './LoanWorkflowPanel';
import { FundingSourcesPanel } from './FundingSourcesPanel';

type ExecutionTab = 'quotes' | 'readiness' | 'loan' | 'sources';

export function FinancingExecutionSection({
  projectId,
  scenarioId,
  scenarioRevision,
  targetCapacityKwp,
  onSelectScenario,
}: {
  projectId: string;
  scenarioId: string;
  scenarioRevision: number;
  targetCapacityKwp: number;
  onSelectScenario: (nextScenarioId: string) => void;
}) {
  const role = useSession((s) => s.role);
  const [tab, setTab] = useState<ExecutionTab>('quotes');
  const [fundingSources, setFundingSources] = useState<FundingSourceRecord[]>([]);
  const [uploadedQuotes, setUploadedQuotes] = useState<Quote[]>([]);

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

  // Reset local uploaded quotes when switching projects so quotes never leak across projects.
  useEffect(() => {
    setUploadedQuotes([]);
  }, [projectId]);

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

  if (role === 'REGIONAL') return null;

  return (
    <section aria-label="Financing execution and quotations" className="space-y-4 rounded-2xl border border-border bg-surface p-4 sm:p-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Wallet size={16} className="text-accent-strong" />
          <h2 className="text-sm font-semibold text-ink">
            Financing Execution, Quotations &amp; Lender Readiness
          </h2>
          <Badge tone="sim">Package 04 · Demo workflow</Badge>
        </div>
        <span className="text-xs text-muted">
          Active scenario: <strong className="text-ink">{scenarioId}</strong> (rev {scenarioRevision})
        </span>
      </div>

      <Tabs
        value={tab}
        onChange={setTab}
        label="Financing execution tabs"
        tabs={[
          { value: 'quotes', label: 'Quotation Intelligence', count: allQuotes.length },
          {
            value: 'readiness',
            label: 'Readiness & Bank Pack',
            count: slice?.financeApplication
              ? slice.financeApplication.documents.filter((d) => d.state === 'MISSING').length
              : undefined,
          },
          { value: 'loan', label: 'Loan Application' },
          { value: 'sources', label: 'Funding Sources', count: fundingSources.length },
        ]}
      />

      {loadingAdoption && !slice ? (
        <LoadingBlock rows={4} />
      ) : (
        <div className="pt-1">
          {tab === 'quotes' && (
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
          )}

          {tab === 'readiness' &&
            (slice?.financeApplication ? (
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
                    scenarioRevision,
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
                title="No financing application seeded for this project"
                body="Switch to PROJ-A (Kulai Precision Components) to inspect the FIN-A readiness checklist and 12-state loan workflow."
              />
            ))}

          {tab === 'loan' &&
            (slice?.financeApplication ? (
              <LoanWorkflowPanel
                application={slice.financeApplication}
                role={role}
                calculationVersion="p02-1.0.0"
                policyVersionIds={['POL-ATAP-2026-01']}
                onTransitionLoan={(nextState, opts) => transitionLoan(projectId, nextState, opts)}
                onRecordDisbursement={(actor) => recordDisbursement(projectId, actor)}
                onExploreAlternativeScenario={(nextId) => onSelectScenario(nextId)}
              />
            ) : (
              <EmptyState
                title="No loan workflow seeded for this project"
                body="Switch to PROJ-A to explore the 12-state loan application lifecycle and decline recovery alternatives."
              />
            ))}

          {tab === 'sources' && <FundingSourcesPanel sources={fundingSources} />}
        </div>
      )}
    </section>
  );
}
