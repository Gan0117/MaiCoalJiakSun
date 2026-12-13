/**
 * Funding Sources & Public Reference Directory (§6.08, FR-072).
 * - Filterable by funding category and source type
 * - Clearly distinguishes verified public references (with source dates & URLs)
 *   from fictional demo lenders (Demo Bank A — fictional)
 */
import { useMemo, useState } from 'react';
import { Building2, ExternalLink, Filter, Landmark } from 'lucide-react';
import type { FundingSourceRecord } from '@/contracts/p04';
import { Badge } from '@/components/ui/Badge';
import { SimulationBanner } from '@/components/evidence/SimulationBanner';
import { EmptyState } from '@/components/feedback/States';

export interface FundingSourcesPanelProps {
  sources: FundingSourceRecord[];
}

type CategoryFilter = 'ALL' | FundingSourceRecord['category'];
type KindFilter = 'ALL' | 'PUBLIC_REF' | 'DEMO';

export function FundingSourcesPanel({ sources }: FundingSourcesPanelProps) {
  const [category, setCategory] = useState<CategoryFilter>('ALL');
  const [kind, setKind] = useState<KindFilter>('ALL');

  const filtered = useMemo(() => {
    return sources.filter((s) => {
      if (category !== 'ALL' && s.category !== category) return false;
      if (kind === 'PUBLIC_REF' && s.isDemo) return false;
      if (kind === 'DEMO' && !s.isDemo) return false;
      return true;
    });
  }, [sources, category, kind]);

  return (
    <div className="space-y-4">
      <SimulationBanner kind="demo">
        <strong>Source separation (FR-072):</strong> Verified public programme references (such as MGTC GITA) are strictly separated from fictional demo lenders (e.g. <em>Demo Bank A (fictional)</em>). No bank partnership, endorsement, or tax eligibility is implied.
      </SimulationBanner>

      {/* Filter bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border bg-surface p-3.5">
        <div className="flex items-center gap-2 text-xs font-semibold text-ink">
          <Filter size={14} className="text-muted" />
          <span>Filter funding directory</span>
        </div>
        <div className="flex flex-wrap items-center gap-2 text-xs">
          <label className="flex items-center gap-1.5 text-muted">
            <span>Category:</span>
            <select
              aria-label="Filter funding category"
              value={category}
              onChange={(e) => setCategory(e.target.value as CategoryFilter)}
              className="rounded-md border border-border-strong bg-surface px-2 py-1 text-xs text-ink"
            >
              <option value="ALL">All categories</option>
              <option value="LOAN">Loan</option>
              <option value="PPA">PPA</option>
              <option value="LEASE">Lease</option>
              <option value="TAX_INCENTIVE">Tax incentive</option>
              <option value="GREEN_FINANCE">Green finance</option>
            </select>
          </label>
          <label className="flex items-center gap-1.5 text-muted">
            <span>Source type:</span>
            <select
              aria-label="Filter source type"
              value={kind}
              onChange={(e) => setKind(e.target.value as KindFilter)}
              className="rounded-md border border-border-strong bg-surface px-2 py-1 text-xs text-ink"
            >
              <option value="ALL">All sources</option>
              <option value="PUBLIC_REF">Verified public references</option>
              <option value="DEMO">Fictional demo lenders</option>
            </select>
          </label>
        </div>
      </div>

      {filtered.length === 0 ? (
        <EmptyState
          title="No funding sources match these filters"
          body="Clear the category or source-type filter to view all public references and fictional demo lenders."
        />
      ) : (
        <div className="grid gap-3 md:grid-cols-2 lg:grid-cols-3">
          {filtered.map((src) => (
            <article
              key={src.id}
              className="flex flex-col justify-between rounded-xl border border-border bg-surface p-4"
            >
              <div className="space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-1.5">
                  <Badge tone={src.isDemo ? 'sim' : 'success'}>
                    {src.isDemo ? 'Fictional demo lender' : 'Verified public reference'}
                  </Badge>
                  <Badge tone="neutral">{src.category.replace('_', ' ')}</Badge>
                </div>

                <div className="flex items-start gap-2 pt-1">
                  {src.isDemo ? (
                    <Building2 size={16} className="mt-0.5 shrink-0 text-sim" />
                  ) : (
                    <Landmark size={16} className="mt-0.5 shrink-0 text-success" />
                  )}
                  <div>
                    <h4 className="text-sm font-semibold text-ink">{src.name}</h4>
                    <p className="text-xs text-muted">{src.institution}</p>
                  </div>
                </div>

                <p className="text-xs leading-relaxed text-ink">{src.summary}</p>
              </div>

              <div className="mt-4 space-y-1.5 border-t border-border pt-3 text-[11px] text-muted">
                <div>
                  <strong>Source:</strong> {src.sourceLabel} · <span>As of {src.updatedAt}</span>
                </div>
                <div className="text-warning">{src.disclaimer}</div>
                {src.sourceUrl && (
                  <a
                    href={src.sourceUrl}
                    target="_blank"
                    rel="noreferrer noopener"
                    className="inline-flex items-center gap-1 font-medium text-accent-strong underline"
                  >
                    Open official reference <ExternalLink size={11} />
                  </a>
                )}
              </div>
            </article>
          ))}
        </div>
      )}
    </div>
  );
}
