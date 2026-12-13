/**
 * P03 saved scenario versions (FR-063), comparison (FR-064) and exact-version
 * brief / decision review draft (FR-066).
 *
 * A snapshot is a deep-frozen copy of the draft and its evaluated result.
 * Restoring copies it into the draft; nothing ever writes back into a snapshot.
 */
import { create } from 'zustand';
import type { ScenarioResult } from '@/contracts/domain';
import { subscribe } from '@/stores/events';
import { registerReset, safeStorage } from '@/stores/reset';
import { ASSUMPTIONS, type AssumptionValues } from './assumptions';
import type { ScenarioEvaluationBundle } from '@/services/contracts/ServiceAdapter';
import { useStudio, type DraftEdit, type StudioPathway, type TenureMode } from './studioStore';

export interface StudioSnapshot {
  /** Exact evaluated input for downstream version-bound workflows, retained across reloads. */
  evaluationInput?: SavedEvaluationInput;
  id: string;
  name: string;
  projectId: string;
  scenarioId: string;
  pathway: StudioPathway | null;
  revision: number;
  createdAt: string;
  edit: DraftEdit;
  /** Effective assumption values (default or override) at save time. */
  assumptions: AssumptionValues;
  horizonYears: number | null;
  policyVersionIds: string[];
  tariffVersionId: string | null;
  calculationVersion: string;
  result: ScenarioResult;
}

export interface DecisionReviewDraft {
  id: string;
  snapshotId: string;
  projectId: string;
  createdAt: string;
  status: 'DRAFT';
}

interface SnapshotState {
  snapshots: StudioSnapshot[];
  reviews: DecisionReviewDraft[];
  downstreamNoticesByProject: Record<string, string>;
  save: (s: Omit<StudioSnapshot, 'id' | 'createdAt'>) => StudioSnapshot;
  startReview: (snapshotId: string) => DecisionReviewDraft | null;
}

function deepFreeze<T>(o: T): T {
  if (o && typeof o === 'object' && !Object.isFrozen(o)) {
    Object.freeze(o);
    for (const v of Object.values(o as Record<string, unknown>)) deepFreeze(v);
  }
  return o;
}

let seq = 0;
const newId = (prefix: string) => `${prefix}-${Date.now().toString(36)}-${(++seq).toString(36)}`;
type SavedEvaluationInput = Pick<ScenarioEvaluationBundle, 'projectId' | 'scenarioId' | 'revision' | 'scenarioInput'>;
// Retain the session cache for compatibility; new snapshots also persist their exact inputs.
const savedEvaluationInputs = new Map<string, SavedEvaluationInput>();
export function readSavedEvaluationInput(snapshotId: string): SavedEvaluationInput | undefined {
  const saved = useSnapshots.getState().snapshots.find((snapshot) => snapshot.id === snapshotId);
  const source = savedEvaluationInputs.get(snapshotId) ?? saved?.evaluationInput;
  if (source && saved && (source.projectId !== saved.projectId || source.scenarioId !== saved.scenarioId || source.revision !== saved.revision)) return undefined;
  return source && structuredClone(source);
}

// NFR-022: Keep scenario snapshots and financial/evaluation inputs strictly in memory.
safeStorage.removeItem('enerpath-studio-snapshots');

export const useSnapshots = create<SnapshotState>((set, get) => ({
  snapshots: [],
  reviews: [],
  downstreamNoticesByProject: {},
  save: (input) => {
    const evaluation = useStudio.getState().evaluation;
    const bundle = evaluation.bundle;
    const captured = evaluation.result === input.result && bundle?.projectId === input.projectId &&
      bundle.scenarioId === input.scenarioId && bundle.revision === input.revision ? structuredClone({
        projectId: bundle.projectId, scenarioId: bundle.scenarioId, revision: bundle.revision, scenarioInput: bundle.scenarioInput,
      }) : undefined;
    // A restored copy must never inherit an unrelated version's evaluation input.
    const { evaluationInput: _previousCapture, ...snapshotInput } = input;
    const snap = deepFreeze({ ...structuredClone(snapshotInput), ...(captured ? { evaluationInput: captured } : {}), id: newId('SNAP'), createdAt: new Date().toISOString() });
    if (captured) savedEvaluationInputs.set(snap.id, captured);
    set((s) => ({ snapshots: [...s.snapshots, snap] }));
    return snap;
  },
  startReview: (snapshotId) => {
    const snap = get().snapshots.find((s) => s.id === snapshotId);
    if (!snap) return null;
    const existing = get().reviews.find((r) => r.snapshotId === snapshotId);
    if (existing) return existing;
    const review: DecisionReviewDraft = { id: newId('REVIEW'), snapshotId, projectId: snap.projectId, createdAt: new Date().toISOString(), status: 'DRAFT' };
    set((s) => ({ reviews: [...s.reviews, review] }));
    return review;
  },
}));

