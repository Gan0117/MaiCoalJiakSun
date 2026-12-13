/** P03 presentation draft; supported edits use the shared typed P02 engine and memory-only draft contract. */
import { create } from 'zustand';
import type { ConsentState, Ownership, ScenarioResult } from '@/contracts/domain';
import type { SceneModel } from '@/features/gis/buildingModel';
import { services } from '@/services';
import { GOLDEN_INPUT_HASH, type ScenarioDraftInput, type ScenarioEvaluationBundle } from '@/services/contracts/ServiceAdapter';
import { applyAssessmentDraft } from '@/services/p02/assessmentMapping';
import { useAssessment } from '@/stores/assessment';
import { useProjects } from '@/stores/projects';
import { clearScenarioDraft, readScenarioDraft, saveScenarioDraft } from '@/stores/p02Drafts';
import { evaluateSharedScenario, hashScenarioInputs } from '@/stores/p02Evaluation';
import { currentResetGeneration, registerReset } from '@/stores/reset';
import { asPanelLayout, blockingReason, canonicalLayout, groupRot, MAX_BLOCK_M, nextPanelId, panelBlocks, panelGaps, panelRect, panelSize, sameLayout, snapCentre, snapDelta, capacityKwp, type PanelLayout, type PlacedPanel } from './layout';
import { adviceText, bestSpots, checkLayout, DEFAULT_LATITUDE, HEAVY_SHADE_BELOW, panelAccess, PanelIndex, reasonText, SHADED_BELOW, walkwayGrid } from './placement';
import { applyAssumptions, explainChange, readAssumptions, ASSUMPTIONS, type AssumptionKey, type AssumptionValues, type ChangeExplanation } from './assumptions';

/** One undoable draft state (FR-053): layout, assumption overrides and ownership what-if. */
export interface DraftEdit {
  layout: PanelLayout | null;
  overrides: AssumptionValues;
  tenure: TenureMode;
}

const HISTORY_LIMIT = 50;

export type PathwayKind = 'BASELINE' | 'ROOFTOP_OWNED' | 'ROOFTOP_PPA' | 'PROCUREMENT';

export interface StudioPathway {
  id: string;
  kind: PathwayKind;
  label: string;
  /** Canonical panel count for this pathway's fixture scenario. */
  canonicalPanels: number;
}

/**
 * FR-059 ownership what-if. RECORDED uses the project's recorded ownership and
 * consent. The rented modes are Studio-only hypotheticals: they change the
 * evaluated input but never the saved draft or the actual consent record (FR-045).
 */
export type TenureMode = 'RECORDED' | 'RENTED_NO_CONSENT' | 'RENTED_SIMULATED_CONSENT';

/** Apply a tenure what-if to a copy of the scenario input. Returns the input unchanged for RECORDED. */
export function applyTenure(input: ScenarioDraftInput, tenure: TenureMode): ScenarioDraftInput {
  if (tenure === 'RECORDED') return input;
  const next = structuredClone(input);
  next.policyInput.ownership = 'RENTED';
  // "No consent" = not yet given (PENDING), which screens as conditional, not as a universal exclusion.
  next.policyInput.consent = tenure === 'RENTED_SIMULATED_CONSENT' ? 'GRANTED' : 'PENDING';
  // A simulated grant is never verified property-rights evidence.
  next.policyInput.propertyRightsVerified = false;
  next.inputLimitations = [...(next.inputLimitations ?? []), tenure === 'RENTED_SIMULATED_CONSENT'
    ? 'Hypothetical: rented site with simulated owner consent. The actual consent record is unchanged.'
    : 'Hypothetical: rented site without owner consent.'];
  return next;
}

export type EvalStatus = 'idle' | 'pending' | 'computed' | 'fixture' | 'unsupported' | 'error';

export interface EvalState {
  status: EvalStatus;
  /** Revision this state belongs to. */
  revision: number;
  result: ScenarioResult | null;
  note: string;
  /** Full typed evaluation (policy traces, finance, blockers) when the engine computed one. */
  bundle?: ScenarioEvaluationBundle;
  /** Tenure what-if this evaluation was run under. */
  tenure?: TenureMode;
}

