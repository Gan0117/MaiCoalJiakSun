/**
 * Placement checks for individually placed PV modules: hard rules (usable roof,
 * plant clearance, overlap) and advisories (sun access, walkway spacing).
 *
 * Sun access is GEOMETRIC ONLY (features/gis/siteDesign): the share of a year's
 * sun-weighted sky positions that reach the panel without hitting the parapet,
 * rooftop plant or a modelled neighbour. No weather or diffuse-light model.
 */
import type { SceneModel } from '@/features/gis/buildingModel';
import { solarAccessGrid, type AccessGrid } from '@/features/gis/siteDesign';
import { blockingReason, MAX_BLOCK_M, panelBlocks, panelRect, panelSize, snapCentre, type BlockingReason, type PanelLayout, type PlacedPanel, type Rect } from './layout';

/** Kulai / Senai, Johor. Overridden by the site's own latitude when known. */
export const DEFAULT_LATITUDE = 1.64;
/** Below this sun access a panel is flagged as partly shaded. */
export const SHADED_BELOW = 0.9;
/** Below this it is flagged as heavily shaded. */
export const HEAVY_SHADE_BELOW = 0.75;

const grids = new WeakMap<SceneModel, Map<number, AccessGrid>>();

/** Sun access over the usable roof at 0.5 m resolution, cached per model. */
export function accessGrid(m: SceneModel, lat = DEFAULT_LATITUDE): AccessGrid {
  let byLat = grids.get(m);
  if (!byLat) grids.set(m, (byLat = new Map()));
  let g = byLat.get(lat);
  if (!g) byLat.set(lat, (g = solarAccessGrid(m, lat, 0.5)));
  return g;
}

function accessAt(g: AccessGrid, x: number, z: number): number {
  const c = Math.min(g.cols - 1, Math.max(0, Math.floor((x - g.x0) / g.cellM)));
  const r = Math.min(g.rows - 1, Math.max(0, Math.floor((z - g.z0) / g.cellM)));
  return g.values[r * g.cols + c];
}

/** Mean sun access over a panel (centre and four inset corners). */
export function panelAccess(m: SceneModel, p: Pick<PlacedPanel, 'x' | 'z' | 'rot'>, lat = DEFAULT_LATITUDE): number {
  const g = accessGrid(m, lat);
  const [sx, sz] = panelSize(m, p.rot);
  const ix = sx * 0.35, iz = sz * 0.35;
  const pts: [number, number][] = [[0, 0], [-ix, -iz], [ix, -iz], [-ix, iz], [ix, iz]];
  return pts.reduce((a, [dx, dz]) => a + accessAt(g, p.x + dx, p.z + dz), 0) / pts.length;
}

export type PanelAdvice = 'SHADED' | 'HEAVY_SHADE' | 'NEEDS_WALKWAY';

export interface PanelStatus {
  blocking: BlockingReason | null;
  /** Geometric sun access 0..1. */
  access: number;
  advice: PanelAdvice[];
}

export interface LayoutCheck {
  /** No panel breaks a hard rule. */
  valid: boolean;
  status: PanelStatus[];
  invalidPanels: Set<number>;
  shadedPanels: Set<number>;
  /** Blocks larger than MAX_BLOCK_M without a walkway. */
  oversizeBlocks: Rect[];
  /** Mean sun access over all panels (0..1), or null with no panels. */
  meanAccess: number | null;
  counts: Record<BlockingReason | PanelAdvice, number>;
}

const checkCache = new WeakMap<PanelLayout, { m: SceneModel; lat: number; res: LayoutCheck }>();

/** Check a layout. Results are cached per layout object, so every view shares one check per edit. */
export function checkLayout(m: SceneModel, l: PanelLayout, lat = DEFAULT_LATITUDE): LayoutCheck {
  const hit = checkCache.get(l);
  if (hit && hit.m === m && hit.lat === lat) return hit.res;
  const res = runCheck(m, l, lat);
  checkCache.set(l, { m, lat, res });
  return res;
}

function runCheck(m: SceneModel, l: PanelLayout, lat: number): LayoutCheck {
  const counts: LayoutCheck['counts'] = { OFF_ROOF: 0, OBSTACLE: 0, OVERLAP: 0, SHADED: 0, HEAVY_SHADE: 0, NEEDS_WALKWAY: 0 };
  const invalidPanels = new Set<number>();
  const shadedPanels = new Set<number>();
  const { blockOf, bounds } = panelBlocks(m, l.panels);
  const oversize = new Set(bounds.map((b, i) => (b[2] - b[0] > MAX_BLOCK_M || b[3] - b[1] > MAX_BLOCK_M ? i : -1)).filter((i) => i >= 0));
  // Overlaps: bucket panels so each is compared only with its neighbours.
  const near = new Map<string, number[]>();
  l.panels.forEach((p, i) => {
    const k = `${Math.floor(p.x / 3)}:${Math.floor(p.z / 3)}`;
    const a = near.get(k); if (a) a.push(i); else near.set(k, [i]);
  });
  const neighbours = (p: PlacedPanel) => {
    const out: PlacedPanel[] = [];
    const cx = Math.floor(p.x / 3), cz = Math.floor(p.z / 3);
    for (let x = cx - 1; x <= cx + 1; x++) for (let z = cz - 1; z <= cz + 1; z++) for (const j of near.get(`${x}:${z}`) ?? []) out.push(l.panels[j]);
    return out;
  };
  let accessSum = 0;
  const status = l.panels.map((p, i): PanelStatus => {
    const blocking = blockingReason(m, p, neighbours(p), (q) => q === p);
    const access = blocking === 'OFF_ROOF' ? 0 : panelAccess(m, p, lat);
    accessSum += access;
    const advice: PanelAdvice[] = [];
    if (!blocking) {
      if (access < HEAVY_SHADE_BELOW) advice.push('HEAVY_SHADE');
      else if (access < SHADED_BELOW) advice.push('SHADED');
      if (oversize.has(blockOf[i])) advice.push('NEEDS_WALKWAY');
    }
    if (blocking) { invalidPanels.add(i); counts[blocking]++; }
    if (advice.includes('SHADED') || advice.includes('HEAVY_SHADE')) shadedPanels.add(i);
    for (const a of advice) counts[a]++;
    return { blocking, access, advice };
  });
  return {
    valid: invalidPanels.size === 0,
    status,
    invalidPanels,
    shadedPanels,
    oversizeBlocks: [...oversize].map((i) => bounds[i]),
    meanAccess: l.panels.length ? accessSum / l.panels.length : null,
    counts,
  };
}

