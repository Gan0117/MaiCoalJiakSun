/**
 * Quotation Intelligence & 12-Field Normalised Comparison Panel (§6.08, FR-073, FR-074).
 * - 12-field normalised table for CAPEX / PPA / LEASE quotes
 * - Missing scope flagged (missing fields stay null, never silently 0 or ranked cheapest)
 * - Mock quote upload/extract with original excerpt & inline field editing
 * - Capacity/scope mismatch warning against active scenario target
 * - Explicit user-triggered P-QUOTE-B assumed-1%-O&M sensitivity toggle
 * - "Confirm Quote & Recalculate Draft" updates P02 draft only; approved snapshots stay immutable
 */
import { useMemo, useState } from 'react';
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
import { SimulationBanner } from '@/components/evidence/SimulationBanner';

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
  v == null ? 'Missing / N/A' : `RM ${Math.round(v).toLocaleString('en-MY')}`;

const fmtNum = (v: number | null | undefined, suffix = '') =>
  v == null ? 'Missing / N/A' : `${v.toLocaleString('en-MY')}${suffix}`;

export function QuoteComparisonPanel({
  projectId,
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
        `Selected ${quote.id} (${quote.provider}) for draft ${scenarioId} recalculation. Approved scenario snapshots remain immutable until explicitly reviewed.`,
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
      `Extracted ${newQuote.id} (${newQuote.capacityKwp} kWp) as an indicative draft quote. Review the capacity mismatch warning and original excerpt before confirming.`,
    );
  };

  const canMutate = canMutateProject(role);
  const canConfirm = canMutate;

  return (
    <div className="space-y-4">
      <SimulationBanner kind="demo">
        <strong>Quotation normalisation (FR-073, FR-074):</strong> Quotes are normalised on a 10-year nominal CAPEX + O&amp;M basis without silently monetising warranties or financing. Missing scope fields remain <strong>null</strong> and can never be ranked as the cheapest lifecycle option.
      </SimulationBanner>

      {/* Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border bg-surface p-4">
        <div>
          <h3 className="text-sm font-semibold text-ink">Normalised Quotation Comparison ({projectId})</h3>
          <p className="text-xs text-muted">
            Target scenario capacity: <strong className="text-ink">{targetCapacityKwp} kWp DC</strong> ·{' '}
            {lowestComparable ? (
              <span>
                Lowest comparable 10-yr CAPEX + O&amp;M:{' '}
                <strong className="text-success">
                  {lowestComparable.quote.id} ({fmtRm(lowestComparable.tenYearNominalCapexPlusOmRm)})
                </strong>
              </span>
            ) : (
              <span>No fully comparable CAPEX quotes available yet.</span>
            )}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Button
            size="sm"
            variant="secondary"
            icon={<FileUp size={14} />}
            disabled={!canMutate}
            onClick={handleMockUpload}
          >
            Upload / extract mock quote
          </Button>
          {quotes.some((q) => q.id === 'QUOTE-B') && (
            <Button
              size="sm"
              variant={showSensitivity ? 'primary' : 'secondary'}
              icon={<FlaskConical size={14} />}
              onClick={handleToggleSensitivity}
              disabled={loadingSens}
            >
              {showSensitivity ? 'Hide P-QUOTE-B 1% O&M sensitivity' : 'Model P-QUOTE-B (1% O&M sensitivity)'}
            </Button>
          )}
        </div>
      </div>

      {uploadNotice && (
        <div className="rounded-lg border border-info/40 bg-info-soft px-3.5 py-2.5 text-xs text-info" role="status">
          {uploadNotice}
        </div>
      )}

      {confirmMessage && (
        <div className="flex items-start gap-2 rounded-lg border border-success/40 bg-success-soft px-3.5 py-2.5 text-xs text-success" role="status">
          <CheckCircle2 size={15} className="mt-0.5 shrink-0" />
          <span>{confirmMessage}</span>
        </div>
      )}

      {/* Explicit P-QUOTE-B sensitivity panel (FR-074) */}
      {showSensitivity && quoteBSensitivity && (
        <div className="rounded-xl border border-warning/40 bg-warning-soft p-4 space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Sparkles size={15} className="text-warning" />
              <h4 className="text-xs font-semibold uppercase tracking-wide text-warning">
                Explicit User-Triggered Sensitivity: {quoteBSensitivity.scenarioId} ({quoteBSensitivity.quoteId})
              </h4>
            </div>
            <Badge tone="warning">Assumed {quoteBSensitivity.assumedAnnualOmPct}% CAPEX/yr O&amp;M ({fmtRm(quoteBSensitivity.assumedAnnualOmRm)}/yr)</Badge>
          </div>
          <p className="text-xs text-ink">{quoteBSensitivity.disclaimer}</p>
          <div className="grid gap-2 pt-1 sm:grid-cols-5">
            <div className="rounded-lg border border-border bg-surface p-2.5">
              <div className="text-[11px] text-muted">System CAPEX</div>
              <div className="text-sm font-semibold text-ink">{fmtRm(quoteBSensitivity.systemCapexRm)}</div>
            </div>
            <div className="rounded-lg border border-border bg-surface p-2.5">
              <div className="text-[11px] text-muted">Upfront equity</div>
              <div className="text-sm font-semibold text-ink">{fmtRm(quoteBSensitivity.upfrontRm)}</div>
            </div>
            <div className="rounded-lg border border-border bg-surface p-2.5">
              <div className="text-[11px] text-muted">Annual equity cashflow</div>
              <div className="text-sm font-semibold text-ink">{fmtRm(quoteBSensitivity.annualNetRm)}/yr</div>
            </div>
            <div className="rounded-lg border border-border bg-surface p-2.5">
              <div className="text-[11px] text-muted">10-yr / lifecycle NPV</div>
              <div className="text-sm font-semibold text-ink">{fmtRm(quoteBSensitivity.npvRm)}</div>
            </div>
            <div className="rounded-lg border border-border bg-surface p-2.5">
              <div className="text-[11px] text-muted">Simple payback / IRR</div>
              <div className="text-sm font-semibold text-ink">
                {quoteBSensitivity.paybackYears.toFixed(1)} yrs · {quoteBSensitivity.irRPercent.toFixed(1)}%
              </div>
            </div>
          </div>
        </div>
      )}

      {/* 12-field Normalised Comparison Table */}
      <div className="overflow-x-auto rounded-xl border border-border bg-surface">
        <table className="w-full min-w-[960px] border-collapse text-left text-xs">
          <thead>
            <tr className="border-b border-border bg-surface-sunken text-[11px] uppercase tracking-wide text-muted">
              <th className="px-3 py-2.5 font-semibold">Normalised Field (12)</th>
              {rows.map((row) => {
                const isLowest = lowestComparable?.quote.id === row.quote.id;
                const isSelected = selectedQuoteId === row.quote.id || row.quote.status === 'SELECTED_FOR_DRAFT';
                return (
                  <th key={row.quote.id} className="px-3 py-2.5 align-top font-semibold text-ink">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span>{row.quote.id}</span>
                      {row.quote.isDemoProvider && <Badge tone="sim">Fictional</Badge>}
                      {isLowest && <Badge tone="success">Lowest comparable</Badge>}
                      {!row.canRankCheapest && (
                        <Badge tone="danger" icon={<AlertTriangle size={10} />}>
                          Not comparable
                        </Badge>
                      )}
                      {isSelected && <Badge tone="accent">Selected for draft</Badge>}
                    </div>
                    <div className="mt-1 font-normal normal-case text-muted">{row.quote.provider}</div>
                    <div className="mt-1.5 flex items-center gap-1.5">
                      <EvidenceBadge
                        compact
                        evidence={{
                          quality: row.quote.evidence.quality,
                          origin: row.quote.evidence.origin,
                          sourceLabel: row.quote.evidence.sourceLabel,
                          date: row.quote.evidence.observedAt,
                          limitations: row.quote.evidence.limitations,
                        }}
                      />
                      <Badge tone={row.quote.status === 'MISSING_SCOPE' ? 'danger' : row.quote.status === 'SELECTED_FOR_DRAFT' ? 'accent' : 'neutral'}>
                        {row.quote.status}
                      </Badge>
                    </div>
                  </th>
                );
              })}
            </tr>
          </thead>
          <tbody className="divide-y divide-border text-ink">
            <tr>
              <th className="bg-surface-sunken/50 px-3 py-2 font-medium text-muted">1. Capacity (kWp DC)</th>
              {rows.map((r) => (
                <td key={r.quote.id} className="px-3 py-2">
                  <span className="font-medium">{r.quote.capacityKwp} kWp</span>
                  {r.capacityMismatch && (
                    <div className="mt-0.5 text-[11px] font-medium text-danger">
                      Mismatch ({r.capacityDeltaKwp > 0 ? '+' : ''}
                      {r.capacityDeltaKwp} kWp vs target {targetCapacityKwp} kWp)
                    </div>
                  )}
                </td>
              ))}
            </tr>
            <tr>
              <th className="bg-surface-sunken/50 px-3 py-2 font-medium text-muted">2. Equipment specification</th>
              {rows.map((r) => (
                <td key={r.quote.id} className="px-3 py-2">{r.quote.equipment}</td>
              ))}
            </tr>
            <tr>
              <th className="bg-surface-sunken/50 px-3 py-2 font-medium text-muted">3. Price / CAPEX (RM)</th>
              {rows.map((r) => (
                <td key={r.quote.id} className="px-3 py-2">
                  <div className="font-semibold">{fmtRm(r.quote.capexRm)}</div>
                  {r.normalisedCapexPerKwpRm != null && (
                    <div className="text-[11px] text-muted">RM {r.normalisedCapexPerKwpRm.toLocaleString('en-MY')}/kWp</div>
                  )}
                </td>
              ))}
            </tr>
            <tr>
              <th className="bg-surface-sunken/50 px-3 py-2 font-medium text-muted">4. Taxes (SST / duties)</th>
              {rows.map((r) => (
                <td key={r.quote.id} className="px-3 py-2">
                  {r.quote.taxesRm == null ? (
                    <span className="font-medium text-warning">Missing / unspecified</span>
                  ) : (
                    fmtRm(r.quote.taxesRm)
                  )}
                </td>
              ))}
            </tr>
            <tr>
              <th className="bg-surface-sunken/50 px-3 py-2 font-medium text-muted">5. Maintenance (O&amp;M)</th>
              {rows.map((r) => (
                <td key={r.quote.id} className="px-3 py-2">
                  <div>{r.quote.includedOmYears} yr(s) included</div>
                  {r.quote.annualOmAfterIncludedRm == null ? (
                    <div className="font-medium text-danger">Annual O&amp;M missing (cannot assume RM 0)</div>
                  ) : (
                    <div className="text-muted">{fmtRm(r.quote.annualOmAfterIncludedRm)}/yr thereafter</div>
                  )}
                </td>
              ))}
            </tr>
            <tr>
              <th className="bg-surface-sunken/50 px-3 py-2 font-medium text-muted">6. Warranties</th>
              {rows.map((r) => (
                <td key={r.quote.id} className="px-3 py-2">
                  <div>Workmanship: {r.quote.workmanshipYears} yrs</div>
                  <div className={r.quote.performanceWarrantyYears == null ? 'text-warning' : 'text-muted'}>
                    Performance: {r.quote.performanceWarrantyYears == null ? 'Missing' : `${r.quote.performanceWarrantyYears} yrs`}
                  </div>
                </td>
              ))}
            </tr>
            <tr>
              <th className="bg-surface-sunken/50 px-3 py-2 font-medium text-muted">7. Payment schedule</th>
              {rows.map((r) => (
                <td key={r.quote.id} className="px-3 py-2">
                  {r.quote.paymentSchedule ?? <span className="text-warning">Missing / unspecified</span>}
                </td>
              ))}
            </tr>
            <tr>
              <th className="bg-surface-sunken/50 px-3 py-2 font-medium text-muted">8. Exclusions</th>
              {rows.map((r) => (
                <td key={r.quote.id} className="px-3 py-2">
                  {r.quote.exclusions.length === 0 ? (
                    <span className="text-muted">None listed</span>
                  ) : (
                    <ul className="list-disc space-y-0.5 pl-4">
                      {r.quote.exclusions.map((ex, i) => (
                        <li key={i}>{ex}</li>
                      ))}
                    </ul>
                  )}
                </td>
              ))}
            </tr>
            <tr>
              <th className="bg-surface-sunken/50 px-3 py-2 font-medium text-muted">9. Estimated yield (kWh/yr)</th>
              {rows.map((r) => (
                <td key={r.quote.id} className="px-3 py-2">{fmtNum(r.quote.estimatedYieldKwhPerYr, ' kWh/yr')}</td>
              ))}
            </tr>
            <tr>
              <th className="bg-surface-sunken/50 px-3 py-2 font-medium text-muted">10. Contract duration</th>
              {rows.map((r) => (
                <td key={r.quote.id} className="px-3 py-2">
                  {r.quote.contractDurationYears == null ? 'Missing' : `${r.quote.contractDurationYears} years`}
                </td>
              ))}
            </tr>
            <tr>
              <th className="bg-surface-sunken/50 px-3 py-2 font-medium text-muted">11. Quote expiry</th>
              {rows.map((r) => (
                <td key={r.quote.id} className="px-3 py-2">{r.quote.expiryDate ?? <span className="text-warning">Missing</span>}</td>
              ))}
            </tr>
            <tr>
              <th className="bg-surface-sunken/50 px-3 py-2 font-medium text-muted">12. Commercial model / PPA</th>
              {rows.map((r) => (
                <td key={r.quote.id} className="px-3 py-2">
                  <Badge tone="neutral">{r.quote.modelType}</Badge>
                  {r.quote.modelType === 'PPA' && (
                    <div className="mt-1 text-[11px] text-muted">
                      Rate: {r.quote.ppaRateRmPerKwh != null ? `RM ${r.quote.ppaRateRmPerKwh}/kWh` : 'Missing'} ·
                      10-yr obligation: {fmtRm(r.tenYearPpaObligationRm)}
                    </div>
                  )}
                </td>
              ))}
            </tr>
            {/* Normalised Total Row */}
            <tr className="bg-surface-sunken/70 font-semibold">
              <th className="px-3 py-2.5 text-ink">
                <div className="flex items-center gap-1.5">
                  <Scale size={14} className="text-accent-strong" />
                  10-Yr Normalised CAPEX + O&amp;M
                </div>
              </th>
              {rows.map((r) => (
                <td key={r.quote.id} className="px-3 py-2.5">
                  {r.tenYearNominalCapexPlusOmRm != null ? (
                    <span className={lowestComparable?.quote.id === r.quote.id ? 'text-success' : 'text-ink'}>
                      {fmtRm(r.tenYearNominalCapexPlusOmRm)}
                    </span>
                  ) : (
                    <span className="text-danger">Not comparable (missing O&amp;M scope)</span>
                  )}
                </td>
              ))}
            </tr>
            {/* Original Excerpt & Warnings */}
            <tr>
              <th className="bg-surface-sunken/50 px-3 py-2 font-medium text-muted">Original excerpt &amp; flags</th>
              {rows.map((r) => (
                <td key={r.quote.id} className="px-3 py-2 align-top space-y-1.5">
                  <p className="rounded-md bg-surface-sunken p-2 text-[11px] text-muted">{r.quote.excerpt}</p>
                  {r.warnings.map((w, idx) => (
                    <div key={idx} className="flex items-start gap-1 text-[11px] text-warning">
                      <AlertTriangle size={12} className="mt-0.5 shrink-0" />
                      <span>{w}</span>
                    </div>
                  ))}
                </td>
              ))}
            </tr>
            {/* Actions */}
            <tr>
              <th className="bg-surface-sunken/50 px-3 py-2.5 font-medium text-muted">Actions</th>
              {rows.map((r) => (
                <td key={r.quote.id} className="px-3 py-2.5">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <Button
                      size="sm"
                      variant="secondary"
                      icon={<Edit3 size={12} />}
                      disabled={!canMutate}
                      onClick={() => setEditingQuote(r.quote)}
                    >
                      Edit fields
                    </Button>
                    <Button
                      size="sm"
                      variant={selectedQuoteId === r.quote.id ? 'primary' : 'secondary'}
                      disabled={!canConfirm || !r.comparable || confirmingId === r.quote.id}
                      onClick={() => handleConfirm(r.quote)}
                      title={
                        !r.comparable
                          ? 'Resolve missing scope or capacity mismatch before confirming for draft recalculation.'
                          : 'Updates P02 draft economics only; approved snapshots stay immutable.'
                      }
                    >
                      {confirmingId === r.quote.id
                        ? 'Recalculating…'
                        : 'Confirm Quote & Recalculate Draft'}
                    </Button>
                  </div>
                </td>
              ))}
            </tr>
          </tbody>
        </table>
      </div>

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