interface StudioState {
  projectId: string | null;
  model: SceneModel | null;
  moduleW: number;
  pathway: StudioPathway | null;
  layout: PanelLayout | null;
  /** Site latitude for the sun-access check. */
  latitude: number;
  revision: number;
  evaluation: EvalState;
  /** Selected panel ids. */
  selection: string[];
  /** Layout being dragged (preview only, not committed). */
  dragPreview: PanelLayout | null;
  /** Last rejected edit, for user feedback. */
  rejection: string | null;
  /** Non-blocking advice about the last edit (shade, walkway). */
  advisory: string | null;
  /** Place mode: clicks on the roof add a panel. */
  placeMode: boolean;
  placeRot: 0 | 90;
  /** Snap to the installer grid (rails and row spacing of the canonical layout). */
  gridSnap: boolean;
  /** What a click or drop adds: one module, or a mounting table of cols × rows modules. */
  placeGroup: PanelGroup;
  /** Modules following the pointer in place mode or while dragging in from the tray. */
  ghost: Ghost | null;
  setPlaceMode: (on: boolean) => void;
  setPlaceGroup: (g: PanelGroup) => void;
  /** Select every panel in the same table (touching block) as this one. */
  selectBlockOf: (id: string) => void;
  setPlaceRot: (r: 0 | 90) => void;
  setGridSnap: (on: boolean) => void;
  /** Show where a panel would go at this roof point (or hide with null). */
  hoverPlace: (x: number | null, z?: number) => void;
  /** Add the current group (module or table) centred at this roof point (snapped). */
  placePanel: (x: number, z: number) => boolean;
  setSelection: (ids: string[]) => void;
  toggleSelected: (id: string) => void;
  /** Preview moving the given panels by a raw delta. */
  previewMove: (ids: string[], dx: number, dz: number) => void;
  /** Commit the current preview. */
  commitPreview: () => boolean;
  nudgeSelected: (dx: number, dz: number) => boolean;
  removeSelected: () => void;
  rotateSelected: () => boolean;
  selectShaded: () => void;
  /** Fill free, sunny grid spots up to `total` panels (all that fit when omitted). */
  fillBest: (total?: number) => boolean;
  /** Set the panel count: add the sunniest free spots or remove the most shaded panels. */
  setPanelCount: (n: number) => boolean;
  clearPanels: () => void;
  /** Open walkway columns / rows in blocks longer than MAX_BLOCK_M (removes the modules in the way). */
  addWalkways: () => boolean;
  /** Put a saved design on the roof (undoable); clears the selection, whose ids would point at other panels. */
  openLayout: (l: PanelLayout, name: string) => boolean;
  tenure: TenureMode;
  /** Ownership and consent as recorded on the project, before any what-if. */
  recorded: { ownership: Ownership; consent: ConsentState } | null;
  setTenure: (t: TenureMode) => void;
  /** Assumption overrides for this draft (FR-060). */
  overrides: AssumptionValues;
  /** Default assumption values from the unedited scenario input. */
  assumptionBase: AssumptionValues;
  past: DraftEdit[];
  future: DraftEdit[];
  /** Description of the last edit, for the change explanation. */
  lastEdit: string;
  /** Last successfully evaluated result, used as the "before" of the next explanation. */
  lastResult: ScenarioResult | null;
  explanation: ChangeExplanation | null;
  setAssumption: (k: AssumptionKey, v: number | null) => void;
  resetAssumptions: () => void;
  undo: () => void;
  redo: () => void;
  /** Load a saved version into the draft (the saved version itself is never changed). */
  restore: (p: StudioPathway | null, edit: DraftEdit, label: string) => void;
  init: (projectId: string, model: SceneModel, moduleW: number, latitude?: number) => void;
  selectPathway: (p: StudioPathway | null) => void;
  setDragPreview: (l: PanelLayout | null) => void;
  /** Commit a layout edit if valid. Returns false and keeps the last valid layout otherwise. */
  commitLayout: (l: PanelLayout, reason?: string, label?: string) => boolean;
  resetDraft: () => void;
  evaluate: () => Promise<void>;
}

let evaluationSequence = 0;
let lastPreviewKey = '';

/** Re-check the ghost against the new layout, so it never shows a stale verdict after an edit. */
function refreshGhost(get: () => StudioState) {
  const g = get().ghost;
  if (g) get().hoverPlace(g.at.x, g.at.z);
}
/** Which project/scenario the captured assumption defaults belong to. */
let baseKey = '';

const idleEval: EvalState = { status: 'idle', revision: 0, result: null, note: '' };

export function isGoldenDraft(s: Pick<StudioState, 'pathway' | 'layout' | 'model'>): boolean {
  if (!s.model) return false;
  if (!s.pathway || s.pathway.kind === 'BASELINE' || s.pathway.kind === 'PROCUREMENT') return s.layout === null;
  return !!s.layout && sameLayout(s.layout, canonicalLayout(s.model, s.pathway.canonicalPanels));
}

