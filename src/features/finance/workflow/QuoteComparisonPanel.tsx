/**
 * Quotation Intelligence & 12-Field Normalised Comparison Panel (§6.08, FR-073, FR-074).
 * - 12-field normalised table for CAPEX / PPA / LEASE quotes
 * - Missing scope flagged (missing fields stay null, never silently 0 or ranked cheapest)
 * - Mock quote upload/extract with original excerpt & inline field editing
 * - Capacity/scope mismatch warning against active scenario target
 * - Explicit user-triggered P-QUOTE-B assumed-1%-O&M sensitivity toggle
 * - "Confirm Quote & Recalculate Draft" updates P02 draft only; approved snapshots stay immutable
 */
import { InfoTip } from '@/components/ui/InfoTip';
import { useMemo, useState, type ReactNode } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Edit3,
  FileUp,
  FlaskConical,
  Scale,
  Sparkles,
} from 'lucide-react';
import type { Role } from '@/contracts/domain';
import type { Quote, QuoteSensitivityResult } from '@/contracts/p04';
import { compareQuotes, findLowestComparableQuote } from '@/domain/adoption/quotes';
import { canMutateProject } from '@/features/auth/permissions';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { Dialog } from '@/components/ui/Dialog';
import { EvidenceBadge } from '@/components/evidence/EvidenceBadge';

export interface QuoteComparisonPanelProps {
  projectId: string;
  scenarioId: string;
  targetCapacityKwp: number;
  quotes: Quote[];
  selectedQuoteId: string | null;
  quoteBSensitivity: QuoteSensitivityResult | null;
  role: Role;
  onUpdateQuote: (quoteId: string, patch: Partial<Quote>) => void;
  onAddMockQuote: (quote: Quote) => void;
  onRunQuoteBSensitivity: () => Promise<QuoteSensitivityResult | null>;
  onConfirmQuoteForDraft: (quote: Quote) => Promise<void>;
}

const fmtRm = (v: number | null | undefined) =>
  v == null ? '—' : `RM ${Math.round(v).toLocaleString('en-MY')}`;

