/**
 * Monthly production vs usage (grouped bars). Production = assumed specific
 * yield × design size; usage = synthetic annual demand spread by days.
 * Two series: legend + hover tooltip; table view for exact values (the
 * orange series sits below 3:1 contrast on white, so a table is provided).
 */
import { useLayoutEffect, useRef, useState } from 'react';
import { Table2, BarChart3 } from 'lucide-react';
import type { MonthlyEnergy } from '../data/siteDesign';

const SERIES = [
  { key: 'productionKwh' as const, label: 'Production', color: '#257de0' },
  { key: 'usageKwh' as const, label: 'Usage', color: '#f47230' },
];

const W = 300;
const H = 150;
const PAD = { l: 34, r: 4, t: 8, b: 20 };

function fmt(v: number): string {
  if (v >= 1e6) return `${(v / 1e6).toFixed(1)}M`;
  if (v >= 1e3) return `${Math.round(v / 1e3)}k`;
  return String(Math.round(v));
}

function niceMax(v: number): number {
  if (v <= 0) return 1;
  const p = 10 ** Math.floor(Math.log10(v));
  return Math.ceil(v / p / 2) * 2 * p;
}

export function MonthlyEnergyChart({ data }: { data: MonthlyEnergy[] }) {
  const [table, setTable] = useState(false);
  const [hover, setHover] = useState<number | null>(null);
  const wrapRef = useRef<HTMLDivElement>(null);
  const tipRef = useRef<HTMLDivElement>(null);
  const [tipLeft, setTipLeft] = useState(0);
  const max = niceMax(Math.max(...data.flatMap((d) => [d.productionKwh, d.usageKwh])));
  const iw = W - PAD.l - PAD.r;
  const ih = H - PAD.t - PAD.b;
  const gw = iw / data.length;
  const bw = Math.max(3, Math.min(9, (gw - 6) / 2));
  // Keep the tooltip inside the chart: beside the hovered month, clamped to the edges.
  useLayoutEffect(() => {
    if (hover == null || !wrapRef.current || !tipRef.current) return;
    const cw = wrapRef.current.clientWidth;
    const tw = tipRef.current.offsetWidth;
    const k = cw / W;
    const right = (PAD.l + (hover + 1) * gw) * k + 4;
    const left = (PAD.l + hover * gw) * k - tw - 4;
    const want = right + tw <= cw ? right : left >= 0 ? left : (PAD.l + (hover + 0.5) * gw) * k - tw / 2;
    setTipLeft(Math.max(0, Math.min(cw - tw, want)));
  }, [hover, gw]);
  const y = (v: number) => PAD.t + ih - (v / max) * ih;
  const ticks = [0, max / 2, max];

  return (
    <figure className="mt-2">
      <div className="flex items-center justify-between gap-2">
        <figcaption className="text-[12px] font-medium text-ink">Monthly production vs usage (kWh)</figcaption>
        <button
          type="button"
          onClick={() => setTable((v) => !v)}
          className="inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 text-[11px] text-muted hover:bg-surface-sunken hover:text-ink"
          aria-pressed={table}
        >
          {table ? <BarChart3 size={12} /> : <Table2 size={12} />} {table ? 'Chart' : 'Table'}
        </button>
      </div>
      <div className="mt-1 flex gap-3 text-[11px] text-muted" aria-hidden={table}>
        {SERIES.map((s) => (
          <span key={s.key} className="inline-flex items-center gap-1">
            <span className="h-2 w-2 rounded-[2px]" style={{ background: s.color }} /> {s.label}
          </span>
        ))}
      </div>
      {table ? (
        <table className="mt-1 w-full text-[11.5px]">
          <thead>
            <tr className="text-left text-subtle">
              <th className="py-0.5 font-medium">Month</th>
              <th className="py-0.5 text-right font-medium">Production</th>
              <th className="py-0.5 text-right font-medium">Usage</th>
            </tr>
          </thead>
          <tbody>
            {data.map((d) => (
              <tr key={d.month} className="border-t border-border">
                <td className="py-0.5 text-muted">{d.month}</td>
                <td className="py-0.5 text-right tabular-nums text-ink">{Math.round(d.productionKwh).toLocaleString()}</td>
                <td className="py-0.5 text-right tabular-nums text-ink">{Math.round(d.usageKwh).toLocaleString()}</td>
              </tr>
            ))}
          </tbody>
        </table>
      ) : (
        <div ref={wrapRef} className="relative">
          <svg viewBox={`0 0 ${W} ${H}`} className="mt-1 w-full" role="img" aria-label="Monthly production and usage in kWh; use Table for exact values" onMouseLeave={() => setHover(null)}>
            {ticks.map((t) => (
              <g key={t}>
                <line x1={PAD.l} x2={W - PAD.r} y1={y(t)} y2={y(t)} stroke="#e6ebe8" strokeWidth={1} />
                <text x={PAD.l - 4} y={y(t)} dy="0.32em" textAnchor="end" fontSize={9} fill="#6b7570">
                  {fmt(t)}
                </text>
              </g>
            ))}
            {data.map((d, i) => {
              const gx = PAD.l + i * gw;
              const x0 = gx + (gw - (bw * 2 + 2)) / 2;
              return (
                <g key={d.month}>
                  {hover === i && <rect x={gx} y={PAD.t} width={gw} height={ih} fill="#f1f4f2" />}
                  {SERIES.map((s, k) => {
                    const v = d[s.key];
                    const top = y(v);
                    const h = Math.max(0, PAD.t + ih - top);
                    const r = Math.min(4, bw / 2, h);
                    const x = x0 + k * (bw + 2);
                    // Rounded data end at the top, square at the baseline.
                    const path = h <= 0 ? '' : `M${x},${PAD.t + ih} V${top + r} Q${x},${top} ${x + r},${top} H${x + bw - r} Q${x + bw},${top} ${x + bw},${top + r} V${PAD.t + ih} Z`;
                    return <path key={s.key} d={path} fill={s.color} />;
                  })}
                  <text x={gx + gw / 2} y={H - 6} textAnchor="middle" fontSize={9} fill="#6b7570">
                    {d.month[0]}
                  </text>
                  <rect x={gx} y={0} width={gw} height={H} fill="transparent" onMouseEnter={() => setHover(i)} onFocus={() => setHover(i)} />
                </g>
              );
            })}
          </svg>
          {hover != null && (
            <div
              role="tooltip"
              className="pointer-events-none absolute top-0 z-10 whitespace-nowrap rounded-md border border-border bg-surface px-2 py-1 text-[11px] shadow-pop"
              ref={tipRef}
              style={{ left: tipLeft }}
            >
              <div className="font-medium text-ink">{data[hover].month}</div>
              {SERIES.map((s) => (
                <div key={s.key} className="flex items-center gap-1.5 text-muted">
                  <span className="h-2 w-2 rounded-[2px]" style={{ background: s.color }} />
                  {s.label} <span className="ml-auto tabular-nums text-ink">{Math.round(data[hover][s.key]).toLocaleString()}</span>
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </figure>
  );
}