export function scenarioIdFor(p: StudioPathway | null): string {
  return p?.id ?? 'P-BASE';
}

function draftOf(s: Pick<StudioState, 'layout' | 'overrides' | 'tenure'>): DraftEdit {
  return { layout: s.layout, overrides: s.overrides, tenure: s.tenure };
}

export interface PanelGroup { cols: number; rows: number }
export interface Ghost {
  x: number; z: number; rot: 0 | 90;
  /** Pointer position the ghost was computed for, and the layout it was checked against. */
  at: { x: number; z: number };
  forLayout: PanelLayout;
  cells: { x: number; z: number; blocked: boolean; access: number }[];
  /** Why the group cannot go here, or null. */
  reason: string | null;
  /** Mean sun access over the group's modules. */
  access: number;
}

/** Module centres for a group centred near (x, z), laid on the installer grid. */
function groupCells(m: SceneModel, x: number, z: number, rot: 0 | 90, g: PanelGroup, grid: boolean): { x: number; z: number }[] {
  const [sx, sz] = panelSize(m, rot);
  const [gx, gz] = panelGaps(m);
  const px = sx + gx, pz = sz + gz;
  const [fx, fz] = snapCentre(m, x - ((g.cols - 1) / 2) * px, z - ((g.rows - 1) / 2) * pz, rot, grid);
  const out: { x: number; z: number }[] = [];
  for (let r = 0; r < g.rows; r++) for (let c = 0; c < g.cols; c++) out.push({ x: fx + c * px, z: fz + r * pz });
  return out;
}

function describeGroup(m: SceneModel, l: PanelLayout, cells: { x: number; z: number }[], rot: 0 | 90, lat: number, at: { x: number; z: number }): Ghost {
  let reason: string | null = null;
  let sum = 0;
  const taken = new PanelIndex(l.panels);
  const out = cells.map((c) => {
    const p = { ...c, rot };
    const r = blockingReason(m, p, taken.near(p));
    if (r && !reason) reason = reasonText(m, r);
    const access = r === 'OFF_ROOF' ? 0 : panelAccess(m, p, lat);
    sum += access;
    return { ...c, blocked: !!r, access };
  });
  const cx = (cells[0].x + cells[cells.length - 1].x) / 2, cz = (cells[0].z + cells[cells.length - 1].z) / 2;
  return { x: cx, z: cz, rot, at, forLayout: l, cells: out, reason, access: sum / cells.length };
}