export function QuoteComparisonPanel({
  projectId: _projectId,
  scenarioId,
  targetCapacityKwp,
  quotes,
  selectedQuoteId,
  quoteBSensitivity,
  role,
  onUpdateQuote,
  onAddMockQuote,
  onRunQuoteBSensitivity,
  onConfirmQuoteForDraft,
}: QuoteComparisonPanelProps) {
  const [editingQuote, setEditingQuote] = useState<Quote | null>(null);
  const [showSensitivity, setShowSensitivity] = useState(Boolean(quoteBSensitivity));
  const [loadingSens, setLoadingSens] = useState(false);
  const [confirmingId, setConfirmingId] = useState<string | null>(null);
  const [confirmMessage, setConfirmMessage] = useState<string | null>(null);
  const [uploadNotice, setUploadNotice] = useState<string | null>(null);

  const rows = useMemo(() => compareQuotes(quotes, targetCapacityKwp), [quotes, targetCapacityKwp]);
  const lowestComparable = useMemo(() => findLowestComparableQuote(rows), [rows]);

  const handleToggleSensitivity = async () => {
    if (showSensitivity) {
      setShowSensitivity(false);
      return;
    }
    setLoadingSens(true);
    try {
      await onRunQuoteBSensitivity();
      setShowSensitivity(true);
    } finally {
      setLoadingSens(false);
    }
  };

  const handleConfirm = async (quote: Quote) => {
    setConfirmingId(quote.id);
    setConfirmMessage(null);
    try {
      await onConfirmQuoteForDraft(quote);
      setConfirmMessage(
        `${quote.id} now drives draft ${scenarioId}. Approved snapshots are unchanged.`,
      );
    } finally {
      setConfirmingId(null);
    }
  };

  const handleMockUpload = () => {
    const idx = quotes.length + 1;
    const newQuote: Quote = {
      id: `QUOTE-UPLOAD-${idx}`,
      provider: `Uploaded Demo EPC #${idx} (fictional)`,
      isDemoProvider: true,
      capacityKwp: targetCapacityKwp + 25, // intentional mismatch to demonstrate warning
      equipment: '550 Wp N-type TOPCon modules + 200 kWac inverter (mock extracted)',
      capexRm: 645000,
      taxesRm: null,
      includedOmYears: 2,
      annualOmAfterIncludedRm: 5800,
      workmanshipYears: 5,
      performanceWarrantyYears: 25,
      paymentSchedule: '30% deposit / 40% delivery / 30% commissioning (mock extracted)',
      exclusions: ['Grid upgrade fee excluded', 'SST treatment unspecified'],
      estimatedYieldKwhPerYr: 303750,
      contractDurationYears: 10,
      expiryDate: '2027-02-28',
      modelType: 'CAPEX',
      status: 'INDICATIVE',
      tenYearNominalCapexPlusOmRm: null,
      excerpt: `Mock extracted quotation (${targetCapacityKwp + 25} kWp DC, RM 645,000 CAPEX, 2 yrs O&M included, RM 5,800/yr thereafter). Capacity differs from ${targetCapacityKwp} kWp scenario target — verify before comparison.`,
      evidence: {
        id: `E-QUOTE-UP-${idx}`,
        quality: 'ASSUMED',
        origin: 'DOCUMENT',
        sourceLabel: `Mock uploaded quote PDF (review required)`,
        observedAt: new Date().toISOString().slice(0, 10),
        limitations: ['Mock extraction — human verification required before using in draft.'],
      },
    };
    onAddMockQuote(newQuote);
    setUploadNotice(
      `Added ${newQuote.id} (${newQuote.capacityKwp} kWp). Check its size before using it.`,
    );
  };

  const canMutate = canMutateProject(role);
  const canConfirm = canMutate;

  const maxCost = Math.max(1, ...rows.map((r) => r.tenYearNominalCapexPlusOmRm ?? 0));

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3 className="flex items-center gap-1.5 text-[15px] font-semibold text-ink">Compare quotes<InfoTip>Ranked by 10-year cost (CAPEX + O&amp;M). Quotes with missing scope are never ranked cheapest.</InfoTip></h3>
          <p className="text-[12.5px] text-muted">Target <strong className="text-ink">{targetCapacityKwp} kWp</strong></p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Button size="sm" variant="secondary" icon={<FileUp size={14} />} disabled={!canMutate} onClick={handleMockUpload}>
            Upload quote
          </Button>
          {quotes.some((q) => q.id === 'QUOTE-B') && (
            <Button
              size="sm"
              variant={showSensitivity ? 'primary' : 'secondary'}
              icon={<FlaskConical size={14} />}
              onClick={handleToggleSensitivity}
              disabled={loadingSens}
              title="Assume O&M = 1% of CAPEX per year for QUOTE-B"
            >
              {showSensitivity ? 'Hide O&M test' : 'Test QUOTE-B with 1% O&M'}
            </Button>
          )}
        </div>
      </div>

      {uploadNotice && (
        <div className="rounded-lg border border-info/40 bg-info-soft px-3.5 py-2 text-xs text-info" role="status">
          {uploadNotice}
        </div>
      )}

      {confirmMessage && (
        <div className="flex items-start gap-2 rounded-lg border border-success/40 bg-success-soft px-3.5 py-2 text-xs text-success" role="status">
          <CheckCircle2 size={15} className="mt-0.5 shrink-0" />
          <span>{confirmMessage}</span>
        </div>
      )}

      {showSensitivity && quoteBSensitivity && (
        <div className="rounded-xl border border-warning/40 bg-warning-soft p-4">
          <div className="flex flex-wrap items-center gap-2">
            <Sparkles size={15} className="text-warning" />
            <h4 className="text-[13px] font-semibold text-ink">
              {quoteBSensitivity.quoteId} with assumed O&amp;M
            </h4>
            <Badge tone="warning">{quoteBSensitivity.assumedAnnualOmPct}% · {fmtRm(quoteBSensitivity.assumedAnnualOmRm)}/yr</Badge>
          </div>
          <div className="mt-3 grid gap-2 sm:grid-cols-5">
            {[
              ['CAPEX', fmtRm(quoteBSensitivity.systemCapexRm)],
              ['Upfront', fmtRm(quoteBSensitivity.upfrontRm)],
              ['Net / yr', fmtRm(quoteBSensitivity.annualNetRm)],
              ['NPV', fmtRm(quoteBSensitivity.npvRm)],
              ['Payback · IRR', `${quoteBSensitivity.paybackYears.toFixed(1)} yrs · ${quoteBSensitivity.irRPercent.toFixed(1)}%`],
            ].map(([label, value]) => (
              <div key={label} className="rounded-lg border border-border bg-surface p-2.5">
                <div className="text-[11px] text-muted">{label}</div>
                <div className="text-sm font-semibold tabular-nums text-ink">{value}</div>
              </div>
            ))}
          </div>
          <p className="mt-2 flex items-center gap-1 text-[11px] text-muted">Assumption only<InfoTip size={12}>{quoteBSensitivity.disclaimer}</InfoTip></p>
        </div>
      )}

      {/* One card per quote: status, 10-year cost bar, key facts, short flags */}
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {rows.map((r) => {
          const q = r.quote;
          const isLowest = lowestComparable?.quote.id === q.id;
          const isSelected = selectedQuoteId === q.id || q.status === 'SELECTED_FOR_DRAFT';
          const cost = r.tenYearNominalCapexPlusOmRm;
          const status = isSelected
            ? { tone: 'accent' as const, label: 'In draft' }
            : isLowest
              ? { tone: 'success' as const, label: 'Best value' }
              : !r.canRankCheapest
                ? { tone: 'danger' as const, label: 'Not comparable' }
                : { tone: 'neutral' as const, label: 'Comparable' };
          const flags: string[] = [];
          if (r.capacityMismatch) flags.push(`${r.capacityDeltaKwp > 0 ? '+' : ''}${r.capacityDeltaKwp} kWp vs target`);
          if (q.annualOmAfterIncludedRm == null) flags.push('O&M missing');
          if (q.taxesRm == null) flags.push('Tax unclear');
          if (q.exclusions.length) flags.push(`${q.exclusions.length} exclusion${q.exclusions.length > 1 ? 's' : ''}`);
          return (
            <article
              key={q.id}
              className={`flex flex-col rounded-[var(--radius-card)] border bg-surface p-4 shadow-[var(--shadow-card)] ${isLowest || isSelected ? 'border-accent' : 'border-border'}`}
            >
              <header className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5">
                    <span className="text-[13px] font-semibold text-ink">{q.id}</span>
                    <span className="rounded-full bg-surface-sunken px-1.5 text-[10.5px] font-medium text-muted">{q.modelType}</span>
                  </div>
                  <p className="truncate text-[12px] text-muted" title={q.provider}>{q.provider.replace(/\s*\(fictional\)/i, '')}</p>
                </div>
                <Badge tone={status.tone}>{status.label}</Badge>
              </header>

              <div className="mt-3">
                <div className="text-[11px] text-muted">10-yr cost</div>
                {cost != null ? (
                  <div className={`text-xl font-bold tabular-nums ${isLowest ? 'text-accent' : 'text-ink'}`}>{fmtRm(cost)}</div>
                ) : (
                  <div className="text-xl font-bold text-subtle">—</div>
                )}
                <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-surface-sunken" aria-hidden="true">
                  <div
                    className={`h-full rounded-full ${isLowest ? 'bg-accent' : 'bg-[var(--color-chart-slate)]'}`}
                    style={{ width: `${cost != null ? Math.max(6, (cost / maxCost) * 100) : 0}%` }}
                  />
                </div>
              </div>

              <dl className="mt-3 grid grid-cols-3 gap-2 text-[11px]">
                <div>
                  <dt className="text-muted">Size</dt>
                  <dd className={`flex items-center gap-1 text-[13px] font-semibold tabular-nums ${r.capacityMismatch ? 'text-danger' : 'text-ink'}`}>
                    {r.capacityMismatch && <AlertTriangle size={11} aria-hidden="true" />}{q.capacityKwp}
                  </dd>
                </div>
                <div>
                  <dt className="text-muted">RM/kWp</dt>
                  <dd className="text-[13px] font-semibold tabular-nums text-ink">
                    {r.normalisedCapexPerKwpRm != null ? Math.round(r.normalisedCapexPerKwpRm).toLocaleString('en-MY') : '—'}
                  </dd>
                </div>
                <div>
                  <dt className="text-muted">Warranty</dt>
                  <dd className="text-[13px] font-semibold tabular-nums text-ink">
                    {q.performanceWarrantyYears != null ? `${q.performanceWarrantyYears}y` : '—'}
                  </dd>
                </div>
              </dl>

              <div className="mt-3 flex min-h-[22px] flex-wrap gap-1">
                {flags.length === 0 ? (
                  <span className="inline-flex items-center gap-1 text-[11px] text-success"><CheckCircle2 size={12} />Complete</span>
                ) : (
                  flags.map((f) => (
                    <span key={f} className="rounded-full bg-warning-soft px-2 py-0.5 text-[10.5px] font-medium text-warning">{f}</span>
                  ))
                )}
              </div>

              <div className="mt-auto flex items-center gap-1.5 pt-3">
                <EvidenceBadge
                  compact
                  evidence={{
                    quality: q.evidence.quality,
                    origin: q.evidence.origin,
                    sourceLabel: q.evidence.sourceLabel,
                    date: q.evidence.observedAt,
                    limitations: q.evidence.limitations,
                  }}
                />
                <div className="ml-auto flex items-center gap-1">
                  <Button size="sm" variant="ghost" icon={<Edit3 size={12} />} disabled={!canMutate} onClick={() => setEditingQuote(q)} aria-label={`Edit ${q.id}`} title="Edit fields" />
                  <Button
                    size="sm"
                    variant={isSelected ? 'primary' : 'secondary'}
                    disabled={!canConfirm || !r.comparable || confirmingId === q.id}
                    onClick={() => handleConfirm(q)}
                    title={!r.comparable ? 'Fix missing scope or size first' : 'Recalculate the draft with this quote'}
                  >
                    {confirmingId === q.id ? 'Updating…' : isSelected ? 'In draft' : 'Use quote'}
                  </Button>
                </div>
              </div>
            </article>
          );
        })}
      </div>

      {/* Full 12-field table, collapsed by default */}
      <details className="group rounded-[var(--radius-card)] border border-border bg-surface">
        <summary className="flex cursor-pointer items-center gap-2 px-4 py-3 text-[13px] font-semibold text-ink">
          <Scale size={14} className="text-accent" />
          All 12 fields
          <span className="ml-auto text-[12px] font-normal text-muted group-open:hidden">Show</span>
          <span className="ml-auto hidden text-[12px] font-normal text-muted group-open:inline">Hide</span>
        </summary>
        <div className="overflow-x-auto border-t border-border">
          <table className="w-full min-w-[760px] border-collapse text-left text-[12.5px]">
            <thead>
              <tr className="border-b border-border bg-surface-sunken text-[11px] text-muted">
                <th className="px-3 py-2 font-medium">Field</th>
                {rows.map((r) => (
                  <th key={r.quote.id} className="px-3 py-2 font-semibold text-ink">{r.quote.id}</th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-border text-ink tabular-nums">
              {FIELD_ROWS.map(([label, cell]) => (
                <tr key={label}>
                  <th className="whitespace-nowrap px-3 py-2 font-medium text-muted">{label}</th>
                  {rows.map((r) => (
                    <td key={r.quote.id} className="max-w-[220px] px-3 py-2 align-top">{cell(r.quote, r)}</td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </details>

      {/* Inline field editor dialog */}
      {editingQuote && (
        <QuoteEditDialog
          quote={editingQuote}
          onClose={() => setEditingQuote(null)}
          onSave={(patch) => {
            onUpdateQuote(editingQuote.id, patch);
            setEditingQuote(null);
          }}
        />
      )}
    </div>
  );
}

function Missing({ label = 'Missing' }: { label?: string }) {
  return <span className="rounded-full bg-danger-soft px-1.5 py-0.5 text-[10.5px] font-medium text-danger">{label}</span>;
}

function Clamp({ text }: { text: string }) {
  return <span className="line-clamp-2" title={text}>{text}</span>;
}

type Row = ReturnType<typeof compareQuotes>[number];
const FIELD_ROWS: [string, (q: Quote, r: Row) => ReactNode][] = [
  ['Capacity', (q, r) => <span className={r.capacityMismatch ? 'font-semibold text-danger' : ''}>{q.capacityKwp} kWp</span>],
  ['Equipment', (q) => <Clamp text={q.equipment} />],
  ['CAPEX', (q) => (q.capexRm == null ? <Missing /> : fmtRm(q.capexRm))],
  ['Taxes', (q) => (q.taxesRm == null ? <Missing label="Unclear" /> : fmtRm(q.taxesRm))],
  ['O&M', (q) => (
    <span>
      {q.includedOmYears}y incl. · {q.annualOmAfterIncludedRm == null ? <Missing /> : `${fmtRm(q.annualOmAfterIncludedRm)}/yr`}
    </span>
  )],
  ['Warranty', (q) => <span>{q.workmanshipYears}y work · {q.performanceWarrantyYears == null ? <Missing /> : `${q.performanceWarrantyYears}y perf`}</span>],
  ['Payment', (q) => (q.paymentSchedule ? <Clamp text={q.paymentSchedule} /> : <Missing />)],
  ['Exclusions', (q) => (q.exclusions.length ? <Clamp text={q.exclusions.join('; ')} /> : <span className="text-muted">None</span>)],
  ['Yield', (q) => (q.estimatedYieldKwhPerYr == null ? <Missing /> : `${Math.round(q.estimatedYieldKwhPerYr / 1000).toLocaleString('en-MY')} MWh/yr`)],
  ['Contract', (q) => (q.contractDurationYears == null ? <Missing /> : `${q.contractDurationYears} yrs`)],
  ['Expiry', (q) => q.expiryDate ?? <Missing />],
  ['Model', (q, r) => (
    <span>
      {q.modelType}
      {q.modelType === 'PPA' && (
        <span className="text-muted"> · {q.ppaRateRmPerKwh != null ? `RM ${q.ppaRateRmPerKwh}/kWh` : 'rate missing'} · 10y {fmtRm(r.tenYearPpaObligationRm)}</span>
      )}
    </span>
  )],
  ['Source text', (q) => <Clamp text={q.excerpt} />],
];

function QuoteEditDialog({
  quote,
  onClose,
  onSave,
}: {
  quote: Quote;
  onClose: () => void;
  onSave: (patch: Partial<Quote>) => void;
}) {
  const [capacityKwp, setCapacityKwp] = useState(String(quote.capacityKwp));
  const [capexRm, setCapexRm] = useState(quote.capexRm == null ? '' : String(quote.capexRm));
  const [includedOmYears, setIncludedOmYears] = useState(String(quote.includedOmYears));
  const [annualOm, setAnnualOm] = useState(quote.annualOmAfterIncludedRm == null ? '' : String(quote.annualOmAfterIncludedRm));
  const [taxesRm, setTaxesRm] = useState(quote.taxesRm == null ? '' : String(quote.taxesRm));
  const [paymentSchedule, setPaymentSchedule] = useState(quote.paymentSchedule ?? '');
  const [perfWarranty, setPerfWarranty] = useState(quote.performanceWarrantyYears == null ? '' : String(quote.performanceWarrantyYears));

  const parseNumOrNull = (v: string): number | null => {
    const trimmed = v.trim();
    if (!trimmed) return null;
    const n = Number(trimmed);
    return Number.isFinite(n) && n >= 0 ? n : null;
  };

  const handleSave = () => {
    const nextCapex = parseNumOrNull(capexRm);
    const nextOm = parseNumOrNull(annualOm);
    const nextStatus: Quote['status'] =
      nextCapex == null || nextOm == null ? 'MISSING_SCOPE' : quote.status === 'MISSING_SCOPE' ? 'CONFIRMED_DEMO' : quote.status;
    onSave({
      capacityKwp: parseNumOrNull(capacityKwp) ?? quote.capacityKwp,
      capexRm: nextCapex,
      includedOmYears: parseNumOrNull(includedOmYears) ?? quote.includedOmYears,
      annualOmAfterIncludedRm: nextOm,
      taxesRm: parseNumOrNull(taxesRm),
      paymentSchedule: paymentSchedule.trim() || null,
      performanceWarrantyYears: parseNumOrNull(perfWarranty),
      status: nextStatus,
    });
  };

  return (
    <Dialog
      open
      onClose={onClose}
      size="md"
      title={`Edit extracted fields — ${quote.id}`}
      description="Blank fields remain null (unknown/missing) and are never silently defaulted to RM 0."
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>Cancel</Button>
          <Button variant="primary" onClick={handleSave}>Save quote fields</Button>
        </>
      }
    >
      <div className="space-y-3 text-xs">
        <div className="rounded-lg border border-border bg-surface-sunken p-2.5 text-muted">
          <strong className="text-ink">Original excerpt:</strong> {quote.excerpt}
        </div>
        <div className="grid gap-3 sm:grid-cols-2">
          <label className="block">
            <span className="font-medium text-ink">Capacity (kWp DC)</span>
            <input
              type="number"
              value={capacityKwp}
              onChange={(e) => setCapacityKwp(e.target.value)}
              className="mt-1 w-full rounded-lg border border-border-strong bg-surface px-2.5 py-1.5 text-sm text-ink"
            />
          </label>
          <label className="block">
            <span className="font-medium text-ink">CAPEX (RM)</span>
            <input
              type="number"
              placeholder="Leave blank if missing"
              value={capexRm}
              onChange={(e) => setCapexRm(e.target.value)}
              className="mt-1 w-full rounded-lg border border-border-strong bg-surface px-2.5 py-1.5 text-sm text-ink"
            />
          </label>
          <label className="block">
            <span className="font-medium text-ink">Included O&amp;M years</span>
            <input
              type="number"
              value={includedOmYears}
              onChange={(e) => setIncludedOmYears(e.target.value)}
              className="mt-1 w-full rounded-lg border border-border-strong bg-surface px-2.5 py-1.5 text-sm text-ink"
            />
          </label>
          <label className="block">
            <span className="font-medium text-ink">Annual O&amp;M after included period (RM/yr)</span>
            <input
              type="number"
              placeholder="Leave blank if missing"
              value={annualOm}
              onChange={(e) => setAnnualOm(e.target.value)}
              className="mt-1 w-full rounded-lg border border-border-strong bg-surface px-2.5 py-1.5 text-sm text-ink"
            />
          </label>
          <label className="block">
            <span className="font-medium text-ink">Taxes (RM)</span>
            <input
              type="number"
              placeholder="Leave blank if unspecified"
              value={taxesRm}
              onChange={(e) => setTaxesRm(e.target.value)}
              className="mt-1 w-full rounded-lg border border-border-strong bg-surface px-2.5 py-1.5 text-sm text-ink"
            />
          </label>
          <label className="block">
            <span className="font-medium text-ink">Performance warranty (years)</span>
            <input
              type="number"
              placeholder="Leave blank if missing"
              value={perfWarranty}
              onChange={(e) => setPerfWarranty(e.target.value)}
              className="mt-1 w-full rounded-lg border border-border-strong bg-surface px-2.5 py-1.5 text-sm text-ink"
            />
          </label>
        </div>
        <label className="block">
          <span className="font-medium text-ink">Payment schedule</span>
          <input
            type="text"
            placeholder="Leave blank if missing"
            value={paymentSchedule}
            onChange={(e) => setPaymentSchedule(e.target.value)}
            className="mt-1 w-full rounded-lg border border-border-strong bg-surface px-2.5 py-1.5 text-sm text-ink"
          />
        </label>
      </div>
    </Dialog>
  );
}
