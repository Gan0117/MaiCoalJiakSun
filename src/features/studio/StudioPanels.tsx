/**
 * P03 expandable panels: assumptions (FR-060), change explanation (FR-061),
 * saved versions, comparison, brief export and decision review (FR-063, FR-064, FR-066).
 */
import { useState } from 'react';
import { useShallow } from 'zustand/react/shallow';
import { Link } from 'react-router-dom';
import { Download, RotateCcw, Save } from 'lucide-react';
import { useFormat } from '@/i18n';
import { Button } from '@/components/ui/Button';
import { Badge } from '@/components/ui/Badge';
import { cn } from '@/components/ui/cn';
import { ASSUMPTIONS, type AssumptionValues, type MetricDelta } from './assumptions';
import { briefHtml, compareColumns, downloadHtml, useSnapshots, type ComparisonColumn, type StudioSnapshot } from './snapshots';
import { useStudio } from './studioStore';

const fmtA = (v: number | null | undefined, scale: number, unit: string) => (v === null || v === undefined ? 'unknown' : `${+(v * scale).toFixed(4)} ${unit}`);

export function effectiveAssumptions(base: AssumptionValues, overrides: AssumptionValues): AssumptionValues {
  const out: AssumptionValues = {};
  for (const d of ASSUMPTIONS) out[d.key] = overrides[d.key] !== undefined ? overrides[d.key] : base[d.key];
  return out;
}

// ---------------------------------------------------------------------------

export function AssumptionsPanel() {
  const base = useStudio((s) => s.assumptionBase);
  const overrides = useStudio((s) => s.overrides);
  const setAssumption = useStudio((s) => s.setAssumption);
  const resetAll = useStudio((s) => s.resetAssumptions);
  const pathway = useStudio((s) => s.pathway);
  if (!pathway) return <p className="text-[13px] text-muted">Select a pathway to edit its assumptions.</p>;
  const n = Object.keys(overrides).length;
  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between">
        <p className="text-[12px] text-muted">{n ? `${n} override${n > 1 ? 's' : ''} in this draft` : 'All defaults'}</p>
        <Button size="sm" variant="secondary" icon={<RotateCcw size={13} />} disabled={!n} onClick={resetAll}>Reset all</Button>
      </div>
      <ul className="space-y-2">
        {ASSUMPTIONS.map((d) => (
          <AssumptionRow key={d.key} k={d.key} label={d.label} unit={d.unit} scale={d.scale} min={d.min} max={d.max} step={d.step} source={d.source}
            original={base[d.key]} override={overrides[d.key]} onApply={(v) => setAssumption(d.key, v)} />
        ))}
      </ul>
    </div>
  );
}

function AssumptionRow({ k, label, unit, scale, min, max, step, source, original, override, onApply }: {
  k: string; label: string; unit: string; scale: number; min: number; max: number; step: number; source: string;
  original: number | null | undefined; override: number | null | undefined; onApply: (v: number | null) => void;
}) {
  const current = override !== undefined ? override : original;
  const [text, setText] = useState(current === null || current === undefined ? '' : String(+(current * scale).toFixed(4)));
  const v = Number(text);
  const valid = text !== '' && Number.isFinite(v) && v >= min && v <= max;
  const changed = valid && current !== undefined && current !== null ? Math.abs(v / scale - current) > 1e-9 : valid;
  const id = `asm-${k}`;
  return (
    <li className={cn('rounded-md border p-2 text-[12px]', override !== undefined ? 'border-accent' : 'border-border')}>
      <div className="flex items-center justify-between gap-2">
        <label htmlFor={id} className="font-medium text-ink">{label} <span className="font-normal text-muted">({unit})</span></label>
        {override !== undefined && <Badge tone="accent">Override</Badge>}
      </div>
      <form className="mt-1 flex gap-1.5" noValidate onSubmit={(e) => { e.preventDefault(); if (valid && changed) onApply(v / scale); }}>
        <input id={id} type="number" min={min} max={max} step={step} value={text} onChange={(e) => setText(e.target.value)} aria-describedby={`${id}-h`} className="h-8 w-full rounded-md border border-border-strong bg-surface px-2" />
        <Button type="submit" size="sm" variant="primary" disabled={!valid || !changed}>Apply</Button>
        {override !== undefined && (
          <Button type="button" size="sm" variant="secondary" onClick={() => { onApply(null); setText(original === null || original === undefined ? '' : String(+(original * scale).toFixed(4))); }}>Reset</Button>
        )}
      </form>
      <p id={`${id}-h`} className="mt-1 text-[11px] text-muted">
        Default {fmtA(original, scale, unit)}{override !== undefined ? ` · override ${fmtA(override, scale, unit)}` : ''}
        {text !== '' && !valid ? ` · enter ${min}–${max}` : ''}
      </p>
      <p className="text-[11px] text-subtle">Source: {source}</p>
    </li>
  );
}

