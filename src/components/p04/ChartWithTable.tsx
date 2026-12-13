/**
 * Accessible SVG chart paired with a structured data table (§5.2, NFR-004, NFR-034).
 * Supports multi-series grouped bars or lines, explicit units, null-safe handling,
 * and print-friendly layout.
 */
import { InfoTip } from '@/components/ui/InfoTip';
import { useState } from 'react';
import { BarChart3, Table2 } from 'lucide-react';
import { cn } from '@/components/ui/cn';

export interface ChartSeries {
  id: string;
  label: string;
  color: string;
  values: (number | null)[];
  dashed?: boolean;
}

export interface ChartWithTableProps {
  title: string;
  subtitle?: string;
  unit: string;
  categories: string[];
  series: ChartSeries[];
  kind?: 'bar' | 'line';
  height?: number;
  className?: string;
  emptyMessage?: string;
}

const FMT = new Intl.NumberFormat('en-MY', { maximumFractionDigits: 2 });

export function ChartWithTable({
  title,
  subtitle,
  unit,
  categories,
  series,
  kind = 'bar',
  height = 240,
  className,
  emptyMessage = 'No data available for this period.',
}: ChartWithTableProps) {
  const [showTable, setShowTable] = useState(true);

  const allValues = series.flatMap((s) => s.values).filter((v): v is number => v != null && Number.isFinite(v));
  const maxVal = allValues.length > 0 ? Math.max(...allValues, 0) : 0;
  const minVal = allValues.length > 0 ? Math.min(...allValues, 0) : 0;
  const range = Math.max(maxVal - minVal, 1);

  const width = 640;
  const padL = 58;
  const padR = 16;
  const padT = 16;
  const padB = 34;
  const plotW = width - padL - padR;
  const plotH = height - padT - padB;
  const yOf = (v: number) => padT + plotH - ((v - minVal) / range) * plotH;
  const zeroY = yOf(0);

  return (
    <div className={cn('rounded-xl border border-border bg-surface p-4', className)}>
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <h3 className="flex items-center gap-1.5 text-sm font-semibold text-ink">
            {title}
            {subtitle && <InfoTip>{subtitle}</InfoTip>}
          </h3>
        </div>
        <button
          type="button"
          onClick={() => setShowTable((v) => !v)}
          className="inline-flex items-center gap-1.5 rounded-md border border-border px-2.5 py-1 text-xs font-medium text-ink hover:bg-surface-sunken print:hidden"
          aria-expanded={showTable}
        >
          {showTable ? <BarChart3 size={13} /> : <Table2 size={13} />}
          {showTable ? 'Hide data table' : 'Show data table'}
        </button>
      </div>

      {/* Legend */}
      <div className="mt-2.5 flex flex-wrap items-center gap-4 text-xs text-muted">
        {series.map((s) => (
          <span key={s.id} className="inline-flex items-center gap-1.5">
            <span
              className="inline-block h-2.5 w-2.5 rounded-sm"
              style={{ backgroundColor: s.color }}
              aria-hidden="true"
            />
            <span>{s.label}</span>
          </span>
        ))}
        <span className="ml-auto text-[11px] text-muted">Unit: {unit}</span>
      </div>

      {categories.length === 0 || allValues.length === 0 ? (
        <div className="mt-4 rounded-lg border border-dashed border-border py-8 text-center text-xs text-muted">
          {emptyMessage}
        </div>
      ) : (
        <div className="mt-3 overflow-x-auto">
          <svg
            viewBox={`0 0 ${width} ${height}`}
            role="img"
            aria-label={`${title} (${unit})`}
            className="h-auto w-full min-w-[420px]"
          >
            {/* Horizontal grid lines */}
            {[0, 0.25, 0.5, 0.75, 1].map((frac) => {
              const val = minVal + frac * range;
              const y = yOf(val);
              return (
                <g key={frac}>
                  <line x1={padL} y1={y} x2={width - padR} y2={y} stroke="#e5e7eb" strokeWidth="1" />
                  <text x={padL - 6} y={y + 3} textAnchor="end" fontSize="10" fill="#6b7280">
                    {FMT.format(Math.round(val))}
                  </text>
                </g>
              );
            })}

            {/* Zero baseline */}
            <line x1={padL} y1={zeroY} x2={width - padR} y2={zeroY} stroke="#9ca3af" strokeWidth="1" />

            {kind === 'bar' ? (
              categories.map((cat, ci) => {
                const groupW = plotW / categories.length;
                const barAreaW = groupW * 0.72;
                const barW = Math.max(4, barAreaW / Math.max(series.length, 1) - 2);
                const startX = padL + ci * groupW + (groupW - barAreaW) / 2;
                return (
                  <g key={cat}>
                    {series.map((s, si) => {
                      const val = s.values[ci];
                      if (val == null) return null;
                      const x = startX + si * (barW + 2);
                      const y = val >= 0 ? yOf(val) : zeroY;
                      const h = Math.max(1, Math.abs(yOf(val) - zeroY));
                      return (
                        <rect key={s.id} x={x} y={y} width={barW} height={h} rx={2} fill={s.color}>
                          <title>{`${cat} — ${s.label}: ${FMT.format(val)} ${unit}`}</title>
                        </rect>
                      );
                    })}
                    <text
                      x={padL + ci * groupW + groupW / 2}
                      y={height - 10}
                      textAnchor="middle"
                      fontSize="10"
                      fill="#4b5563"
                    >
                      {cat}
                    </text>
                  </g>
                );
              })
            ) : (
              <>
                {series.map((s) => {
                  const pts: string[] = [];
                  s.values.forEach((val, ci) => {
                    if (val == null) return;
                    const x = padL + ((ci + 0.5) / categories.length) * plotW;
                    pts.push(`${x},${yOf(val)}`);
                  });
                  return (
                    <g key={s.id}>
                      {pts.length > 1 && (
                        <polyline
                          fill="none"
                          stroke={s.color}
                          strokeWidth="2"
                          strokeDasharray={s.dashed ? '5 4' : undefined}
                          points={pts.join(' ')}
                        />
                      )}
                      {s.values.map((val, ci) => {
                        if (val == null) return null;
                        const x = padL + ((ci + 0.5) / categories.length) * plotW;
                        return (
                          <circle key={`${s.id}-${ci}`} cx={x} cy={yOf(val)} r={3.5} fill={s.color}>
                            <title>{`${categories[ci]} — ${s.label}: ${FMT.format(val)} ${unit}`}</title>
                          </circle>
                        );
                      })}
                    </g>
                  );
                })}
                {categories.map((cat, ci) => (
                  <text
                    key={cat}
                    x={padL + ((ci + 0.5) / categories.length) * plotW}
                    y={height - 10}
                    textAnchor="middle"
                    fontSize="10"
                    fill="#4b5563"
                  >
                    {cat}
                  </text>
                ))}
              </>
            )}
          </svg>
        </div>
      )}

      {/* Paired accessible data table (always rendered in print) */}
      <div className={cn('mt-3 overflow-x-auto', !showTable && 'hidden print:block')}>
        <table className="w-full border-collapse text-left text-xs">
          <thead>
            <tr className="border-b border-border text-muted">
              <th className="py-1.5 pr-3 font-medium">Period / Category</th>
              {series.map((s) => (
                <th key={s.id} className="px-2 py-1.5 text-right font-medium">
                  {s.label} ({unit})
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {categories.map((cat, ci) => (
              <tr key={cat} className="border-b border-border/60 last:border-b-0">
                <td className="py-1.5 pr-3 font-medium text-ink">{cat}</td>
                {series.map((s) => {
                  const val = s.values[ci];
                  return (
                    <td key={s.id} className="px-2 py-1.5 text-right tabular-nums text-ink">
                      {val == null ? 'N/A' : FMT.format(val)}
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