subscribe((event) => {
  if (
    event.type !== 'FINANCE_DECLINED' &&
    event.type !== 'QUOTE_CONFIRMED' &&
    event.type !== 'REVISION_APPROVED'
  ) {
    return;
  }
  const summary =
    event.type === 'FINANCE_DECLINED'
      ? `Financing declined (${event.scenarioId}): ${event.action}`
      : event.type === 'QUOTE_CONFIRMED'
        ? `Quote confirmed (${event.scenarioId}): ${event.action}`
        : `Internal expansion revision approved (${event.snapshotId}): ${event.action}`;
  useSnapshots.setState((s) => ({
    downstreamNoticesByProject: { ...s.downstreamNoticesByProject, [event.projectId]: summary },
  }));
});

registerReset('studio:snapshots', () => {
  savedEvaluationInputs.clear();
  safeStorage.removeItem('enerpath-studio-snapshots');
  useSnapshots.setState({ snapshots: [], reviews: [], downstreamNoticesByProject: {} });
});

// ---------------------------------------------------------------------------
// Comparison (FR-064)

export interface ComparisonColumn {
  id: string;
  name: string;
  revision: number;
  result: ScenarioResult;
  assumptions: AssumptionValues;
  horizonYears: number | null;
  tenure: TenureMode;
}

export interface ComparisonRow {
  label: string;
  values: (number | string | null)[];
  unit: string;
  differs: boolean;
}

const ROWS: [string, string, (c: ComparisonColumn) => number | string | null][] = [
  ['Pathway', '', (c) => c.result.scenarioId],
  ['DC capacity', 'kWp', (c) => c.result.capacityKwp.value],
  ['Annual generation', 'kWh', (c) => c.result.annualGenerationKwh.value],
  ['Grid import', 'kWh', (c) => c.result.gridImportKwh.value],
  ['On-site renewable share', '%', (c) => c.result.renewableSharePct.value],
  ['Upfront', 'RM', (c) => c.result.upfrontRm.value],
  ['Annual net cash flow', 'RM', (c) => c.result.annualNetRm.value],
  ['NPV', 'RM', (c) => c.result.npvRm.value],
  ['Simple payback', 'years', (c) => c.result.paybackYears.value],
  ['Screening', '', (c) => c.result.screening],
  ['Open blockers', '', (c) => c.result.blockers.filter((b) => b.status !== 'RESOLVED').length],
  ['Ownership what-if', '', (c) => (c.tenure === 'RECORDED' ? 'As recorded' : c.tenure === 'RENTED_NO_CONSENT' ? 'Rented, no consent' : 'Rented, simulated consent')],
];

export function compareColumns(cols: ComparisonColumn[]): { rows: ComparisonRow[]; warnings: string[] } {
  const rows = ROWS.map(([label, unit, get]) => {
    const values = cols.map(get);
    return { label, unit, values, differs: new Set(values.map((v) => JSON.stringify(v))).size > 1 };
  });
  const warnings: string[] = [];
  const horizons = new Set(cols.map((c) => c.horizonYears));
  if (horizons.size > 1) warnings.push(`Evaluation horizons differ (${[...horizons].map((h) => h ?? '?').join(' / ')} years): lifetime metrics are not directly comparable.`);
  for (const def of ASSUMPTIONS) {
    const vals = new Set(cols.map((c) => c.assumptions[def.key] ?? null));
    if (vals.size > 1) warnings.push(`${def.label} differs between versions. Each column uses its own assumptions; differences reflect that input as well as the design.`);
  }
  if (cols.some((c) => c.tenure !== 'RECORDED')) warnings.push('At least one version uses an ownership what-if, not the recorded ownership.');
  return { rows, warnings };
}

// ---------------------------------------------------------------------------
// Exact-version brief (FR-066)

export type BriefStatus = 'DRAFT' | 'SAVED_VERSION' | 'DECISION_REVIEW_DRAFT';

const esc = (v: unknown) => String(v ?? 'N/A').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);
const num = (v: number | null | undefined, d = 0) => (v === null || v === undefined || !Number.isFinite(v) ? 'N/A' : new Intl.NumberFormat('en-MY', { maximumFractionDigits: d, minimumFractionDigits: d }).format(v));

