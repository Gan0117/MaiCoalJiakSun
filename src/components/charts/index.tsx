/**
 * Small, dependency-free chart primitives used to turn text-heavy panels into
 * visual summaries. Every chart carries an accessible label and shows its
 * numbers as text too, so colour is never the only signal (NFR-004).
 * Unknown values (null) are drawn as gaps and labelled, never as zero.
 */
import type { ReactNode } from 'react';
import { cn } from '@/components/ui/cn';

export const CHART_COLORS = {
  accent: 'var(--color-accent)',
  accentSoft: 'var(--color-chart-2)',
  accentPale: 'var(--color-chart-3)',
  amber: 'var(--color-chart-amber)',
  slate: 'var(--color-chart-slate)',
  danger: 'var(--color-danger)',
  success: 'var(--color-success)',
  warning: 'var(--color-warning)',
  info: 'var(--color-info)',
  sim: 'var(--color-sim)',
  track: 'var(--color-surface-sunken)',
} as const;

export interface Segment {
  label: string;
  value: number;
  color: string;
}

/** Donut with a centred figure. Segments with value 0 are skipped. */
export function Donut({
  segments,
  size = 120,
  thickness = 14,
  center,
  label,
  className,
}: {
  segments: Segment[];
  size?: number;
  thickness?: number;
  center?: ReactNode;
  label: string;
  className?: string;
}) {
  const total = segments.reduce((s, x) => s + Math.max(0, x.value), 0);
  const r = (size - thickness) / 2;
  const c = 2 * Math.PI * r;
  let offset = 0;
  return (
    <div className={cn('relative inline-grid shrink-0 place-items-center', className)} style={{ width: size, height: size }}>
      <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} role="img" aria-label={label}>
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke={CHART_COLORS.track} strokeWidth={thickness} />
        {total > 0 &&
          segments
            .filter((s) => s.value > 0)
            .map((s) => {
              const len = (s.value / total) * c;
              const el = (
                <circle
                  key={s.label}
                  cx={size / 2}
                  cy={size / 2}
                  r={r}
                  fill="none"
                  stroke={s.color}
                  strokeWidth={thickness}
                  strokeDasharray={`${len} ${c - len}`}
                  strokeDashoffset={-offset}
                  transform={`rotate(-90 ${size / 2} ${size / 2})`}
                />
              );
              offset += len;
              return el;
            })}
      </svg>
      {center && <div className="pointer-events-none absolute inset-0 grid place-items-center text-center">{center}</div>}
    </div>
  );
}

/** Legend rows for a Donut or stacked bar: swatch, label and value. */
export function Legend({ items, format = (v) => String(v) }: { items: Segment[]; format?: (v: number) => string }) {
  return (
    <ul className="space-y-1.5 text-[13px]">
      {items.map((s) => (
        <li key={s.label} className="flex items-center gap-2">
          <span aria-hidden className="h-2.5 w-2.5 shrink-0 rounded-sm" style={{ background: s.color }} />
          <span className="min-w-0 flex-1 truncate text-ink">{s.label}</span>
          <span className="tabular-nums text-muted">{format(s.value)}</span>
        </li>
      ))}
    </ul>
  );
}

/** Ring showing one fraction, e.g. progress or coverage. */
export function ProgressRing({ value, max, size = 64, color = CHART_COLORS.accent, label, children }: { value: number; max: number; size?: number; color?: string; label: string; children?: ReactNode }) {
  const pct = max > 0 ? Math.min(1, Math.max(0, value / max)) : 0;
  return (
    <Donut
      size={size}
      thickness={Math.max(6, Math.round(size / 9))}
      label={label}
      segments={[
        { label: 'done', value: pct, color },
        { label: 'rest', value: 1 - pct, color: 'transparent' },
      ]}
      center={children ?? <span className="text-[13px] font-semibold tabular-nums text-ink">{Math.round(pct * 100)}%</span>}
    />
  );
}

/** Horizontal labelled bars. Null values render as "Unknown". */
export function BarList({
  items,
  format = (v) => String(v),
  max,
  className,
}: {
  items: { label: ReactNode; value: number | null; color?: string; note?: ReactNode; strong?: boolean }[];
  format?: (v: number) => string;
  max?: number;
  className?: string;
}) {
  const top = max ?? Math.max(1, ...items.map((i) => Math.abs(i.value ?? 0)));
  return (
    <ul className={cn('space-y-3', className)}>
      {items.map((it, i) => (
        <li key={i}>
          <div className="flex items-baseline justify-between gap-3 text-[13px]">
            <span className={cn('min-w-0 truncate', it.strong ? 'font-semibold text-ink' : 'text-ink')}>{it.label}</span>
            <span className="shrink-0 tabular-nums text-muted">{it.value === null ? 'Unknown' : format(it.value)}</span>
          </div>
          <div className="mt-1.5 h-2 overflow-hidden rounded-full bg-surface-sunken">
            {it.value !== null && (
              <div className="h-full rounded-full" style={{ width: `${Math.max(2, (Math.abs(it.value) / top) * 100)}%`, background: it.color ?? CHART_COLORS.accent }} />
            )}
          </div>
          {it.note && <div className="mt-1 text-xs text-muted">{it.note}</div>}
        </li>
      ))}
    </ul>
  );
}

