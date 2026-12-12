/** P03 bottom timeline: daily energy flow (FR-055), lifecycle 0–25 (FR-056), planned stages (FR-057). */
import { useEffect, useMemo, useState } from 'react';
import { Pause, Play } from 'lucide-react';
import { useFormat } from '@/i18n';
import { Tabs } from '@/components/ui/Tabs';
import { cn } from '@/components/ui/cn';
import type { FinanceSensitivityLabel } from '@/domain/finance/calculations';
import { useStudio } from './studioStore';
import { assetStatus, dailyProfile, DEFAULT_STAGES, INTERVALS, lifecycleMarkers, orderStages, profileTotals, type Stage } from './timeline';

type Mode = 'daily' | 'lifecycle' | 'stages';

export default function StudioTimeline({ future, onStagePv }: { future: boolean; onStagePv: (showsPv: boolean | null) => void }) {
  const [mode, setMode] = useState<Mode>('daily');
  useEffect(() => { if (mode !== 'stages') onStagePv(null); }, [mode, onStagePv]);
  return (
    <section aria-label="Timeline" className="shrink-0 rounded-[var(--radius-card)] border border-border bg-surface p-3">
      <Tabs label="Timeline" value={mode} onChange={setMode} tabs={[
        { value: 'daily', label: 'Daily energy flow' },
        { value: 'lifecycle', label: 'Lifecycle 0–25 yrs' },
        { value: 'stages', label: future ? 'Development stages' : 'Planned stages' },
      ]} />
      <div className="pt-3">
        {mode === 'daily' && <Daily />}
        {mode === 'lifecycle' && <Lifecycle />}
        {mode === 'stages' && <Stages future={future} onStagePv={onStagePv} />}
      </div>
    </section>
  );
}

function useBundle() {
  const ev = useStudio((s) => s.evaluation);
  const revision = useStudio((s) => s.revision);
  const current = ev.revision === revision && (ev.status === 'computed' || ev.status === 'fixture');
  return { bundle: current ? ev.bundle : undefined, ev, revision, current };
}

function NoData({ current, revision }: { current: boolean; revision: number }) {
  return <p className="text-[13px] text-muted">{current ? 'No detailed evaluation is available for this draft.' : `Recalculating revision ${revision}…`}</p>;
}

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