// ---------------------------------------------------------------------------

function fmtDelta(d: MetricDelta, f: ReturnType<typeof useFormat>): string {
  const one = (v: number | null) => (v === null ? 'N/A' : d.unit === 'RM' ? f.rm(v, 0) : d.unit === 'kWh' ? f.kwh(v) : d.unit === '%' ? f.pct(v, 1) : `${f.number(v, 1)} ${d.unit}`);
  const diff = d.from !== null && d.to !== null ? d.to - d.from : null;
  const pct = diff !== null && d.from ? ` (${diff >= 0 ? '+' : ''}${f.number((diff / Math.abs(d.from)) * 100, 1)}%)` : '';
  return `${one(d.from)} → ${one(d.to)}${pct}`;
}

const title = (s: string) => s.replace(/_/g, ' ').toLowerCase().replace(/^./, (c) => c.toUpperCase());

/** New value first; the old value and the % change sit underneath in small muted text. */
function DeltaValue({ d, f }: { d: MetricDelta; f: ReturnType<typeof useFormat> }) {
  const one = (v: number | null) => (v === null ? 'N/A' : d.unit === 'RM' ? f.rm(v, 0) : d.unit === 'kWh' ? f.kwh(v) : d.unit === '%' ? f.pct(v, 1) : `${f.number(v, 1)} ${d.unit}`);
  const diff = d.from !== null && d.to !== null ? d.to - d.from : null;
  const pct = diff !== null && d.from ? `${diff >= 0 ? '+' : ''}${f.number((diff / Math.abs(d.from)) * 100, 1)}%` : null;
  return (
    <span className="solar-delta" title={fmtDelta(d, f)}>
      <b>{one(d.to)}</b>
      <small>was {one(d.from)}{pct && <> · {pct}</>}</small>
    </span>
  );
}

export function ChangeExplanationPanel() {
  const f = useFormat();
  const ex = useStudio((s) => s.explanation);
  const revision = useStudio((s) => s.revision);
  const ev = useStudio((s) => s.evaluation);
  if (!ex) return null;
  const stale = ev.revision !== revision || ev.status === 'pending';
  return (
    <section aria-label="Why results changed" className="space-y-1.5 rounded-lg border border-border p-3 text-[12px]">
      <h3 className="font-medium text-ink">Why results changed</h3>
      {stale && <p className="text-warning">Recalculating… showing revision {ex.revision}.</p>}
      <p className="solar-insight-edit"><span className="text-muted">Change</span><span className="text-ink">{ex.edit}</span></p>
      {ex.deltas.length === 0 && !ex.screening && !ex.blockersAdded.length && !ex.blockersRemoved.length
        ? <p className="text-muted">No headline result changed.</p>
        : (
          <ul className="space-y-0.5">
            {ex.deltas.map((d) => <li key={d.label}><span className="text-muted">{d.label}</span><DeltaValue d={d} f={f} /></li>)}
            {ex.screening && <li><span className="text-muted">Screening</span><span className="solar-delta"><b>{title(ex.screening.to)}</b><small>was {title(ex.screening.from).toLowerCase()}</small></span></li>}
            {ex.readiness && <li><span className="text-muted">Ready to commit</span><span className="solar-delta"><b>{ex.readiness.to ? 'Yes' : 'No'}</b><small>was {ex.readiness.from ? 'yes' : 'no'}</small></span></li>}
            {ex.blockersAdded.length > 0 && <BlockerList tone="text-danger" label="New blockers" items={ex.blockersAdded} />}
            {ex.blockersRemoved.length > 0 && <BlockerList tone="text-success" label="Blockers cleared" items={ex.blockersRemoved} />}
          </ul>
        )}
      {ex.uncertainty.length > 0 && (
        <details className="solar-insight-limits">
          <summary className="text-muted">Limits of this estimate <span>{ex.uncertainty.length}</span></summary>
          <ul className="text-subtle">
            {ex.uncertainty.map((u) => <li key={u}>{u}</li>)}
          </ul>
        </details>
      )}
    </section>
  );
}

/** Blockers as one row with a count; the names open on demand so the list stays short. */
function BlockerList({ label, items, tone }: { label: string; items: string[]; tone: string }) {
  return (
    <li className="solar-blocker-row">
      <details>
        <summary className={cn('flex cursor-pointer list-none justify-between gap-3 [&::-webkit-details-marker]:hidden', tone)}>
          <span>{label}</span>
          <span>{items.length} ▾</span>
        </summary>
        <ul className={cn('mt-1 list-disc space-y-0.5 pl-4 text-left', tone)}>
          {items.map((b) => <li key={b}>{b}</li>)}
        </ul>
      </details>
    </li>
  );
}