export interface BriefInput {
  status: BriefStatus;
  title: string;
  projectId: string;
  versionLabel: string;
  revision: number;
  result: ScenarioResult;
  assumptions: AssumptionValues;
  tenure: TenureMode;
  policyVersionIds: string[];
  tariffVersionId: string | null;
  generatedAt: string;
}

export function briefHtml(b: BriefInput): string {
  const r = b.result;
  const statusText = b.status === 'DRAFT' ? 'DRAFT: unsaved working version, not for decision' : b.status === 'SAVED_VERSION' ? 'Saved version (immutable)' : 'Decision review draft: not approved';
  const metrics: [string, string][] = [
    ['DC capacity', `${num(r.capacityKwp.value, 1)} kWp`],
    ['Annual generation', `${num(r.annualGenerationKwh.value)} kWh`],
    ['Self-used / export / curtailed', `${num(r.selfUseKwh.value)} / ${num(r.exportKwh.value)} / ${num(r.curtailmentKwh.value)} kWh`],
    ['Grid import', `${num(r.gridImportKwh.value)} kWh`],
    ['On-site renewable share', `${num(r.renewableSharePct.value, 1)}%`],
    ['Upfront', `RM${num(r.upfrontRm.value)}`],
    ['Annual net cash flow', `RM${num(r.annualNetRm.value)}`],
    ['NPV', `RM${num(r.npvRm.value)}`],
    ['Simple payback', r.paybackYears.value === null ? 'Not reached / N/A' : `${num(r.paybackYears.value, 1)} years`],
    ['Screening', `${r.screening.replace(/_/g, ' ')}${r.readyToCommit ? '' : ' · not ready to commit'}`],
  ];
  const assumptionRows = ASSUMPTIONS.map((d) => `<tr><th>${esc(d.label)}</th><td>${b.assumptions[d.key] === null || b.assumptions[d.key] === undefined ? 'unknown' : esc(`${+(b.assumptions[d.key]! * d.scale).toFixed(4)} ${d.unit}`)}</td></tr>`).join('');
  const blockers = r.blockers.filter((x) => x.status !== 'RESOLVED');
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>${esc(b.title)}</title><style>@page{size:A4;margin:14mm}body{font:12px system-ui;color:#0f1a13;max-width:820px;margin:24px auto;padding:12px}h1{font-size:22px;margin:6px 0}h2{font-size:14px;margin:16px 0 4px}.status{display:inline-block;padding:3px 8px;border-radius:6px;font-weight:600;background:${b.status === 'SAVED_VERSION' ? '#e7f6ec' : '#fff4d6'}}table{width:100%;border-collapse:collapse}th,td{padding:5px 6px;border-bottom:1px solid #dce2df;text-align:left;vertical-align:top}th{font-weight:500;width:45%}p,li{font-size:11px;color:#4b574f;line-height:1.5}</style></head><body>
<small>MAICOALJIAKSUN · DEMO · SYNTHETIC DATA</small><h1>${esc(b.title)}</h1>
<p><span class="status">${esc(statusText)}</span></p>
<p>${esc(b.projectId)} · ${esc(r.scenarioId)} · ${esc(b.versionLabel)} · revision ${b.revision} · ownership ${esc(b.tenure === 'RECORDED' ? 'as recorded' : `what-if (${b.tenure.toLowerCase().replace(/_/g, ' ')})`)} · generated ${esc(b.generatedAt)}</p>
<h2>Results</h2><table>${metrics.map(([k, v]) => `<tr><th>${esc(k)}</th><td>${esc(v)}</td></tr>`).join('')}</table>
<h2>Assumptions</h2><table>${assumptionRows}</table>
<h2>Unresolved blockers (${blockers.length})</h2>${blockers.length ? `<ul>${blockers.map((x) => `<li><strong>${esc(x.category)}</strong> (${esc(x.severity.toLowerCase())}, owner ${esc(x.ownerRole.toLowerCase())}): ${esc(x.requiredEvidence.join('; '))}</li>`).join('')}</ul>` : '<p>None recorded for this version.</p>'}
<h2>Versions</h2><p>Calculation ${esc(r.calculationVersion)} · policy ${esc(b.policyVersionIds.join(', ') || 'N/A')} · tariff ${esc(b.tariffVersionId ?? 'N/A')} · evaluated ${esc(r.evaluatedAt)}</p>
${r.limitations.map((l) => `<p>${esc(l)}</p>`).join('')}
<p>Indicative screening on synthetic data. Not an engineering design, bank offer, tariff decision or regulatory approval. No external application or contract has been submitted.</p>
</body></html>`;
}

export function downloadHtml(filename: string, html: string) {
  const url = URL.createObjectURL(new Blob([html], { type: 'text/html' }));
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