function Daily() {
  const f = useFormat();
  const { bundle, current, revision } = useBundle();
  const [month, setMonth] = useState(2);
  const [t, setT] = useState(24);
  const [playing, setPlaying] = useState(false);
  useEffect(() => {
    if (!playing) return;
    const id = setInterval(() => setT((x) => (x + 1) % INTERVALS), 350);
    return () => clearInterval(id);
  }, [playing]);
  const m = bundle?.energy.months[month];
  const profile = useMemo(() => (m && bundle ? dailyProfile(m, bundle.energy.effectiveExportArrangement) : null), [m, bundle]);
  if (!bundle || !profile || !m) return <NoData current={current} revision={revision} />;
  const p = profile[t];
  const totals = profileTotals(profile);
  const peak = Math.max(1, ...profile.map((x) => Math.max(x.solarKw, x.demandKw)));
  const step = niceStep(peak / 4);
  const max = Math.ceil((peak * 1.05) / step) * step;
  const ticks = Array.from({ length: Math.round(max / step) + 1 }, (_, i) => i * step);
  // Plot area inside the SVG: room on the left for kW labels, below for times.
  const W = 480, H = 160, L = 44, R = 6, T = 18, B = 20;
  const pw = W - L - R, ph = H - T - B;
  const x = (i: number) => L + (i / (INTERVALS - 1)) * pw;
  const y = (v: number) => T + ph - (v / max) * ph;
  const line = (k: 'solarKw' | 'demandKw') => profile.map((d, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)},${y(d[k]).toFixed(1)}`).join('');
  const hasSolar = totals.solarKwh > 0.05;
  const surplusLabel = bundle.energy.effectiveExportArrangement === 'NO_EXPORT' ? 'Curtailed' : 'Export';
  return (
    <div className="grid gap-3 lg:grid-cols-[1fr_260px]">
      <div className="space-y-2">
        <div className="flex flex-wrap items-center gap-2 text-[12px]">
          <button type="button" onClick={() => setPlaying((v) => !v)} aria-label={playing ? 'Pause' : 'Play'} className="grid h-8 w-8 place-items-center rounded-md border border-border hover:bg-surface-sunken">
            {playing ? <Pause size={14} /> : <Play size={14} />}
          </button>
          <label className="flex items-center gap-1 text-muted">Month
            <select value={month} onChange={(e) => setMonth(Number(e.target.value))} className="h-8 rounded-md border border-border bg-surface px-1 text-ink">
              {MONTHS.map((n, i) => <option key={n} value={i}>{n}</option>)}
            </select>
          </label>
          <label className="flex min-w-[180px] flex-1 items-center gap-2 text-muted">
            <span className="w-11 font-medium text-ink">{p.time}</span>
            <input type="range" min={0} max={INTERVALS - 1} value={t} onChange={(e) => setT(Number(e.target.value))} aria-label="Time of day" aria-valuetext={p.time} className="flex-1" />
          </label>
        </div>
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] text-muted" aria-hidden="true">
          <span className="inline-flex items-center gap-1.5"><span className="h-0.5 w-4 bg-[#475467]" />Site demand (kW)</span>
          <span className="inline-flex items-center gap-1.5"><span className="h-2.5 w-4 rounded-[2px] border border-[#c98a12] bg-[#f5b100]/25" />Solar output (kW)</span>
          <span className="inline-flex items-center gap-1.5"><span className="h-3 w-0 border-l border-dashed border-[#1b6fd8]" />Selected time</span>
        </div>
        <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={`Average ${MONTHS[month]} day: solar output and site demand in kW`} className="w-full" style={{ aspectRatio: `${W} / ${H}` }}>
          {ticks.map((v) => (
            <g key={v}>
              <line x1={L} x2={W - R} y1={y(v)} y2={y(v)} stroke={v === 0 ? '#98a2b3' : '#eaecf0'} strokeWidth={1} />
              <text x={L - 6} y={y(v) + 3} fontSize={9} fill="#667085" textAnchor="end">{f.number(v, 0)}</text>
            </g>
          ))}
          <text x={L - 6} y={9} fontSize={9} fill="#667085" textAnchor="end">kW</text>
          {hasSolar && <path d={`${line('solarKw')}L${x(INTERVALS - 1)},${y(0)}L${x(0)},${y(0)}Z`} fill="#f5b100" fillOpacity={0.25} stroke="#c98a12" strokeWidth={1.5} />}
          <path d={line('demandKw')} fill="none" stroke="#475467" strokeWidth={1.75} />
          <line x1={x(t)} x2={x(t)} y1={T} y2={T + ph} stroke="#1b6fd8" strokeDasharray="3 2" />
          <circle cx={x(t)} cy={y(p.demandKw)} r={3} fill="#475467" />
          {hasSolar && <circle cx={x(t)} cy={y(p.solarKw)} r={3} fill="#c98a12" />}
          {[0, 12, 24, 36, 47].map((i) => <text key={i} x={x(i)} y={H - 6} fontSize={9} fill="#667085" textAnchor={i === 0 ? 'start' : i === 47 ? 'end' : 'middle'}>{profile[i].time}</text>)}
          {!hasSolar && <text x={L + pw / 2} y={T + ph - 8} fontSize={10} fill="#98a2b3" textAnchor="middle">No on-site solar in this pathway (0 kW all day)</text>}
        </svg>
        <p className="text-[11px] text-subtle">
          Simulated average-day profile, not live or metered data. Illustrative solar and single-shift load shapes are scaled to this month's modelled totals
          ({f.number(m.potentialGenerationKwh, 0)} kWh solar, {f.number(m.demandKwh, 0)} kWh demand{bundle.energy.loadProfileAssumed ? '; load profile assumed' : ''}). No battery is modelled.
        </p>
      </div>
      <div className="space-y-2" aria-live="polite">
        <div className="grid grid-cols-2 gap-1.5 text-[12px]">
          <Flow label="Solar output" kw={p.solarKw} tone="solar" />
          <Flow label="Site demand" kw={p.demandKw} />
          <Flow label="Self-used" kw={p.selfUseKw} tone="good" />
          <Flow label="Grid import" kw={p.gridImportKw} tone={p.gridImportKw > 0 ? 'grid' : undefined} />
          <Flow label={surplusLabel} kw={p.exportKw + p.curtailKw} tone={p.curtailKw > 0 ? 'warn' : undefined} />
        </div>
        <FlowDiagram selfUse={p.selfUseKw} grid={p.gridImportKw} surplus={p.exportKw + p.curtailKw} curtailed={p.curtailKw > 0} hasSolar={hasSolar} />
        <p className="text-[11px] text-muted">Day total: {f.number(totals.solarKwh, 0)} kWh solar · {f.number(totals.importKwh, 0)} kWh import · {f.number(totals.exportKwh + totals.curtailKwh, 0)} kWh {surplusLabel.toLowerCase()}</p>
      </div>
    </div>
  );
}

function Flow({ label, kw, tone }: { label: string; kw: number; tone?: 'solar' | 'good' | 'grid' | 'warn' }) {
  const f = useFormat();
  return (
    <div className={cn('rounded-md border px-2 py-1.5', tone === 'solar' ? 'border-[#f6dd98] bg-warning-soft' : tone === 'good' ? 'border-[#bbf0cc] bg-success-soft' : tone === 'warn' ? 'border-[#f8c4c4] bg-danger-soft' : 'border-border')}>
      <div className="text-[11px] text-muted">{label}</div>
      <div className="font-semibold text-ink">{f.number(kw, 1)} kW</div>
    </div>
  );
}

/**
 * Schematic flow at the selected time. Solar → Factory is the self-used share,
 * Grid → Factory the import, Solar → Grid the surplus (exported or curtailed).
 * Every path is drawn; zero flows are thin and grey, and each carries its kW value.
 */
function FlowDiagram({ selfUse, grid, surplus, curtailed, hasSolar }: { selfUse: number; grid: number; surplus: number; curtailed: boolean; hasSolar: boolean }) {
  const f = useFormat();
  const on = (kw: number) => kw > 0.05;
  const w = (kw: number) => (on(kw) ? Math.min(6, 1.5 + kw / 60) : 1);
  const kw = (v: number) => `${f.number(v, 1)} kW`;
  const node = (cx: number, label: string, color: string) => (
    <g>
      <rect x={cx - 34} y={52} width={68} height={24} rx={5} fill="#fff" stroke={color} />
      <text x={cx} y={68} fontSize={10} fontWeight={600} fill={color} textAnchor="middle">{label}</text>
    </g>
  );
  const solarColor = hasSolar ? '#c98a12' : '#98a2b3';
  const surplusColor = !on(surplus) ? '#d0d5dd' : curtailed ? '#e5484d' : '#2fbf71';
  return (
    <svg viewBox="0 0 300 84" role="img" aria-label={`Energy flow now: ${kw(selfUse)} solar self-used, ${kw(grid)} from the grid, ${kw(surplus)} surplus ${curtailed ? 'curtailed' : 'exported'}`} className="w-full" style={{ aspectRatio: '300 / 84' }}>
      <defs>
        {(['solar', 'grid', 'surplus', 'off'] as const).map((k) => (
          <marker key={k} id={`fd-${k}`} viewBox="0 0 8 8" refX={7} refY={4} markerWidth={5} markerHeight={5} orient="auto">
            <path d="M0,0L8,4L0,8Z" fill={k === 'solar' ? solarColor : k === 'grid' ? '#475467' : k === 'surplus' ? surplusColor : '#d0d5dd'} />
          </marker>
        ))}
      </defs>
      {/* Solar → Grid surplus, arched over the factory */}
      <path d="M48,52 C80,8 220,8 252,52" fill="none" stroke={surplusColor} strokeWidth={w(surplus)} strokeDasharray={curtailed && on(surplus) ? '4 3' : undefined} markerEnd={`url(#fd-${on(surplus) ? 'surplus' : 'off'})`} />
      <text x={150} y={14} fontSize={9} fill={on(surplus) ? (curtailed ? '#b42318' : '#067647') : '#98a2b3'} textAnchor="middle">
        {curtailed ? 'Surplus curtailed (no export)' : 'Surplus exported'} · {kw(surplus)}
      </text>
      {/* Solar → Factory (self-used) */}
      <line x1={84} y1={64} x2={112} y2={64} stroke={on(selfUse) ? solarColor : '#d0d5dd'} strokeWidth={w(selfUse)} markerEnd={`url(#fd-${on(selfUse) ? 'solar' : 'off'})`} />
      <text x={98} y={46} fontSize={9} fill={on(selfUse) ? solarColor : '#98a2b3'} textAnchor="middle">{kw(selfUse)}</text>
      {/* Grid → Factory (import) */}
      <line x1={216} y1={64} x2={188} y2={64} stroke={on(grid) ? '#475467' : '#d0d5dd'} strokeWidth={w(grid)} markerEnd={`url(#fd-${on(grid) ? 'grid' : 'off'})`} />
      <text x={202} y={46} fontSize={9} fill={on(grid) ? '#475467' : '#98a2b3'} textAnchor="middle">{kw(grid)}</text>
      {node(48, 'Solar', solarColor)}
      {node(150, 'Factory', '#101828')}
      {node(252, 'Grid', '#475467')}
    </svg>
  );
}