// ---------------------------------------------------------------------------

export function VersionsPanel({ projectId, projectName }: { projectId: string; projectName: string }) {
  const f = useFormat();
  const st = useStudio(useShallow((s) => ({
    evaluation: s.evaluation,
    revision: s.revision,
    assumptionBase: s.assumptionBase,
    overrides: s.overrides,
    pathway: s.pathway,
    layout: s.layout,
    tenure: s.tenure,
    restore: s.restore,
  })));
  const all = useSnapshots((s) => s.snapshots);
  const reviews = useSnapshots((s) => s.reviews);
  const save = useSnapshots((s) => s.save);
  const startReview = useSnapshots((s) => s.startReview);
  const snapshots = all.filter((s) => s.projectId === projectId);
  const [name, setName] = useState('');
  const [picked, setPicked] = useState<string[]>([]);
  const [msg, setMsg] = useState<string | null>(null);
  const ev = st.evaluation;
  const current = ev.revision === st.revision && (ev.status === 'computed' || ev.status === 'fixture') ? ev.result : null;
  const effective = effectiveAssumptions(st.assumptionBase, st.overrides);
  const horizon = ev.bundle?.scenarioInput.financeInput.assumptions.horizonYears ?? null;
  const policyIds = ev.bundle?.scenarioInput.policyVersionIds ?? [];
  const tariff = ev.bundle?.scenarioInput.financeInput.assumptions.tariffVersionId ?? null;

  const onSave = () => {
    if (!current) return;
    const label = name.trim() || `${st.pathway?.id ?? 'Baseline'} · rev ${st.revision}`;
    const snap = save({ name: label, projectId, scenarioId: current.scenarioId, pathway: st.pathway, revision: st.revision,
      edit: { layout: st.layout, overrides: st.overrides, tenure: st.tenure }, assumptions: effective, horizonYears: horizon,
      policyVersionIds: policyIds, tariffVersionId: tariff, calculationVersion: current.calculationVersion, result: current });
    setName('');
    setMsg(`Saved "${snap.name}". It cannot be changed; restore it to edit a copy.`);
  };

  const exportCurrent = () => {
    if (!current) return;
    downloadHtml(`maicoaljiaksun-brief-${projectId}-${current.scenarioId}-r${st.revision}-DRAFT.html`, briefHtml({
      status: 'DRAFT', title: `${projectName}: ${st.pathway?.id ?? 'Original baseline'} brief`, projectId, versionLabel: 'Unsaved draft', revision: st.revision,
      result: current, assumptions: effective, tenure: st.tenure, policyVersionIds: policyIds, tariffVersionId: tariff, generatedAt: new Date().toISOString() }));
  };
  const exportSnap = (s: StudioSnapshot) => {
    const reviewed = reviews.some((r) => r.snapshotId === s.id);
    downloadHtml(`maicoaljiaksun-brief-${projectId}-${s.scenarioId}-r${s.revision}-${reviewed ? 'REVIEW-DRAFT' : 'SAVED'}.html`, briefHtml({
      status: reviewed ? 'DECISION_REVIEW_DRAFT' : 'SAVED_VERSION', title: `${projectName}: ${s.name}`, projectId, versionLabel: `Saved version ${s.id}`, revision: s.revision,
      result: s.result, assumptions: s.assumptions, tenure: s.edit.tenure, policyVersionIds: s.policyVersionIds, tariffVersionId: s.tariffVersionId, generatedAt: new Date().toISOString() }));
  };

  const cols: ComparisonColumn[] = snapshots.filter((s) => picked.includes(s.id)).map((s) => ({ id: s.id, name: s.name, revision: s.revision, result: s.result, assumptions: s.assumptions, horizonYears: s.horizonYears, tenure: s.edit.tenure }));
  const cmp = cols.length >= 2 ? compareColumns(cols) : null;

  return (
    <div className="space-y-3 text-[12px]">
      <div className="space-y-1.5 rounded-lg border border-border p-3">
        <label htmlFor="snap-name" className="block font-medium text-ink">Save this draft as a version</label>
        <div className="flex gap-1.5">
          <input id="snap-name" value={name} onChange={(e) => setName(e.target.value)} placeholder={`${st.pathway?.id ?? 'Baseline'} · rev ${st.revision}`} className="h-8 w-full rounded-md border border-border-strong bg-surface px-2" />
          <Button size="sm" variant="primary" icon={<Save size={13} />} disabled={!current} onClick={onSave}>Save</Button>
        </div>
        <Button size="sm" variant="secondary" icon={<Download size={13} />} disabled={!current} onClick={exportCurrent}>Export draft brief</Button>
        {!current && <p className="text-muted">Wait for revision {st.revision} to finish evaluating.</p>}
        {msg && <p className="text-success" role="status">{msg}</p>}
      </div>

      <div>
        <h3 className="mb-1 font-medium text-ink">Saved versions ({snapshots.length})</h3>
        {snapshots.length === 0 && <p className="text-muted">None yet. Saved versions are immutable snapshots of input and result.</p>}
        <ul className="space-y-1.5">
          {snapshots.map((s) => {
            const review = reviews.find((r) => r.snapshotId === s.id);
            const checked = picked.includes(s.id);
            return (
              <li key={s.id} className="space-y-1 rounded-md border border-border p-2">
                <div className="flex items-start gap-2">
                  <input type="checkbox" aria-label={`Compare ${s.name}`} checked={checked} disabled={!checked && picked.length >= 3}
                    onChange={() => setPicked((p) => (checked ? p.filter((x) => x !== s.id) : [...p, s.id]))} className="mt-0.5" />
                  <div className="min-w-0 flex-1">
                    <div className="font-medium text-ink">{s.name}</div>
                    <div className="text-[11px] text-muted">{s.scenarioId} · rev {s.revision} · {f.date(s.createdAt)} · {f.number(s.result.capacityKwp.value, 1)} kWp · NPV {f.rm(s.result.npvRm.value, 0)}</div>
                    {review && <Badge tone="warning" className="mt-1">Decision review draft · not approved</Badge>}
                  </div>
                </div>
                <div className="flex flex-wrap gap-1">
                  <Button size="sm" variant="secondary" onClick={() => { st.restore(s.pathway, s.edit, `Restored "${s.name}" to the draft`); setMsg(`Restored "${s.name}" as a new draft revision. The saved version is unchanged.`); }}>Restore to draft</Button>
                  <Button size="sm" variant="secondary" onClick={() => exportSnap(s)}>Export brief</Button>
                  {!review && <Button size="sm" variant="secondary" onClick={() => { startReview(s.id); setMsg(`Decision review draft created for "${s.name}" (revision ${s.revision}). Approval needs an authorised reviewer; nothing external is submitted.`); }}>Choose as preferred</Button>}
                </div>
              </li>
            );
          })}
        </ul>
        {reviews.some((r) => r.projectId === projectId) && (
          <Link to={`/app/projects/${projectId}/adoption`} className="mt-1 inline-block font-medium text-accent-strong hover:underline">Continue to internal review in Adoption →</Link>
        )}
      </div>

      {snapshots.length > 1 && (
        <div>
          <h3 className="mb-1 font-medium text-ink">Compare ({picked.length}/3 selected)</h3>
          {!cmp ? <p className="text-muted">Tick two or three saved versions.</p> : (
            <div className="space-y-1.5">
              <div className="overflow-x-auto">
                <table className="w-full text-[11px]">
                  <thead><tr><th className="py-1 text-left text-muted">Metric</th>{cols.map((c) => <th key={c.id} className="py-1 text-right text-ink">{c.name}</th>)}</tr></thead>
                  <tbody>
                    {cmp.rows.map((r) => (
                      <tr key={r.label} className={cn('border-t border-border', r.differs && 'bg-accent-soft/40')}>
                        <td className="py-1 text-muted">{r.label}{r.unit ? ` (${r.unit})` : ''}</td>
                        {r.values.map((v, i) => {
                          const nums = r.values.filter((x): x is number => typeof x === 'number');
                          const max = nums.length ? Math.max(...nums.map(Math.abs)) : 0;
                          return (
                            <td key={i} className={cn('py-1 text-right', r.differs ? 'font-semibold text-ink' : 'text-muted')}>
                              {typeof v === 'number' ? f.number(v, r.unit === 'years' || r.unit === '%' || r.unit === 'kWp' ? 1 : 0) : String(v ?? 'N/A').replace(/_/g, ' ')}
                              {typeof v === 'number' && r.differs && max > 0 && (
                                <span className="ml-auto mt-0.5 block h-1 rounded-full bg-[#f3f4f6]" aria-hidden="true">
                                  <span className={cn('block h-full rounded-full', v < 0 ? 'bg-[#dc2626]' : 'bg-[#1d4ed8]')} style={{ width: `${(Math.abs(v) / max) * 100}%`, marginLeft: 'auto' }} />
                                </span>
                              )}
                            </td>
                          );
                        })}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              {cmp.warnings.map((w) => <p key={w} className="text-[11px] text-warning">{w}</p>)}
              <p className="text-[11px] text-subtle">Each column is its own saved snapshot; values are not recombined. Highlighted rows differ.</p>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