/** One bar split into parts that add up to a whole. */
export function StackedBar({ segments, label, height = 10 }: { segments: Segment[]; label: string; height?: number }) {
  const total = segments.reduce((s, x) => s + Math.max(0, x.value), 0);
  return (
    <div role="img" aria-label={label} className="flex w-full overflow-hidden rounded-full bg-surface-sunken" style={{ height }}>
      {total > 0 && segments.filter((s) => s.value > 0).map((s) => <div key={s.label} style={{ width: `${(s.value / total) * 100}%`, background: s.color }} />)}
    </div>
  );
}

/** Tiny trend line for KPI tiles. */
export function Sparkline({ values, color = CHART_COLORS.accent, height = 28, label }: { values: (number | null)[]; color?: string; height?: number; label: string }) {
  const known = values.filter((v): v is number => v !== null);
  if (known.length < 2) return null;
  const min = Math.min(...known);
  const max = Math.max(...known);
  const span = max - min || 1;
  const w = 100;
  const pts = values
    .map((v, i) => (v === null ? null : `${(i / (values.length - 1)) * w},${height - 2 - ((v - min) / span) * (height - 4)}`))
    .filter(Boolean)
    .join(' ');
  return (
    <svg viewBox={`0 0 ${w} ${height}`} preserveAspectRatio="none" className="block w-full" style={{ height }} role="img" aria-label={label}>
      <polyline points={pts} fill="none" stroke={color} strokeWidth={2} vectorEffect="non-scaling-stroke" strokeLinejoin="round" />
    </svg>
  );
}

/** Area chart with a zero line, for cumulative series. */
export function AreaChart({
  values,
  height = 200,
  color = CHART_COLORS.accent,
  fill = 'var(--color-accent-soft)',
  label,
  markers = [],
}: {
  values: number[];
  height?: number;
  color?: string;
  fill?: string;
  label: string;
  markers?: { index: number; label: string }[];
}) {
  if (values.length < 2) return null;
  const w = 640;
  const min = Math.min(0, ...values);
  const max = Math.max(0, ...values);
  const span = max - min || 1;
  const y = (v: number) => height - 6 - ((v - min) / span) * (height - 12);
  const x = (i: number) => (i / (values.length - 1)) * w;
  const line = values.map((v, i) => `${x(i)},${y(v)}`).join(' ');
  return (
    <svg viewBox={`0 0 ${w} ${height}`} preserveAspectRatio="none" className="block w-full" style={{ height }} role="img" aria-label={label}>
      <polygon points={`0,${y(0)} ${line} ${w},${y(0)}`} fill={fill} />
      <line x1={0} x2={w} y1={y(0)} y2={y(0)} stroke="var(--color-border-strong)" strokeDasharray="4 4" vectorEffect="non-scaling-stroke" />
      {markers.map((m) => (
        <line key={m.label} x1={x(m.index)} x2={x(m.index)} y1={0} y2={height} stroke={CHART_COLORS.amber} strokeDasharray="3 3" vectorEffect="non-scaling-stroke">
          <title>{m.label}</title>
        </line>
      ))}
      <polyline points={line} fill="none" stroke={color} strokeWidth={2.5} vectorEffect="non-scaling-stroke" strokeLinejoin="round" />
    </svg>
  );
}

/** Vertical column chart with labels underneath. */
export function ColumnChart({
  items,
  height = 140,
  format = (v) => String(v),
  label,
}: {
  items: { label: string; value: number | null; color?: string }[];
  height?: number;
  format?: (v: number) => string;
  label: string;
}) {
  const top = Math.max(1, ...items.map((i) => i.value ?? 0));
  return (
    <div role="img" aria-label={label}>
      <div className="flex items-end gap-2 border-b border-border" style={{ height }}>
        {items.map((it) => (
          <div key={it.label} className="flex h-full min-w-0 flex-1 flex-col items-center justify-end gap-1">
            <span className="text-[11px] tabular-nums text-muted">{it.value === null ? '—' : format(it.value)}</span>
            {it.value === null ? (
              <div className="w-full rounded-t-md border border-dashed border-border-strong" style={{ height: 8 }} title="Unknown" />
            ) : (
              <div className="w-full rounded-t-md" style={{ height: `${Math.max(2, (it.value / top) * (height - 22))}px`, background: it.color ?? CHART_COLORS.accent }} />
            )}
          </div>
        ))}
      </div>
      <div className="mt-1 flex gap-2">
        {items.map((it) => (
          <span key={it.label} className="min-w-0 flex-1 truncate text-center text-[11px] text-muted">
            {it.label}
          </span>
        ))}
      </div>
    </div>
  );
}

/** KPI tile: label, big value, optional visual and footnote. */
export function StatTile({
  label,
  value,
  foot,
  visual,
  tone = 'default',
  className,
}: {
  label: ReactNode;
  value: ReactNode;
  foot?: ReactNode;
  visual?: ReactNode;
  tone?: 'default' | 'accent' | 'warning' | 'danger';
  className?: string;
}) {
  return (
    <div
      className={cn(
        'flex min-w-0 flex-col rounded-[var(--radius-card)] border bg-surface p-4 shadow-[var(--shadow-card)]',
        tone === 'accent' ? 'border-accent/40' : tone === 'warning' ? 'border-[#f6dd98]' : tone === 'danger' ? 'border-[#f8c4c4]' : 'border-border',
        className,
      )}
    >
      <div className="text-[13px] text-muted">{label}</div>
      <div className="mt-1 truncate text-[24px] font-bold leading-tight tracking-tight text-ink tabular-nums">{value}</div>
      {visual && <div className="mt-2">{visual}</div>}
      {foot && <div className="mt-1.5 text-xs text-muted">{foot}</div>}
    </div>
  );
}
