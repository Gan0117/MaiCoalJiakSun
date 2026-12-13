import { InfoTip } from '@/components/ui/InfoTip';
import { useState } from 'react';
import type { FinanceAssumptions, FinanceResult } from '@/domain/finance/calculations';
import { Badge } from '@/components/ui/Badge';
import { useFormat } from '@/i18n';
import { financeRecords } from './financeData';

export function FinanceForecast({
  finance,
  assumptions,
}: {
  finance: FinanceResult;
  assumptions: FinanceAssumptions;
}) {
  const f = useFormat();
  const rows = financeRecords(finance);
  const [selectedYear, setSelectedYear] = useState(1);

  const selectedRow = rows.find((r) => r.year === selectedYear) ?? rows[1] ?? rows[0];
  const values = rows.map((r) => r.cumulativeRm).filter((v): v is number => v !== null && Number.isFinite(v));
  const allZero = values.length > 0 && values.every((v) => v === 0);

  const width = 680;
  const height = 220;
  const padX = 44;
  const padY = 20;
  const minVal = values.length > 0 ? Math.min(0, ...values) : -1;
  const maxVal = values.length > 0 ? Math.max(0, ...values) : 1;
  const span = maxVal - minVal || 1;
  const zeroY = padY + ((maxVal - 0) / span) * (height - padY * 2);

  const points = rows.map((row, idx) => {
    const x = padX + (idx / Math.max(1, rows.length - 1)) * (width - padX * 2);
    const val = row.cumulativeRm;
    const y = val === null ? null : padY + ((maxVal - val) / span) * (height - padY * 2);
    return { year: row.year, x, y, val };
  });

  const pathD = points
    .reduce<string[]>((acc, pt, i) => {
      if (pt.y === null) return acc;
      const prevKnown = i > 0 && points[i - 1]?.y !== null;
      acc.push(`${prevKnown ? 'L' : 'M'} ${pt.x.toFixed(1)} ${pt.y.toFixed(1)}`);
      return acc;
    }, [])
    .join(' ');

  const milestones: { year: number; label: string }[] = [];
  if (finance.financingModel === 'LOAN' && assumptions.loanMonths > 0) {
    const endYr = Math.ceil(assumptions.loanMonths / 12);
    if (endYr <= assumptions.horizonYears) milestones.push({ year: endYr, label: 'Loan term completes' });
  }
  if (assumptions.replacementYear && assumptions.replacementYear <= assumptions.horizonYears && finance.financingModel !== 'PROCUREMENT') {
    milestones.push({ year: assumptions.replacementYear, label: 'Inverter replacement assumed' });
  }
  if (assumptions.atapTermYears && assumptions.atapTermYears <= assumptions.horizonYears && (finance.financingModel === 'CASH' || finance.financingModel === 'LOAN')) {
    milestones.push({ year: assumptions.atapTermYears, label: 'ATAP export credit term ends' });
  }
  if (finance.financingModel === 'PPA' && assumptions.ppaTermYears <= assumptions.horizonYears) {
    milestones.push({ year: assumptions.ppaTermYears, label: 'PPA contract term ends' });
  }

  return (
    <div className="space-y-4">
      <div className="rounded-lg border border-border bg-surface p-3.5">
        <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="flex items-center gap-1.5 text-[13.5px] font-semibold text-ink">
              Cumulative cashflow (Year 0–{assumptions.horizonYears})
              <InfoTip>Below the zero line is net outlay; above it is net surplus.</InfoTip>
            </h3>
          </div>
          {allZero && <Badge tone="neutral">Zero-investment baseline</Badge>}
        </div>

        {values.length === 0 ? (
          <p className="py-8 text-center text-xs text-muted">Needs capital and tariff inputs</p>
        ) : (
          <div className="w-full overflow-x-auto">
            <svg viewBox={`0 0 ${width} ${height}`} className="h-52 w-full min-w-[480px]" role="img" aria-label="Cumulative cashflow chart">
              <line x1={padX} y1={zeroY} x2={width - padX} y2={zeroY} stroke="var(--color-border-strong)" strokeDasharray="4 4" />
              <text x={4} y={zeroY + 4} className="fill-[var(--color-muted)] text-[10px]">
                RM0
              </text>
              {pathD && <path d={pathD} fill="none" stroke="var(--color-accent)" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" />}
              {points.map((pt) =>
                pt.y !== null ? (
                  <circle
                    key={pt.year}
                    cx={pt.x}
                    cy={pt.y}
                    r={pt.year === selectedYear ? 5 : 2.8}
                    className={pt.year === selectedYear ? 'fill-[var(--color-ink)] cursor-pointer' : 'fill-[var(--color-accent)] cursor-pointer'}
                    onClick={() => setSelectedYear(pt.year)}
                  >
                    <title>{`Year ${pt.year}: ${f.rm(pt.val, 0)}`}</title>
                  </circle>
                ) : null,
              )}
            </svg>
          </div>
        )}

        <div className="mt-3 flex flex-wrap items-center justify-between gap-3 border-t border-border pt-3">
          <label className="flex items-center gap-2 text-xs text-muted">
            Inspect Year:
            <input
              type="range"
              min={0}
              max={rows.length - 1}
              value={selectedYear}
              onChange={(e) => setSelectedYear(Number(e.target.value))}
              className="accent-[var(--color-accent)]"
            />
            <span className="tabular-nums font-semibold text-ink">Year {selectedYear}</span>
          </label>
          <div className="flex flex-wrap gap-3 text-xs">
            <span>
              Annual cashflow: <strong className="tabular-nums text-ink">{f.rm(selectedRow?.annualCashflowRm, 0)}</strong>
            </span>
            <span>
              Cumulative: <strong className="tabular-nums text-ink">{f.rm(selectedRow?.cumulativeRm, 0)}</strong>
            </span>
            <span>
              Delivered solar: <strong className="tabular-nums text-ink">{f.kwh(selectedRow?.deliveredGenerationKwh)}</strong>
            </span>
          </div>
        </div>
      </div>

      {milestones.length > 0 && (
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-xs font-medium text-muted">Model milestones:</span>
          {milestones.map((m) => (
            <Badge key={`${m.year}-${m.label}`} tone="info">
              Year {m.year}: {m.label}
            </Badge>
          ))}
        </div>
      )}
    </div>
  );
}