function niceStep(raw: number): number {
  if (raw <= 0) return 1;
  const p = 10 ** Math.floor(Math.log10(raw));
  const n = raw / p;
  return (n <= 1 ? 1 : n <= 2 ? 2 : n <= 5 ? 5 : 10) * p;
}

const MARKER_TONE: Record<string, string> = {
  commissioning: 'bg-accent-strong',
  loan: 'bg-info',
  contract: 'bg-info',
  replacement: 'bg-danger',
  payback: 'bg-success',
  horizon: 'bg-subtle',
};

const CASES: { value: FinanceSensitivityLabel; label: string }[] = [
  { value: 'CONSERVATIVE', label: 'Conservative' },
  { value: 'EXPECTED', label: 'Base' },
  { value: 'OPTIMISTIC', label: 'Optimistic' },
];

function Lifecycle() {
  const f = useFormat();
  const { bundle, current, revision } = useBundle();
  const [year, setYear] = useState(1);
  const [kase, setKase] = useState<FinanceSensitivityLabel>('EXPECTED');
  if (!bundle) return <NoData current={current} revision={revision} />;
  const a = bundle.scenarioInput.financeInput.assumptions;
  const sens = bundle.sensitivities.find((c) => c.label === kase);
  const fin = kase === 'EXPECTED' || !sens ? bundle.finance : sens.result;
  const hasPv = (bundle.result.capacityKwp.value ?? 0) > 0;
  const markers = lifecycleMarkers(fin.financingModel, a, fin, hasPv);
  const horizon = a.horizonYears;
  const y = Math.min(year, horizon);
  const row = fin.timeline.find((r) => r.year === y);
  const cumulative = y === 0 ? -(fin.upfrontRm ?? 0) : row?.cumulativeRm ?? null;
  const here = markers.filter((m) => m.year === y);
  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center gap-2 text-[12px]">
        <div role="radiogroup" aria-label="Scenario case" className="flex gap-1">
          {CASES.map((c) => (
            <button key={c.value} type="button" role="radio" aria-checked={kase === c.value} disabled={c.value !== 'EXPECTED' && !bundle.sensitivities.some((s) => s.label === c.value)}
              onClick={() => setKase(c.value)} className={cn('rounded-md border px-2 py-1 disabled:opacity-40', kase === c.value ? 'border-ink bg-ink text-white' : 'border-border text-muted')}>{c.label}</button>
          ))}
        </div>
        <span className="ml-auto text-[13px] font-semibold text-ink">Year {y}</span>
      </div>
      {/* Slider and year axis share one box; the 8px inset matches the thumb's half-width so ticks sit under the thumb. */}
      <div className="solar-year-scale">
        <input type="range" min={0} max={horizon} value={y} onChange={(e) => setYear(Number(e.target.value))} aria-label="Lifecycle year" className="w-full" />
        <div className="relative mx-2 h-9" aria-hidden="true">
          <div className="absolute inset-x-0 top-1 border-t border-border" />
          {Array.from({ length: Math.floor(horizon / 5) + 1 }, (_, i) => i * 5).map((yr) => (
            <span key={yr} className="absolute top-1 -translate-x-1/2 text-center" style={{ left: `${(yr / horizon) * 100}%` }}>
              <span className="mx-auto block h-1.5 w-px bg-border-strong" />
              <span className="block text-[10px] text-subtle">{yr}</span>
            </span>
          ))}
          {markers.map((m) => (
            <span key={`${m.kind}-${m.year}`} title={`Year ${m.year}: ${m.label}`} className={cn('absolute -top-0.5 h-3 w-3 -translate-x-1/2 rounded-full border-2 border-surface', MARKER_TONE[m.kind])} style={{ left: `${(m.year / horizon) * 100}%` }} />
          ))}
        </div>
      </div>
      <div className="grid gap-1.5 text-[12px] sm:grid-cols-4">
        <Stat label={`Generation, year ${y}`} value={y === 0 ? '— (installation year)' : f.kwh(row?.deliveredGenerationKwh ?? null)} />
        <Stat label={`Net benefit, year ${y}`} value={y === 0 ? f.rm(-(fin.upfrontRm ?? 0), 0) : f.rm(row?.netBenefitRm ?? null, 0)} />
        <Stat label={`Cumulative to year ${y}`} value={f.rm(cumulative, 0)} tone={cumulative === null ? undefined : cumulative >= 0 ? 'good' : 'bad'} />
        <Stat label="Debt service this year" value={y === 0 ? '—' : f.rm(row?.debtServiceRm ?? null, 0)} />
      </div>
      <p className="text-[12px] text-ink">{assetStatus(y, hasPv, markers, a.annualDegradationFraction)}{here.length ? ` Milestone: ${here.map((m) => m.label).join('; ')}.` : ''}</p>
      <ul className="flex flex-wrap gap-x-3 gap-y-0.5 text-[11px] text-muted">
        {markers.map((m) => <li key={`${m.kind}-${m.year}-l`}><button type="button" className="inline-flex items-center gap-1.5 hover:underline" onClick={() => setYear(m.year)}><span className={cn('h-2 w-2 rounded-full', MARKER_TONE[m.kind])} />Y{m.year} · {m.label}</button></li>)}
      </ul>
      <p className="text-[11px] text-subtle">{kase === 'EXPECTED' ? 'Base case.' : sens?.explanation} Cases change documented weather/yield assumptions; they are scenarios, not statistical intervals. Equity cash-flow basis; figures are indicative.</p>
    </div>
  );
}

