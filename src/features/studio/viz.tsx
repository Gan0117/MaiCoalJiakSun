/**
 * Small accessible SVG visuals for the Studio: progress ring, stacked status
 * bar, cash-flow bars, delta badge and a dot-and-rail status timeline.
 * Colour is always paired with text (NFR: never colour alone).
 */
import type { ReactNode } from 'react';
import { ArrowDownRight, ArrowUpRight, Minus } from 'lucide-react';
import { cn } from '@/components/ui/cn';

export type VizTone = 'green' | 'amber' | 'red' | 'blue' | 'slate' | 'violet';

export const TONE_HEX: Record<VizTone, string> = {
  green: '#16a34a',
  amber: '#d97706',
  red: '#dc2626',
  blue: '#1d4ed8',
  slate: '#94a3b8',
  violet: '#6d6ce8',
};

/** Donut ring showing a 0–100 share with the number in the middle. */
export function Ring({ pct, size = 64, tone = 'green', label, sub }: { pct: number | null; size?: number; tone?: VizTone; label?: string; sub?: string }) {
  const R = 26;
  const C = 2 * Math.PI * R;
  const v = pct === null || !Number.isFinite(pct) ? 0 : Math.max(0, Math.min(100, pct));
  return (
    <svg viewBox="0 0 64 64" width={size} height={size} role="img" aria-label={`${label ?? 'Share'}: ${pct === null ? 'not available' : `${v.toFixed(1)}%`}`} className="shrink-0">
      <circle cx="32" cy="32" r={R} fill="none" stroke="#e5e7eb" strokeWidth="7" />
      {v > 0 && (
        <circle cx="32" cy="32" r={R} fill="none" stroke={TONE_HEX[tone]} strokeWidth="7" strokeLinecap="round"
          strokeDasharray={`${(v / 100) * C} ${C}`} transform="rotate(-90 32 32)" />
      )}
      <text x="32" y={sub ? 31 : 36} textAnchor="middle" fontSize="13" fontWeight="700" fill="#09090b">{pct === null ? '—' : `${Math.round(v)}%`}</text>
      {sub && <text x="32" y="43" textAnchor="middle" fontSize="7" fill="#6b7280">{sub}</text>}
    </svg>
  );
}

