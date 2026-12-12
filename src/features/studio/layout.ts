/**
 * Pure P03 layout model (no React / three.js): individual PV modules placed on
 * P01's SceneModel (features/gis/buildingModel.ts).
 *
 * Real rooftop systems are built from separate modules on rails, so the draft
 * is a list of panels, each one placed, moved, rotated or removed on its own.
 *
 * Frame: GEOM-A local metres, x east, y up, z south. A panel is stored by its
 * centre. Rotation 0 is portrait (module width along x, length along z, the
 * same as the canonical grid); 90 is landscape.
 */
import type { SceneModel } from '@/features/gis/buildingModel';

export type Rect = [number, number, number, number]; // x0, z0, x1, z1

export interface PlacedPanel {
  id: string;
  x: number;
  z: number;
  rot: 0 | 90;
}

export interface PanelLayout {
  panels: PlacedPanel[];
}

/** Clear space kept round rooftop plant for maintenance access (m); matches the keep-out drawn in the views. */
export const OBSTACLE_CLEARANCE_M = 0.5;
/** Panels closer than this belong to one block (m). A maintenance walkway needs at least this much clear space. */
export const WALKWAY_M = 0.6;
/** Largest block span before a maintenance / fire-access walkway is recommended (m). */
export const MAX_BLOCK_M = 40;
/** Fine snap when grid snapping is off (m). */
export const SNAP_M = 0.05;
const EPS = 1e-6;

export const snap = (v: number, step = SNAP_M) => Math.round(v / step) * step;

export function panelSize(m: SceneModel, rot: 0 | 90): [number, number] {
  return rot === 0 ? [m.panelW, m.panelL] : [m.panelL, m.panelW];
}

/** Row-to-row and side gaps of the canonical grid, reused when snapping. */
export function panelGaps(m: SceneModel): [number, number] {
  return [Math.max(0, m.pitchX - m.panelW), Math.max(0, m.pitchZ - m.panelL)];
}

export function panelRect(m: SceneModel, p: Pick<PlacedPanel, 'x' | 'z' | 'rot'>): Rect {
  const [sx, sz] = panelSize(m, p.rot);
  return [p.x - sx / 2, p.z - sz / 2, p.x + sx / 2, p.z + sz / 2];
}

export function panelCentre(m: SceneModel, p: PlacedPanel): [number, number, number] {
  return [p.x, m.roofY + 0.15, p.z];
}

/** Canonical fixture grid (the placement formula of GEOM-A), as individual panels. */
export function canonicalLayout(m: SceneModel, panelCount = m.panelCount): PanelLayout {
  const panels: PlacedPanel[] = [];
  for (let i = 0; i < panelCount; i++) {
    const col = i % m.columns;
    const row = Math.floor(i / m.columns);
    panels.push({ id: `PV-${i + 1}`, x: m.roofRect[0] + (col + 0.5) * m.pitchX, z: m.roofRect[1] + (row + 0.5) * m.pitchZ, rot: 0 });
  }
  return { panels };
}

/** Accept a layout saved by an earlier version (one array block: origin, columns, count). */
export function asPanelLayout(m: SceneModel, l: unknown): PanelLayout | null {
  if (!l || typeof l !== 'object') return null;
  if (Array.isArray((l as PanelLayout).panels)) return l as PanelLayout;
  const old = l as { originX?: number; originZ?: number; columns?: number; panelCount?: number };
  if (typeof old.originX !== 'number' || typeof old.originZ !== 'number' || !old.columns || old.panelCount === undefined) return null;
  const panels: PlacedPanel[] = [];
  for (let i = 0; i < old.panelCount; i++) {
    const col = i % old.columns;
    const row = Math.floor(i / old.columns);
    panels.push({ id: `PV-${i + 1}`, x: old.originX + (col + 0.5) * m.pitchX, z: old.originZ + (row + 0.5) * m.pitchZ, rot: 0 });
  }
  return { panels };
}

export function sameLayout(a: PanelLayout, b: PanelLayout): boolean {
  if (a.panels.length !== b.panels.length) return false;
  const key = (p: PlacedPanel) => `${p.x.toFixed(3)}:${p.z.toFixed(3)}:${p.rot}`;
  const keys = new Set(a.panels.map(key));
  return b.panels.every((p) => keys.has(key(p)));
}

export function nextPanelId(l: PanelLayout): string {
  let n = 0;
  for (const p of l.panels) {
    const k = Number(/^PV-(\d+)$/.exec(p.id)?.[1] ?? 0);
    if (k > n) n = k;
  }
  return `PV-${n + 1}`;
}

/** Bounding rectangle of a set of panels. */
export function boundsOf(m: SceneModel, panels: PlacedPanel[]): Rect | null {
  if (!panels.length) return null;
  const r: Rect = [Infinity, Infinity, -Infinity, -Infinity];
  for (const p of panels) {
    const [x0, z0, x1, z1] = panelRect(m, p);
    r[0] = Math.min(r[0], x0); r[1] = Math.min(r[1], z0); r[2] = Math.max(r[2], x1); r[3] = Math.max(r[3], z1);
  }
  return r;
}

export const inside = (c: Rect, r: Rect) => c[0] >= r[0] - EPS && c[1] >= r[1] - EPS && c[2] <= r[2] + EPS && c[3] <= r[3] + EPS;
export const overlaps = (a: Rect, b: Rect, pad = 0) => a[0] < b[2] + pad - EPS && a[2] > b[0] - pad + EPS && a[1] < b[3] + pad - EPS && a[3] > b[1] - pad + EPS;
const gapBetween = (a: Rect, b: Rect) => Math.max(0, Math.max(a[0], b[0]) - Math.min(a[2], b[2]), Math.max(a[1], b[1]) - Math.min(a[3], b[3]));