/** Plain-language reason for the user. */
export function reasonText(m: SceneModel, r: BlockingReason): string {
  const setback = Math.min(m.roofRect[0], m.roofRect[1], m.width - m.roofRect[2], m.depth - m.roofRect[3]);
  switch (r) {
    case 'OFF_ROOF': return `Outside the usable roof. Keep panels ${setback.toFixed(1)} m in from the roof edge for fire access and wind uplift.`;
    case 'OBSTACLE': return 'Too close to the rooftop plant. Keep 0.5 m clear round it for maintenance access.';
    case 'OVERLAP': return 'Overlaps another panel.';
  }
}

export function adviceText(a: PanelAdvice, access?: number): string {
  const pct = access === undefined ? '' : ` (sun access ${Math.round(access * 100)}%)`;
  switch (a) {
    case 'HEAVY_SHADE': return `Heavily shaded by the parapet or rooftop plant${pct}. This panel would produce much less than the others.`;
    case 'SHADED': return `Partly shaded by the parapet or rooftop plant${pct}.`;
    case 'NEEDS_WALKWAY': return `Block longer than ${MAX_BLOCK_M} m. Leave a 0.6 m walkway for maintenance and fire access.`;
  }
}

/**
 * Best free spots on the grid, by sun access, for automatic filling. Skips
 * blocked spots and, unless `allowShade`, shaded ones.
 */
export function bestSpots(m: SceneModel, l: PanelLayout, count: number, lat = DEFAULT_LATITUDE, allowShade = false): PlacedPanel[] {
  if (count <= 0) return [];
  const [rx0, rz0, rx1, rz1] = m.roofRect;
  const taken = new PanelIndex(l.panels);
  const spots: { x: number; z: number; access: number }[] = [];
  // Leave a walkway column / row so no block grows past MAX_BLOCK_M.
  const { everyCol, everyRow } = walkwayGrid(m);
  let row = 0;
  for (let z = rz0 + m.pitchZ / 2; z < rz1; z += m.pitchZ, row++) {
    if (row % everyRow === everyRow - 1) continue;
    let col = 0;
    for (let x = rx0 + m.pitchX / 2; x < rx1; x += m.pitchX, col++) {
      if (col % everyCol === everyCol - 1) continue;
      const [sx, sz] = snapCentre(m, x, z, 0, true);
      const p = { x: sx, z: sz, rot: 0 as const };
      if (blockingReason(m, p, taken.near(p))) continue;
      const access = panelAccess(m, p, lat);
      if (!allowShade && access < SHADED_BELOW) continue;
      spots.push({ ...p, access });
    }
  }
  // Highest sun first; ties fill row by row from the north-west like an installer would.
  spots.sort((a, b) => Math.round(b.access * 50) - Math.round(a.access * 50) || a.z - b.z || a.x - b.x);
  const out: PlacedPanel[] = [];
  const kept = new PanelIndex([]);
  for (const s of spots) {
    if (out.length >= count) break;
    const p = { id: '', x: s.x, z: s.z, rot: 0 as const };
    if (blockingReason(m, p, kept.near(p))) continue;
    out.push(p);
    kept.add(p);
  }
  return out;
}

/** Grid columns / rows kept free as walkways: every `everyCol`-th column and `everyRow`-th row (0-based index ≡ every − 1). */
export function walkwayGrid(m: SceneModel): { everyCol: number; everyRow: number } {
  return { everyCol: Math.floor(MAX_BLOCK_M / m.pitchX) + 1, everyRow: Math.floor(MAX_BLOCK_M / m.pitchZ) + 1 };
}

/** Panels bucketed in 3 m cells, so overlap tests only look at neighbours (panels are at most 2 m long). */
export class PanelIndex {
  private cells = new Map<string, PlacedPanel[]>();
  constructor(panels: PlacedPanel[]) { panels.forEach((p) => this.add(p)); }
  add(p: PlacedPanel) {
    const k = `${Math.floor(p.x / 3)}:${Math.floor(p.z / 3)}`;
    const a = this.cells.get(k); if (a) a.push(p); else this.cells.set(k, [p]);
  }
  near(p: { x: number; z: number }): PlacedPanel[] {
    const out: PlacedPanel[] = [];
    const cx = Math.floor(p.x / 3), cz = Math.floor(p.z / 3);
    for (let x = cx - 1; x <= cx + 1; x++) for (let z = cz - 1; z <= cz + 1; z++) for (const q of this.cells.get(`${x}:${z}`) ?? []) out.push(q);
    return out;
  }
}

export { panelRect };
