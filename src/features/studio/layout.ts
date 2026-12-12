/**
 * Pure P03 layout model (no React / three.js). Extends P01's SceneModel
 * (features/gis/buildingModel.ts) with an editable PV array block.
 *
 * Frame: GEOM-A local metres, x east, y up, z south. A panel occupies one
 * pitch cell (pitchX × pitchZ), the same cell the canonical placement
 * formula uses: centre = origin + (col + 0.5, row + 0.5) * pitch.
 * With the canonical origin (roofRect[0], roofRect[1]) this reproduces
 * panelCentres() exactly.
 */
import type { SceneModel } from '@/features/gis/buildingModel';

export type Rect = [number, number, number, number]; // x0, z0, x1, z1

export interface ArrayLayout {
  /** North-west corner of the array block (metres). */
  originX: number;
  originZ: number;
  columns: number;
  panelCount: number;
}

export type LayoutIssue =
  | { kind: 'OUT_OF_ROOF'; panelIndex: number }
  | { kind: 'OBSTACLE'; panelIndex: number; obstacleIndex: number }
  | { kind: 'NO_PANELS' };

export interface LayoutCheck {
  valid: boolean;
  issues: LayoutIssue[];
  invalidPanels: Set<number>;
}

/** Drag snap grid (metres). */
export const SNAP_M = 0.5;
const EPS = 1e-6;

export const snap = (v: number, step = SNAP_M) => Math.round(v / step) * step;

export function canonicalLayout(m: SceneModel, panelCount = m.panelCount): ArrayLayout {
  return { originX: m.roofRect[0], originZ: m.roofRect[1], columns: m.columns, panelCount };
}

export function rows(l: ArrayLayout): number {
  return l.panelCount === 0 ? 0 : Math.ceil(l.panelCount / l.columns);
}

export function panelCell(m: SceneModel, l: ArrayLayout, i: number): Rect {
  const col = i % l.columns;
  const row = Math.floor(i / l.columns);
  const x0 = l.originX + col * m.pitchX;
  const z0 = l.originZ + row * m.pitchZ;
  return [x0, z0, x0 + m.pitchX, z0 + m.pitchZ];
}

export function panelCentre(m: SceneModel, l: ArrayLayout, i: number): [number, number, number] {
  const [x0, z0, x1, z1] = panelCell(m, l, i);
  return [(x0 + x1) / 2, m.roofY + 0.15, (z0 + z1) / 2];
}

/** Bounding rectangle of the whole array block. */
export function arrayBounds(m: SceneModel, l: ArrayLayout): Rect {
  const r = rows(l);
  const usedCols = l.panelCount < l.columns ? l.panelCount : l.columns;
  return [l.originX, l.originZ, l.originX + usedCols * m.pitchX, l.originZ + r * m.pitchZ];
}

const inside = (c: Rect, r: Rect) => c[0] >= r[0] - EPS && c[1] >= r[1] - EPS && c[2] <= r[2] + EPS && c[3] <= r[3] + EPS;
const overlaps = (a: Rect, b: Rect) => a[0] < b[2] - EPS && a[2] > b[0] + EPS && a[1] < b[3] - EPS && a[3] > b[1] + EPS;

/** Every panel's full cell must lie inside the usable roof and outside every obstacle. */
export function checkLayout(m: SceneModel, l: ArrayLayout): LayoutCheck {
  const issues: LayoutIssue[] = [];
  const invalidPanels = new Set<number>();
  if (l.panelCount <= 0) return { valid: true, issues: [{ kind: 'NO_PANELS' }], invalidPanels };
  for (let i = 0; i < l.panelCount; i++) {
    const c = panelCell(m, l, i);
    if (!inside(c, m.roofRect)) {
      issues.push({ kind: 'OUT_OF_ROOF', panelIndex: i });
      invalidPanels.add(i);
      continue;
    }
    m.obstacles.forEach((o, oi) => {
      if (overlaps(c, o)) {
        issues.push({ kind: 'OBSTACLE', panelIndex: i, obstacleIndex: oi });
        invalidPanels.add(i);
      }
    });
  }
  return { valid: invalidPanels.size === 0, issues, invalidPanels };
}

/** Largest whole-panel count that fits from the layout's current origin. */
export function maxPanelsFromOrigin(m: SceneModel, l: ArrayLayout): number {
  const colsFit = Math.floor((m.roofRect[2] - l.originX + EPS) / m.pitchX);
  const rowsFit = Math.floor((m.roofRect[3] - l.originZ + EPS) / m.pitchZ);
  if (colsFit <= 0 || rowsFit <= 0) return 0;
  const cols = Math.min(colsFit, l.columns);
  // Count only panels that also avoid obstacles, filling row-major like the formula.
  let n = 0;
  const probe: ArrayLayout = { ...l, columns: cols, panelCount: cols * rowsFit };
  for (let i = 0; i < probe.panelCount; i++) {
    const c = panelCell(m, probe, i);
    if (m.obstacles.some((o) => overlaps(c, o))) break;
    n = i + 1;
  }
  return n;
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

/** Translate a layout by a delta, snapped to the drag grid. */
export function moved(l: ArrayLayout, dx: number, dz: number): ArrayLayout {
  return { ...l, originX: snap(l.originX + dx), originZ: snap(l.originZ + dz) };
}

/**
 * Drag resolution with edge sliding: try the full move, then the move along
 * one axis only. If none is valid, the full (invalid) move is returned so the
 * UI can show it in red and reject it on release.
 */
export function dragTo(m: SceneModel, base: ArrayLayout, dx: number, dz: number): ArrayLayout {
  const full = moved(base, dx, dz);
  if (checkLayout(m, full).valid) return full;
  const zOnly = moved(base, 0, dz);
  const xOnly = moved(base, dx, 0);
  const candidates = Math.abs(dz) >= Math.abs(dx) ? [zOnly, xOnly] : [xOnly, zOnly];
  for (const c of candidates) if (!sameLayout(c, base) && checkLayout(m, c).valid) return c;
  return full;
}

export function sameLayout(a: ArrayLayout, b: ArrayLayout): boolean {
  return a.columns === b.columns && a.panelCount === b.panelCount && Math.abs(a.originX - b.originX) < EPS && Math.abs(a.originZ - b.originZ) < EPS;
}