/**
 * Snap a panel centre so it lines up with the canonical grid (same rails and
 * row spacing as the fixture layout), or to the fine step when `grid` is off.
 */
export function snapCentre(m: SceneModel, x: number, z: number, rot: 0 | 90, grid: boolean): [number, number] {
  if (!grid) return [snap(x), snap(z)];
  const [sx, sz] = panelSize(m, rot);
  const [gx, gz] = panelGaps(m);
  const px = sx + gx, pz = sz + gz;
  const [rx0, rz0] = m.roofRect;
  return [rx0 + (Math.round((x - rx0 - px / 2) / px) + 0.5) * px, rz0 + (Math.round((z - rz0 - pz / 2) / pz) + 0.5) * pz];
}

/** A whole-grid step for moving a group of panels with grid snapping on. */
export function snapDelta(m: SceneModel, dx: number, dz: number, grid: boolean, rot: 0 | 90 = 0): [number, number] {
  if (!grid) return [snap(dx), snap(dz)];
  const [px, pz] = gridPitch(m, rot);
  return [Math.round(dx / px) * px, Math.round(dz / pz) * pz];
}

/** Grid step (east, south) for panels of this orientation: module size plus the row / rail gap. */
export function gridPitch(m: SceneModel, rot: 0 | 90): [number, number] {
  const [sx, sz] = panelSize(m, rot);
  const [gx, gz] = panelGaps(m);
  return [sx + gx, sz + gz];
}

/** Orientation shared by all these panels (landscape only if every one is). */
export const groupRot = (panels: { rot: 0 | 90 }[]): 0 | 90 => (panels.length && panels.every((p) => p.rot === 90) ? 90 : 0);

export type BlockingReason = 'OFF_ROOF' | 'OBSTACLE' | 'OVERLAP';

/** Why a panel cannot go where it is, or null if the spot is allowed. */
export function blockingReason(m: SceneModel, p: Pick<PlacedPanel, 'x' | 'z' | 'rot'>, others: PlacedPanel[], skip?: (q: PlacedPanel) => boolean): BlockingReason | null {
  const r = panelRect(m, p);
  if (!inside(r, m.roofRect)) return 'OFF_ROOF';
  if (m.obstacles.some((o) => overlaps(r, o, OBSTACLE_CLEARANCE_M))) return 'OBSTACLE';
  for (const q of others) if (!skip?.(q) && overlaps(r, panelRect(m, q))) return 'OVERLAP';
  return null;
}

/**
 * Blocks: panels closer than a walkway width form one block. Returns each
 * panel's block number and each block's bounds.
 */
export function panelBlocks(m: SceneModel, panels: PlacedPanel[]): { blockOf: number[]; bounds: Rect[] } {
  const rects = panels.map((p) => panelRect(m, p));
  const parent = panels.map((_, i) => i);
  const find = (i: number): number => (parent[i] === i ? i : (parent[i] = find(parent[i])));
  // Grid buckets keep this near-linear for hundreds of panels.
  const CELL = 4;
  const cells = new Map<string, number[]>();
  rects.forEach((r, i) => {
    for (let x = Math.floor((r[0] - WALKWAY_M) / CELL); x <= Math.floor((r[2] + WALKWAY_M) / CELL); x++)
      for (let z = Math.floor((r[1] - WALKWAY_M) / CELL); z <= Math.floor((r[3] + WALKWAY_M) / CELL); z++) {
        const k = `${x}:${z}`;
        for (const j of cells.get(k) ?? []) if (gapBetween(r, rects[j]) < WALKWAY_M - EPS) parent[find(i)] = find(j);
        const l = cells.get(k);
        if (l) l.push(i); else cells.set(k, [i]);
      }
  });
  const ids = new Map<number, number>();
  const blockOf = panels.map((_, i) => {
    const root = find(i);
    if (!ids.has(root)) ids.set(root, ids.size);
    return ids.get(root)!;
  });
  const bounds: Rect[] = Array.from({ length: ids.size }, () => [Infinity, Infinity, -Infinity, -Infinity] as Rect);
  rects.forEach((r, i) => {
    const b = bounds[blockOf[i]];
    b[0] = Math.min(b[0], r[0]); b[1] = Math.min(b[1], r[1]); b[2] = Math.max(b[2], r[2]); b[3] = Math.max(b[3], r[3]);
  });
  return { blockOf, bounds };
}

export function capacityKwp(panelCount: number, moduleW: number): number {
  return (panelCount * moduleW) / 1000;
}

/**
 * Whole-panel resolution of a requested capacity. A request that is not a
 * whole number of modules is rounded down; `achievableKwp` is what can be built.
 */
export function panelsForCapacity(requestedKwp: number, moduleW: number, maxPanels: number) {
  if (!Number.isFinite(requestedKwp) || requestedKwp < 0) return { panels: 0, achievableKwp: 0, exact: false, clamped: false };
  const raw = Math.floor((requestedKwp * 1000) / moduleW + EPS);
  const panels = Math.min(raw, maxPanels);
  const achievableKwp = capacityKwp(panels, moduleW);
  return { panels, achievableKwp, exact: Math.abs(achievableKwp - requestedKwp) < 1e-9, clamped: raw > maxPanels };
}