/** Horizontal stacked bar with a legend; each segment carries its count in text. */
export function StackBar({ parts, label }: { parts: { label: string; value: number; tone: VizTone }[]; label: string }) {
  const total = parts.reduce((s, p) => s + p.value, 0);
  return (
    <div className="space-y-1.5" role="group" aria-label={label}>
      <div className="flex h-2.5 w-full overflow-hidden rounded-full bg-[#f3f4f6]">
        {total > 0 && parts.filter((p) => p.value > 0).map((p) => (
          <span key={p.label} style={{ width: `${(p.value / total) * 100}%`, background: TONE_HEX[p.tone] }} title={`${p.label}: ${p.value}`} />
        ))}
      </div>
      <ul className="flex flex-wrap gap-x-3 gap-y-0.5 text-[11px] text-muted">
        {parts.map((p) => (
          <li key={p.label} className="inline-flex items-center gap-1">
            <span className="h-2 w-2 rounded-full" style={{ background: TONE_HEX[p.tone] }} aria-hidden="true" />
            {p.label} <span className="font-semibold text-ink">{p.value}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

/** Year-0..N cash-flow bars with a cumulative line; negative years drawn below the axis. */
export function CashflowBars({ flows, label, highlightYear }: { flows: (number | null)[]; label: string; highlightYear?: number }) {
  const vals = flows.map((v) => v ?? 0);
  if (vals.length === 0) return null;
  const cum: number[] = [];
  vals.reduce((s, v, i) => ((cum[i] = s + v), s + v), 0);
  const min = Math.min(0, ...vals, ...cum);
  const max = Math.max(1, ...vals, ...cum);
  const W = 300, H = 110, pad = 4;
  const bw = (W - pad * 2) / vals.length;
  const y = (v: number) => pad + ((max - v) / (max - min)) * (H - pad * 2);
  const zero = y(0);
  const payIdx = cum.findIndex((c, i) => i > 0 && c >= 0 && cum[i - 1] < 0);
  return (
    <figure className="space-y-1">
      <svg viewBox={`0 0 ${W} ${H + 12}`} role="img" aria-label={label} className="h-[122px] w-full">
        <line x1={0} x2={W} y1={zero} y2={zero} stroke="#d1d5db" />
        {vals.map((v, i) => (
          <rect key={i} x={pad + i * bw + 1} width={Math.max(1, bw - 2)} y={Math.min(zero, y(v))} height={Math.max(1, Math.abs(zero - y(v)))}
            fill={v < 0 ? '#fca5a5' : i === highlightYear ? '#15803d' : '#86efac'} rx={1}>
            <title>Year {i}: RM{Math.round(v).toLocaleString('en-MY')}</title>
          </rect>
        ))}
        <path d={cum.map((c, i) => `${i ? 'L' : 'M'}${(pad + i * bw + bw / 2).toFixed(1)},${y(c).toFixed(1)}`).join('')} fill="none" stroke="#1d4ed8" strokeWidth={1.5} />
        {payIdx > 0 && <circle cx={pad + payIdx * bw + bw / 2} cy={y(cum[payIdx])} r={3} fill="#1d4ed8" />}
        {[0, Math.floor(vals.length / 2), vals.length - 1].map((i) => (
          <text key={i} x={pad + i * bw + bw / 2} y={H + 10} fontSize={8} fill="#6b7280" textAnchor="middle">Y{i}</text>
        ))}
      </svg>
      <figcaption className="flex flex-wrap gap-x-3 text-[11px] text-muted">
        <span className="inline-flex items-center gap-1"><span className="h-2 w-2 rounded-sm bg-[#86efac]" aria-hidden="true" />Annual net</span>
        <span className="inline-flex items-center gap-1"><span className="h-2 w-2 rounded-sm bg-[#fca5a5]" aria-hidden="true" />Outlay</span>
        <span className="inline-flex items-center gap-1"><span className="h-0.5 w-3 bg-[#1d4ed8]" aria-hidden="true" />Cumulative{payIdx > 0 ? ` · breakeven Y${payIdx}` : ''}</span>
      </figcaption>
    </figure>
  );
}

/** Change vs a reference value, with arrow and sign so it is readable without colour. */
export function DeltaBadge({ from, to, goodWhenUp = true, format }: { from: number | null | undefined; to: number | null | undefined; goodWhenUp?: boolean; format: (v: number) => string }) {
  if (from === null || from === undefined || to === null || to === undefined) return null;
  const d = to - from;
  if (Math.abs(d) < 1e-9) return <span className="inline-flex items-center gap-0.5 text-[11px] text-muted"><Minus size={11} aria-hidden="true" />no change</span>;
  const good = goodWhenUp ? d > 0 : d < 0;
  const Icon = d > 0 ? ArrowUpRight : ArrowDownRight;
  return (
    <span className={cn('inline-flex items-center gap-0.5 rounded-full px-1.5 py-0.5 text-[11px] font-medium', good ? 'bg-success-soft text-success' : 'bg-danger-soft text-danger')}>
      <Icon size={11} aria-hidden="true" />{d > 0 ? '+' : '−'}{format(Math.abs(d))}
    </span>
  );
}

export type RailState = 'done' | 'active' | 'blocked' | 'todo';

const RAIL: Record<RailState, { dot: string; halo: string; text: string }> = {
  done: { dot: '#22c55e', halo: '#dcfce7', text: 'Done' },
  active: { dot: '#d97706', halo: '#fef3c7', text: 'In progress' },
  blocked: { dot: '#dc2626', halo: '#fee2e2', text: 'Blocked' },
  todo: { dot: '#d1d5db', halo: '#f3f4f6', text: 'Not started' },
};

/** Vertical dot-and-rail timeline. */
export function Rail({ items }: { items: { id: string; title: ReactNode; state: RailState; stateLabel?: string; detail?: ReactNode }[] }) {
  return (
    <ol className="relative">
      {items.map((it, i) => {
        const r = RAIL[it.state];
        return (
          <li key={it.id} className="relative flex gap-3 pb-3 last:pb-0">
            {i < items.length - 1 && <span className="absolute left-[7px] top-4 h-full w-0.5 bg-[#e5e7eb]" aria-hidden="true" />}
            <span className="relative z-10 mt-0.5 grid h-4 w-4 shrink-0 place-items-center rounded-full" style={{ background: r.halo }} aria-hidden="true">
              <span className="h-2 w-2 rounded-full" style={{ background: r.dot }} />
            </span>
            <div className="min-w-0 flex-1 text-[12px]">
              <div className="flex items-center justify-between gap-2">
                <span className="font-medium text-ink">{it.title}</span>
                <span className="shrink-0 text-[11px] font-medium" style={{ color: it.state === 'todo' ? '#6b7280' : r.dot }}>{it.stateLabel ?? r.text}</span>
              </div>
              {it.detail && <div className="mt-0.5 text-muted">{it.detail}</div>}
            </div>
          </li>
        );
      })}
    </ol>
  );
}