function Stat({ label, value, tone }: { label: string; value: string; tone?: 'good' | 'bad' }) {
  return (
    <div className="rounded-md border border-border px-2 py-1.5">
      <div className="text-[11px] text-muted">{label}</div>
      <div className={cn('font-semibold', tone === 'good' ? 'text-success' : tone === 'bad' ? 'text-danger' : 'text-ink')}>{value}</div>
    </div>
  );
}

function Stages({ future, onStagePv }: { future: boolean; onStagePv: (showsPv: boolean | null) => void }) {
  const [stages, setStages] = useState<Stage[]>(() => DEFAULT_STAGES(future));
  const [at, setAt] = useState(0);
  const { stages: ordered, issue } = orderStages(stages);
  const cur = ordered[Math.min(at, ordered.length - 1)];
  useEffect(() => { onStagePv(cur.showsPv); }, [cur.showsPv, onStagePv]);
  return (
    <div className="space-y-2 text-[12px]">
      <div className="flex flex-wrap items-center gap-2">
        <button type="button" disabled={at === 0} onClick={() => setAt((v) => v - 1)} className="rounded-md border border-border px-2 py-1 disabled:opacity-40">Previous</button>
        <button type="button" disabled={at >= ordered.length - 1} onClick={() => setAt((v) => v + 1)} className="rounded-md border border-border px-2 py-1 disabled:opacity-40">Next stage</button>
        <span className="text-ink" aria-live="polite">Stage {at + 1} of {ordered.length}: <strong>{cur.label}</strong>{cur.date ? ` · ${cur.date}` : ''} · projected</span>
      </div>
      <ol className="grid gap-1.5 sm:grid-cols-4">
        {ordered.map((s, i) => (
          <li key={s.id} className={cn('rounded-md border p-2', i === at ? 'border-accent bg-accent-soft' : 'border-border')}>
            <button type="button" onClick={() => setAt(i)} className="block text-left font-medium text-ink">{i + 1}. {s.label}</button>
            <label className="mt-1 block text-[11px] text-muted">Planned date
              <input type="date" value={s.date} onChange={(e) => setStages((all) => all.map((x) => (x.id === s.id ? { ...x, date: e.target.value } : x)))} className="mt-0.5 h-7 w-full rounded border border-border bg-surface px-1 text-ink" />
            </label>
          </li>
        ))}
      </ol>
      {issue && <p className="text-warning">{issue}</p>}
      <p className="text-[11px] text-subtle">Projected stages from the dates you enter; the viewport shows the proposed PV only from the installation stage. Not a construction schedule or approval timeline.</p>
    </div>
  );
}
