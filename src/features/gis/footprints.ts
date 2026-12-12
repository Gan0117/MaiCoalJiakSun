/** Ground footprints of placed props, as rotated rectangles, so buildings never sit inside each other. */
import type { Placement, PropKind } from './scenery';

export const BUILDING_KINDS: ReadonlySet<PropKind> = new Set<PropKind>(['bWarehouse', 'bTerrace', 'bShophouse', 'bHouse', 'bFactory', 'bSolarWarehouse', 'bDormitory', 'sewagePlant', 'substation']);
/** The Hi3D buildings and facilities added on top of the original scene. */
export const FEATURE_KINDS: ReadonlySet<PropKind> = new Set<PropKind>(['bFactory', 'bSolarWarehouse', 'bDormitory', 'sewagePlant', 'substation']);

export interface Rect { cx: number; cz: number; ax: [number, number]; az: [number, number]; hx: number; hz: number }

/** A prop's footprint. The local x axis turns with `rot` like three.js rotation.y: (cos r, -sin r) in (x, z). */
export function footprint(p: Pick<Placement, 'x' | 'z' | 'rot' | 'size'>, pad = 0): Rect {
  const c = Math.cos(p.rot || 0), s = -Math.sin(p.rot || 0);
  return { cx: p.x, cz: p.z, ax: [c, s], az: [-s, c], hx: (p.size ? p.size[0] : 2) / 2 + pad, hz: (p.size ? p.size[2] : 2) / 2 + pad };
}

const reach = (r: Rect, a: [number, number]) => Math.abs(r.ax[0] * a[0] + r.ax[1] * a[1]) * r.hx + Math.abs(r.az[0] * a[0] + r.az[1] * a[1]) * r.hz;

/** Separating-axis test for two rotated rectangles. */
export function overlaps(a: Rect, b: Rect): boolean {
  const dx = b.cx - a.cx, dz = b.cz - a.cz;
  for (const axis of [a.ax, a.az, b.ax, b.az]) if (Math.abs(dx * axis[0] + dz * axis[1]) > reach(a, axis) + reach(b, axis)) return false;
  return true;
}

const CELL = 60;
const cellsOf = (r: Rect) => {
  const e = Math.hypot(r.hx, r.hz), out: string[] = [];
  for (let x = Math.floor((r.cx - e) / CELL); x <= Math.floor((r.cx + e) / CELL); x++) for (let z = Math.floor((r.cz - e) / CELL); z <= Math.floor((r.cz + e) / CELL); z++) out.push(`${x}:${z}`);
  return out;
};

/** A grid of kept footprints, for quick overlap lookups. */
export class FootprintGrid {
  private cells = new Map<string, Rect[]>();
  add(r: Rect): void { for (const c of cellsOf(r)) { const l = this.cells.get(c); if (l) l.push(r); else this.cells.set(c, [r]); } }
  hits(r: Rect): boolean { for (const c of cellsOf(r)) for (const o of this.cells.get(c) ?? []) if (overlaps(r, o)) return true; return false; }
}

/**
 * Drop buildings that overlap one already kept. The Hi3D features are kept first
 * (they were chosen on purpose), then larger footprints before smaller ones:
 * source footprint data has houses drawn inside sheds and duplicated outlines.
 * Trees, cars and small props whose centre falls inside a feature are cleared too.
 */
export function resolveOverlaps(placements: Placement[]): Placement[] {
  const area = (p: Placement) => (p.size ? p.size[0] * p.size[2] : 0);
  const buildings = placements.filter((p) => BUILDING_KINDS.has(p.kind) && p.size)
    .sort((p, q) => Number(FEATURE_KINDS.has(q.kind)) - Number(FEATURE_KINDS.has(p.kind)) || area(q) - area(p));
  const grid = new FootprintGrid();
  const features = new FootprintGrid();
  const dropped = new Set<Placement>();
  for (const b of buildings) {
    const r = footprint(b, -0.4); // touching walls are fine, overlapping ones are not
    if (grid.hits(r)) { dropped.add(b); continue; }
    grid.add(r);
    if (FEATURE_KINDS.has(b.kind)) features.add(footprint(b, 2));
  }
  return placements.filter((p) => {
    if (dropped.has(p)) return false;
    if (BUILDING_KINDS.has(p.kind) || p.kind === 'trafficSignal') return true;
    return !features.hits({ cx: p.x, cz: p.z, ax: [1, 0], az: [0, 1], hx: 0.5, hz: 0.5 });
  });
}