export const useStudio = create<StudioState>((set, get) => ({
  projectId: null,
  model: null,
  moduleW: 500,
  pathway: null,
  layout: null,
  latitude: DEFAULT_LATITUDE,
  revision: 0,
  evaluation: idleEval,
  selection: [],
  dragPreview: null,
  rejection: null,
  advisory: null,
  placeMode: false,
  placeRot: 0,
  placeGroup: { cols: 1, rows: 1 },
  gridSnap: true,
  ghost: null,
  tenure: 'RECORDED',
  recorded: null,
  overrides: {},
  assumptionBase: {},
  past: [],
  future: [],
  lastEdit: 'Opened the original factory',
  lastResult: null,
  explanation: null,

  setTenure: (tenure) => {
    if (get().tenure === tenure) return;
    const label = { RECORDED: 'as recorded', RENTED_NO_CONSENT: 'rented, no consent', RENTED_SIMULATED_CONSENT: 'rented, simulated consent' }[tenure];
    set((s) => ({ past: [...s.past, draftOf(s)].slice(-HISTORY_LIMIT), future: [], tenure, revision: s.revision + 1, lastEdit: `Ownership what-if: ${label}` }));
    void get().evaluate();
  },

  setAssumption: (k, v) => {
    const def = ASSUMPTIONS.find((d) => d.key === k)!;
    const s0 = get();
    const before = s0.overrides[k] !== undefined ? s0.overrides[k] : s0.assumptionBase[k];
    const overrides = { ...s0.overrides };
    if (v === null) delete overrides[k];
    else overrides[k] = v;
    const after = v ?? s0.assumptionBase[k];
    const fmt = (x: number | null | undefined) => (x === null || x === undefined ? 'unknown' : `${+(x * def.scale).toFixed(4)} ${def.unit}`);
    set((s) => ({ past: [...s.past, draftOf(s)].slice(-HISTORY_LIMIT), future: [], overrides, revision: s.revision + 1,
      lastEdit: v === null ? `${def.label} reset to default (${fmt(after)})` : `${def.label} ${fmt(before)} to ${fmt(after)}` }));
    void get().evaluate();
  },

  resetAssumptions: () => {
    if (Object.keys(get().overrides).length === 0) return;
    set((s) => ({ past: [...s.past, draftOf(s)].slice(-HISTORY_LIMIT), future: [], overrides: {}, revision: s.revision + 1, lastEdit: 'All assumptions reset to defaults' }));
    void get().evaluate();
  },

  undo: () => {
    const s = get();
    const prev = s.past[s.past.length - 1];
    if (!prev) return;
    set({ past: s.past.slice(0, -1), future: [draftOf(s), ...s.future], ...prev, revision: s.revision + 1, dragPreview: null, rejection: null, advisory: null, selection: [], lastEdit: 'Undo' });
    refreshGhost(get);
    void get().evaluate();
  },

  redo: () => {
    const s = get();
    const next = s.future[0];
    if (!next) return;
    set({ future: s.future.slice(1), past: [...s.past, draftOf(s)], ...next, revision: s.revision + 1, dragPreview: null, rejection: null, advisory: null, selection: [], lastEdit: 'Redo' });
    refreshGhost(get);
    void get().evaluate();
  },

  setPlaceMode: (placeMode) => set({ placeMode, ghost: null, rejection: null }),
  setPlaceRot: (placeRot) => set({ placeRot }),
  setGridSnap: (gridSnap) => set({ gridSnap }),

  setPlaceGroup: (placeGroup) => set({ placeGroup, ghost: null }),

  selectBlockOf: (id) => {
    const { model, layout } = get();
    if (!model || !layout) return;
    const { blockOf } = panelBlocks(model, layout.panels);
    const i = layout.panels.findIndex((p) => p.id === id);
    if (i < 0) return;
    set({ selection: layout.panels.filter((_, k) => blockOf[k] === blockOf[i]).map((p) => p.id) });
  },

  hoverPlace: (x, z) => {
    const { model, layout, placeRot, placeGroup, gridSnap, latitude } = get();
    if (!model || x === null || z === undefined || !layout) { if (get().ghost) set({ ghost: null }); return; }
    const cells = groupCells(model, x, z, placeRot, placeGroup, gridSnap);
    const g = get().ghost;
    if (g && g.forLayout === layout && g.cells.length === cells.length && Math.abs(g.cells[0].x - cells[0].x) < 1e-6 && Math.abs(g.cells[0].z - cells[0].z) < 1e-6 && g.rot === placeRot) return;
    set({ ghost: describeGroup(model, layout, cells, placeRot, latitude, { x, z }) });
  },

  placePanel: (x, z) => {
    const { model, layout, placeRot, placeGroup, gridSnap, latitude } = get();
    if (!model || !layout) return false;
    const cells = groupCells(model, x, z, placeRot, placeGroup, gridSnap);
    const gh = describeGroup(model, layout, cells, placeRot, latitude, { x, z });
    const n = cells.length;
    const what = n === 1 ? 'Panel' : `${placeGroup.cols} × ${placeGroup.rows} table`;
    if (gh.reason) {
      const blocked = gh.cells.filter((c) => c.blocked).length;
      set({ rejection: `${what} not placed. ${n > 1 ? `${blocked} of ${n} modules: ` : ''}${gh.reason}`, advisory: null });
      return false;
    }
    let id = Number(nextPanelId(layout).slice(3));
    const added: PlacedPanel[] = cells.map((c) => ({ id: `PV-${id++}`, x: c.x, z: c.z, rot: placeRot }));
    const ok = get().commitLayout({ panels: [...layout.panels, ...added] }, undefined,
      n === 1 ? `Placed panel ${added[0].id}` : `Placed a ${placeGroup.cols} × ${placeGroup.rows} table (${n} modules)`);
    if (ok) {
      const shaded = gh.cells.filter((c) => c.access < SHADED_BELOW).length;
      set({ selection: added.map((p) => p.id), advisory: shaded
        ? (n === 1 ? adviceText(gh.access < HEAVY_SHADE_BELOW ? 'HEAVY_SHADE' : 'SHADED', gh.access) : `${shaded} of ${n} modules are partly shaded (sun access ${Math.round(gh.access * 100)}% on average). Move the table away from the parapet or plant if you can.`)
        : get().advisory });
    }
    return ok;
  },

  setSelection: (selection) => set({ selection }),
  toggleSelected: (id) => set((s) => ({ selection: s.selection.includes(id) ? s.selection.filter((x) => x !== id) : [...s.selection, id] })),

  previewMove: (ids, dx, dz) => {
    const { model, layout, gridSnap } = get();
    if (!model || !layout) return;
    const moving = new Set(ids);
    const [mx, mz] = snapDelta(model, dx, dz, gridSnap, groupRot(layout.panels.filter((p) => moving.has(p.id))));
    // Skip identical previews: with snapping most pointer moves do not change the snapped position.
    const key = `${ids.length}:${ids[0]}:${mx.toFixed(3)}:${mz.toFixed(3)}`;
    if (get().dragPreview && key === lastPreviewKey) return;
    lastPreviewKey = key;
    set({ dragPreview: { panels: layout.panels.map((p) => (moving.has(p.id) ? { ...p, x: p.x + mx, z: p.z + mz } : p)) } });
  },

  commitPreview: () => {
    const { dragPreview, selection } = get();
    if (!dragPreview) return false;
    const n = selection.length;
    return get().commitLayout(dragPreview, n > 1 ? `${n} panels not moved.` : 'Panel not moved.', n > 1 ? `Moved ${n} panels` : `Moved panel ${selection[0] ?? ''}`.trim());
  },

  nudgeSelected: (dx, dz) => {
    const { model, layout, selection } = get();
    if (!model || !layout || !selection.length) return false;
    const moving = new Set(selection);
    return get().commitLayout({ panels: layout.panels.map((p) => (moving.has(p.id) ? { ...p, x: p.x + dx, z: p.z + dz } : p)) }, 'Not moved.', `Nudged ${selection.length} panel${selection.length === 1 ? '' : 's'}`);
  },

  removeSelected: () => {
    const { layout, selection } = get();
    if (!layout || !selection.length) return;
    const gone = new Set(selection);
    get().commitLayout({ panels: layout.panels.filter((p) => !gone.has(p.id)) }, undefined, `Removed ${selection.length} panel${selection.length === 1 ? '' : 's'}`);
    set({ selection: [] });
  },

  rotateSelected: () => {
    const { model, layout, selection, gridSnap } = get();
    if (!model || !layout || !selection.length) return false;
    const turning = new Set(selection);
    // Turn the selection as one rigid table, 90° about the centre of its bounds: a row of
    // portrait modules becomes a column of landscape ones, with the same gaps. Turning
    // twice returns every module to where it was.
    let x0 = Infinity, z0 = Infinity, x1 = -Infinity, z1 = -Infinity;
    for (const p of layout.panels) if (turning.has(p.id)) {
      const r = panelRect(model, p);
      x0 = Math.min(x0, r[0]); z0 = Math.min(z0, r[1]); x1 = Math.max(x1, r[2]); z1 = Math.max(z1, r[3]);
    }
    const cx = (x0 + x1) / 2, cz = (z0 + z1) / 2;
    void gridSnap;
    const panels = layout.panels.map((p) => (turning.has(p.id)
      ? { ...p, x: cx - (p.z - cz), z: cz + (p.x - cx), rot: p.rot === 0 ? 90 : 0 } as PlacedPanel
      : p));
    return get().commitLayout({ panels }, 'Not rotated.', `Rotated ${selection.length} panel${selection.length === 1 ? '' : 's'} to ${panels.find((p) => turning.has(p.id))!.rot === 90 ? 'landscape' : 'portrait'}`);
  },

  selectShaded: () => {
    const { model, layout, latitude } = get();
    if (!model || !layout) return;
    const check = checkLayout(model, layout, latitude);
    set({ selection: layout.panels.filter((_, i) => check.shadedPanels.has(i)).map((p) => p.id) });
  },

  fillBest: (total) => {
    const { model, layout, latitude } = get();
    if (!model || !layout) return false;
    const want = total === undefined ? Infinity : total - layout.panels.length;
    if (want <= 0) return false;
    const spots = bestSpots(model, layout, want === Infinity ? 100_000 : want, latitude);
    if (!spots.length) { set({ rejection: 'No free sunny spot is left on the usable roof.', advisory: null }); return false; }
    let id = Number(nextPanelId(layout).slice(3));
    const next: PanelLayout = { panels: [...layout.panels, ...spots.map((s) => ({ ...s, id: `PV-${id++}` }))] };
    const short = want !== Infinity && spots.length < want;
    const ok = get().commitLayout(next, undefined, `Added ${spots.length} panel${spots.length === 1 ? '' : 's'} on the sunniest free spots`);
    if (ok && short) set({ advisory: `Only ${spots.length} more panel${spots.length === 1 ? '' : 's'} fit on unshaded, free roof (walkways kept every 40 m).` });
    return ok;
  },

  setPanelCount: (n) => {
    const { model, layout, latitude } = get();
    if (!model || !layout) return false;
    const have = layout.panels.length;
    if (n === have) return true;
    if (n > have) return get().fillBest(n);
    // Remove the most shaded first, then the last placed.
    const ranked = layout.panels.map((p, i) => ({ p, i, a: panelAccess(model, p, latitude) })).sort((x, y) => x.a - y.a || y.i - x.i);
    const gone = new Set(ranked.slice(0, have - n).map((r) => r.p.id));
    return get().commitLayout({ panels: layout.panels.filter((p) => !gone.has(p.id)) }, undefined, `Panels ${have} to ${n} (most shaded removed first)`);
  },

  clearPanels: () => {
    const { layout } = get();
    if (!layout?.panels.length) return;
    get().commitLayout({ panels: [] }, undefined, 'Removed all panels');
    set({ selection: [] });
  },

  addWalkways: () => {
    const { model, layout } = get();
    if (!model || !layout) return false;
    const { everyCol, everyRow } = walkwayGrid(model);
    const [rx0, rz0] = model.roofRect;
    let panels = layout.panels;
    // Cut each oversize block along the walkway column / row that auto-fill keeps free,
    // so a later auto-fill does not fill the walkway again.
    for (let guard = 0; guard < 24; guard++) {
      const { blockOf, bounds } = panelBlocks(model, panels);
      const k = bounds.findIndex((b) => b[2] - b[0] > MAX_BLOCK_M || b[3] - b[1] > MAX_BLOCK_M);
      if (k < 0) break;
      const b = bounds[k];
      const wide = b[2] - b[0] > MAX_BLOCK_M;
      const pitch = wide ? model.pitchX : model.pitchZ, every = wide ? everyCol : everyRow, origin = wide ? rx0 : rz0;
      const lo = wide ? b[0] : b[1], hi = wide ? b[2] : b[3], mid = (lo + hi) / 2;
      let best: number | null = null;
      for (let i = every - 1; origin + i * pitch < hi; i += every) {
        const a = origin + i * pitch, c = a + pitch;
        if (c > lo && a < hi && (best === null || Math.abs(a + pitch / 2 - mid) < Math.abs(best + pitch / 2 - mid))) best = a;
      }
      if (best === null) break;
      const a = best + 0.01, c = best + pitch - 0.01;
      const before = panels.length;
      panels = panels.filter((p, i) => {
        if (blockOf[i] !== k) return true;
        const r = panelRect(model, p);
        return wide ? !(r[0] < c && r[2] > a) : !(r[1] < c && r[3] > a);
      });
      if (panels.length === before) break;
    }
    const removed = layout.panels.length - panels.length;
    if (!removed) { set({ advisory: 'No walkway could be opened automatically. Move or remove a column of panels to split the block.', rejection: null }); return false; }
    const ok = get().commitLayout({ panels }, undefined, `Opened walkways (${removed} modules removed)`);
    if (ok) set({ selection: [], advisory: `Opened walkways by removing ${removed} module${removed === 1 ? '' : 's'}. Auto-fill adds panels elsewhere and keeps the walkways free.` });
    return ok;
  },

  openLayout: (l, name) => {
    set({ selection: [] });
    return get().commitLayout(l, `Could not open "${name}".`, `Opened design "${name}"`);
  },

  restore: (p, edit, label) => {
    const prior = get();
    const samePath = scenarioIdFor(prior.pathway) === scenarioIdFor(p);
    const undoTo = samePath ? [...prior.past, draftOf(prior)].slice(-HISTORY_LIMIT) : [];
    get().selectPathway(p);
    // Undo can return to the pre-restore draft when the pathway is unchanged.
    set((s) => ({ past: undoTo, future: [], ...structuredClone(edit), layout: s.model ? asPanelLayout(s.model, edit.layout) : null, selection: [], revision: s.revision + 1, lastEdit: label }));
    void get().evaluate();
  },

  init: (projectId, model, moduleW, latitude = DEFAULT_LATITUDE) => {
    if (get().projectId === projectId && get().model) { get().selectPathway(get().pathway); return; }
    baseKey = '';
    set({ projectId, model, moduleW, latitude, pathway: null, layout: null, revision: 1, evaluation: idleEval, selection: [], dragPreview: null, rejection: null, advisory: null, placeMode: false, ghost: null, tenure: 'RECORDED', recorded: null, overrides: {}, past: [], future: [], lastEdit: 'Opened the original factory', lastResult: null, explanation: null });
    void get().evaluate();
  },

  selectPathway: (p) => {
    const { model } = get();
    if (!model) return;
    if (get().projectId) useProjects.getState().selectScenario(get().projectId!, scenarioIdFor(p));
    baseKey = '';
    const saved = get().projectId && p ? readScenarioDraft(get().projectId!, p.id)?.input : undefined;
    const count = saved?.financeInput.energy.generation.capacityKwp;
    const panels = typeof count === 'number' ? Math.round(count * 1000 / get().moduleW) : p?.canonicalPanels;
    const rooftop = !!p && (p.kind === 'ROOFTOP_OWNED' || p.kind === 'ROOFTOP_PPA');
    const savedPanels = saved?.layoutDraft?.panels;
    // A saved draft keeps every panel where the user put it.
    const layout: PanelLayout | null = !rooftop ? null : savedPanels?.length
      ? { panels: savedPanels.map((q, i) => ({ id: q.id.replace(/^PV-STUDIO-/, 'PV-') || `PV-${i + 1}`, x: q.x, z: q.z, rot: Math.abs(Math.round((q.rotationDeg ?? 0) / 90)) % 2 === 1 ? 90 : 0 })) }
      : canonicalLayout(model, panels);
    // Overrides and the tenure what-if belong to one pathway's draft: its saved draft already
    // carries the overridden values, so they must not follow the user to another pathway.
    set((s) => ({ pathway: p, layout, overrides: {}, tenure: 'RECORDED', revision: s.revision + 1, selection: [], dragPreview: null, rejection: null, advisory: null, ghost: null, placeMode: false, past: [], future: [],
      lastEdit: p ? `Selected pathway ${p.id}` : 'Returned to the original baseline' }));
    void get().evaluate();
  },

  setDragPreview: (l) => set({ dragPreview: l }),

  commitLayout: (l, reason, label) => {
    const { model, layout, latitude } = get();
    if (!model) return false;
    const check = checkLayout(model, l, latitude);
    if (!check.valid) {
      const first = check.status.find((x) => x.blocking)?.blocking;
      set({ dragPreview: null, advisory: null, rejection: `${reason ?? 'Not placed.'} ${first ? reasonText(model, first) : ''} The last valid layout was kept.`.trim() });
      return false;
    }
    if (layout && sameLayout(layout, l)) {
      set({ dragPreview: null });
      return true;
    }
    const n0 = layout?.panels.length ?? 0, n1 = l.panels.length;
    const desc = label ?? (n0 !== n1 ? `Panels ${n0} to ${n1}` : 'Moved panels');
    const shaded = check.counts.SHADED + check.counts.HEAVY_SHADE;
    const advisory = shaded ? `${shaded} panel${shaded === 1 ? ' is' : 's are'} shaded by the parapet or rooftop plant and will produce less. Use “Select shaded” to review them.`
      : check.oversizeBlocks.length ? adviceText('NEEDS_WALKWAY') : null;
    const ids = new Set(l.panels.map((p) => p.id));
    set((s) => ({ layout: l, revision: s.revision + 1, dragPreview: null, rejection: null, advisory, selection: s.selection.filter((id) => ids.has(id)), past: [...s.past, draftOf(s)].slice(-HISTORY_LIMIT), future: [], lastEdit: desc }));
    refreshGhost(get);
    void get().evaluate();
    return true;
  },

  resetDraft: () => {
    const { pathway, projectId } = get();
    if (projectId) clearScenarioDraft(projectId, scenarioIdFor(pathway));
    set({ tenure: 'RECORDED', overrides: {} });
    get().selectPathway(pathway);
    set({ lastEdit: 'Reset the draft to the canonical scenario' });
  },

  evaluate: async () => {
    const s = get();
    if (!s.projectId || !s.model) return;
    const requestId = ++evaluationSequence;
    const generation = currentResetGeneration();
    const scenarioId = scenarioIdFor(s.pathway);
    const tenure = s.tenure;
    const overrides = s.overrides;
    const edit = s.lastEdit;
    const before = s.lastResult;
    let revision = s.revision;
    const current = () => requestId === evaluationSequence && generation === currentResetGeneration() && get().projectId === s.projectId && get().revision === revision && scenarioIdFor(get().pathway) === scenarioId;
    set({ evaluation: { status: 'pending', revision, result: null, note: '' } });
    try {
      const base = await services.getScenarioDraft(s.projectId, scenarioId);
      const assessment = useAssessment.getState().drafts[s.projectId];
      const futureCases = await services.getFutureDemandCases(s.projectId);
      if (!current()) return;
      const shared = readScenarioDraft(s.projectId, scenarioId);
      const mapped = base && assessment ? applyAssessmentDraft(base, assessment, futureCases) : base;
      const input = shared?.input ?? mapped;
      const assessmentEdited = !!assessment && (Object.values(assessment.answers).some(a => a.origin === 'USER' || a.original) || assessment.tasks.some(t => t.override));
      // Defaults are captured once per pathway selection from the draft as it stood
      // (including edits made in Finance Hub), so Studio overrides and resets never
      // clobber another screen's values.
      let assumptionBase = get().assumptionBase;
      if (input && baseKey !== `${s.projectId}::${scenarioId}`) {
        assumptionBase = readAssumptions(input);
        baseKey = `${s.projectId}::${scenarioId}`;
      }
      if (input) set({ recorded: { ownership: input.policyInput.ownership, consent: input.policyInput.consent }, assumptionBase });
      const hasOverrides = Object.keys(overrides).length > 0;
      if (input && (hasOverrides || shared)) applyAssumptions(input, assumptionBase, overrides);
      // `edited` drafts are saved for other screens; a tenure what-if is evaluated but never saved.
      const edited = !isGoldenDraft(s) || !!shared || assessmentEdited || hasOverrides;
      const computed = edited || tenure !== 'RECORDED';
      if (edited && input && s.layout) {
        const capacity = capacityKwp(s.layout.panels.length, s.moduleW);
        const old = input.financeInput.energy.generation.capacityKwp ?? 0;
        const ratio = old > 0 ? (input.financeInput.energy.inverterCapacityKwac ?? old * 0.9) / old : 0.9;
        input.financeInput.energy.generation.capacityKwp = capacity;
        input.financeInput.energy.inverterCapacityKwac = capacity * ratio;
        input.policyInput.acCapacityKw = capacity * ratio;
        if (old !== capacity) input.financeInput.systemCapexRm = undefined;
        input.layoutDraft = { geometryId: s.model.geometryId, moduleW: s.moduleW, panels: s.layout.panels.map((p) => ({
          id: `PV-STUDIO-${p.id.replace(/^PV-/, '')}`, x: p.x, y: s.model!.roofY + 0.15, z: p.z, rotationDeg: p.rot,
        })) };
      }
      if (edited && input) {
        const record = saveScenarioDraft(s.projectId, scenarioId, input, revision);
        revision = record.revision;
        set({ revision, evaluation: { status: 'pending', revision, result: null, note: '' } });
      }
      const evalInput = computed && input ? applyTenure(input, tenure) : undefined;
      const res = await evaluateSharedScenario({ projectId: s.projectId, scenarioId, revision,
        inputHash: evalInput ? hashScenarioInputs(evalInput) : GOLDEN_INPUT_HASH,
        scenarioInput: evalInput,
      });
      if (!current()) return;
      if (!res) throw new Error('Evaluation could not be accepted. Retry the current draft.');
      let bundle = res.evaluation;
      if (!bundle && res.source === 'FIXTURE' && input) {
        // The canonical fixture carries headline results only. For timelines and
        // the finance breakdown, run the typed engine on the same unedited input.
        const detail = await services.evaluateScenario({ projectId: s.projectId, scenarioId, revision, inputHash: hashScenarioInputs(input), scenarioInput: input }).catch(() => null);
        if (!current()) return;
        bundle = detail?.evaluation;
      }
      const status = res.source === 'COMPUTED' ? 'computed' : res.source === 'FIXTURE' ? 'fixture' : 'unsupported';
      set({ evaluation: { status, revision, result: res.result, note: res.note, bundle, tenure },
        ...(res.result ? { lastResult: res.result, explanation: explainChange(before, res.result, edit) } : {}) });
    } catch (e) {
      if (!current()) return;
      set({ evaluation: { status: 'error', revision, result: null, note: e instanceof Error ? e.message : 'Evaluation failed.' } });
    }
  },
}));


registerReset('studio', () =>
  useStudio.setState({ projectId: null, model: null, pathway: null, layout: null, revision: 0, evaluation: idleEval, selection: [], dragPreview: null, rejection: null, advisory: null, placeMode: false, ghost: null, tenure: 'RECORDED', recorded: null, overrides: {}, assumptionBase: {}, past: [], future: [], lastEdit: 'Opened the original factory', lastResult: null, explanation: null }),
);
