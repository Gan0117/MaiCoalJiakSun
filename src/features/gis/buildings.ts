/**
 * Real building footprints around the factories (Overture Maps: OSM,
 * Microsoft and Google footprints), as oriented boxes, turned into placements
 * for Hi3D building models. Footprint position, size and orientation are real
 * data; heights are real where Overture has them, otherwise typical for the
 * type; the type (and so the model) is assigned from footprint shape.
 *
 * Pure: no three.js, testable.
 */
import type { LonLat } from '@/domain/geometry/polygon';
import { hash01, type Placement, type PropKind } from './scenery';

export const BUILDINGS_URL = '/data/buildings-near-factories.json';

export type BuildingType = 0 | 1 | 2 | 3;
export const BUILDING_PROP: Record<BuildingType, PropKind> = { 0: 'bWarehouse', 1: 'bTerrace', 2: 'bShophouse', 3: 'bHouse' };
/** Typical height (m) when the footprint has none. */
export const TYPICAL_HEIGHT_M: Record<BuildingType, number> = { 0: 8.5, 1: 8, 2: 11, 3: 4.8 };

export interface BuildingData {
  source: string;
  licence: string;
  coverage: [number, number, number, number][];
  /** [lonE6, latE6, lengthDm, widthDm, angleDeg (long axis, CCW from east), heightDm (0 unknown), type] */
  b: [number, number, number, number, number, number, number][];
}

export interface Building {
  lon: number;
  lat: number;
  length: number;
  width: number;
  /** Long-axis angle, radians CCW from east. */
  angle: number;
  height: number;
  measuredHeight: boolean;
  type: BuildingType;
}

export function decodeBuildings(d: BuildingData): Building[] {
  return d.b.map(([lon, lat, L, W, ang, h, t], i) => {
    const type = (t as BuildingType) ?? 3;
    const vary = 0.9 + hash01(lon % 100000, lat % 100000, i % 7) * 0.2;
    return {
      lon: lon / 1e6,
      lat: lat / 1e6,
      length: L / 10,
      width: W / 10,
      angle: (ang * Math.PI) / 180,
      height: h > 0 ? h / 10 : TYPICAL_HEIGHT_M[type] * vary,
      measuredHeight: h > 0,
      type,
    };
  });
}

export function inCoverage(d: Pick<BuildingData, 'coverage'>, p: LonLat): boolean {
  return d.coverage.some(([w, s, e, n]) => p[0] >= w && p[0] <= e && p[1] >= s && p[1] <= n);
}

const M_LAT = 110_574;
const mLon = (lat: number) => 111_320 * Math.cos((lat * Math.PI) / 180);

/** Point inside a building's oriented box (with a margin in metres). */
export function insideBuilding(b: Building, p: LonLat, marginM = 0): boolean {
  const x = (p[0] - b.lon) * mLon(b.lat);
  const y = (p[1] - b.lat) * M_LAT;
  const c = Math.cos(b.angle);
  const s = Math.sin(b.angle);
  const u = x * c + y * s;
  const v = -x * s + y * c;
  return Math.abs(u) <= b.length / 2 + marginM && Math.abs(v) <= b.width / 2 + marginM;
}

/** Grid index over building centres for fast "is this point in a building" checks. */
export function buildingIndex(list: Building[], cellM = 60) {
  const cells = new Map<string, Building[]>();
  const key = (lon: number, lat: number) => `${Math.floor((lon * mLon(1.6)) / cellM)}:${Math.floor((lat * M_LAT) / cellM)}`;
  for (const b of list) {
    const k = key(b.lon, b.lat);
    const arr = cells.get(k) ?? [];
    arr.push(b);
    cells.set(k, arr);
  }
  return {
    contains(p: LonLat, marginM = 1): boolean {
      const cx = Math.floor((p[0] * mLon(1.6)) / cellM);
      const cy = Math.floor((p[1] * M_LAT) / cellM);
      for (let dx = -2; dx <= 2; dx++) for (let dy = -2; dy <= 2; dy++) {
        for (const b of cells.get(`${cx + dx}:${cy + dy}`) ?? []) if (insideBuilding(b, p, marginM)) return true;
      }
      return false;
    },
  };
}

/**
 * Building placements within `radiusM` of `origin` (nearest first, capped).
 * size = [length, height, width]: building models are normalised to a unit
 * box with their long side along x, so size is the instance scale.
 */
/** Hash in [0, 1) that is stable for one footprint. */
const footprintSeed = (b: Building) => hash01(Math.round(b.lon * 1e5), Math.round(b.lat * 1e5), 41);

/**
 * Newer Hi3D model for a footprint near the view, following the satellite
 * view of the industrial parks: many mid-size sheds are factory units with a
 * front office, some large warehouses carry rooftop solar, and long narrow
 * slabs next to the factories are worker dormitories. Others keep their model.
 */
export function buildingKind(b: Building, industrialNeighbours = 0): { kind: PropKind; height: number } {
  const area = b.length * b.width;
  const s = footprintSeed(b);
  if (b.type === 0 && area >= 5000 && s < 0.3) return { kind: 'bSolarWarehouse', height: b.measuredHeight ? b.height : Math.max(b.height, 11) };
  if (b.type === 0 && area >= 600 && area < 5000 && s < 0.6) return { kind: 'bFactory', height: b.measuredHeight ? b.height : Math.max(b.height, 9) };
  const slab = b.length >= 35 && b.length <= 75 && b.width >= 10 && b.width <= 17;
  if ((b.type === 1 || b.type === 2) && slab && industrialNeighbours >= 3) return { kind: 'bDormitory', height: b.measuredHeight ? b.height : 15 + s * 3 };
  return { kind: BUILDING_PROP[b.type], height: b.height };
}

/** Count of industrial footprints within ~200 m, for every building (grid lookup). */
export function industrialNeighbourCounts(list: Building[], cellM = 200): number[] {
  const cells = new Map<string, number>();
  const key = (cx: number, cy: number) => `${cx}:${cy}`;
  const cell = (b: Building): [number, number] => [Math.floor((b.lon * mLon(1.6)) / cellM), Math.floor((b.lat * M_LAT) / cellM)];
  for (const b of list) if (b.type === 0) { const [cx, cy] = cell(b); cells.set(key(cx, cy), (cells.get(key(cx, cy)) ?? 0) + 1); }
  return list.map((b) => {
    const [cx, cy] = cell(b);
    let n = 0;
    for (let dx = -1; dx <= 1; dx++) for (let dy = -1; dy <= 1; dy++) n += cells.get(key(cx + dx, cy + dy)) ?? 0;
    return n;
  });
}

/**
 * Real-world facilities located on Google Maps satellite imagery (Dec 2026).
 * Position is real; the model is a generic Hi3D facility of that kind.
 */
export interface Landmark { name: string; kind: PropKind; at: LonLat; size: [number, number, number]; angleDeg: number }
export const LANDMARKS: Landmark[] = [
  { name: 'i-Park@Indahpura sewage treatment plant', kind: 'sewagePlant', at: [103.61224, 1.63317], size: [90, 6, 70], angleDeg: 35 },
  { name: 'PPU JPO Senai 33/11 kV substation', kind: 'substation', at: [103.623651, 1.6103066], size: [40, 9, 32], angleDeg: 0 },
  { name: 'TNB, Jalan Sutra 6', kind: 'substation', at: [103.6264081, 1.6275283], size: [32, 8, 26], angleDeg: 0 },
];

export function nearLandmark(p: LonLat, marginM = 0): boolean {
  return LANDMARKS.some((l) => Math.hypot((p[0] - l.at[0]) * mLon(l.at[1]), (p[1] - l.at[1]) * M_LAT) < Math.hypot(l.size[0], l.size[2]) / 2 + marginM);
}

export function landmarkPlacements(origin: LonLat, radiusM: number): Placement[] {
  const kx = mLon(origin[1]);
  return LANDMARKS.flatMap((l, i) => {
    const x = (l.at[0] - origin[0]) * kx;
    const z = -(l.at[1] - origin[1]) * M_LAT;
    return x * x + z * z > radiusM * radiusM ? [] : [{ kind: l.kind, x, z, rot: (l.angleDeg * Math.PI) / 180, scale: 1, size: l.size, seed: i / LANDMARKS.length }];
  });
}

/**
 * Around each factory, make sure every newer building type is in the first
 * view: the largest nearby shed becomes a solar warehouse, the next nearest
 * sheds factory units, and the nearest long building a worker dormitory.
 */
/** Selecting a factory frames it at this bearing (degrees, ExplorePage fitFactory). */
export const FACTORY_VIEW_BEARING_DEG = -28;

/**
 * Is a point (metres east / north of the factory) inside the first view of a
 * selected factory, clear of the side panels? `ahead` runs along the view
 * bearing; the view reaches ~75 m behind the factory and ~150 m ahead.
 */
export function inFactoryView(east: number, north: number, loose = false): boolean {
  const t = (FACTORY_VIEW_BEARING_DEG * Math.PI) / 180;
  const ahead = east * Math.sin(t) + north * Math.cos(t);
  const side = east * Math.cos(t) - north * Math.sin(t);
  // The factory list panel covers the upper left of the map (the ground ahead on the left side).
  const left = ahead < 0 ? -70 : -20 - ahead * 0.1;
  return ahead >= -75 && ahead <= 150 && side >= left && side <= (loose ? 45 + (ahead + 75) * 0.3 : 30 + (ahead + 75) * 0.25);
}

export function showcaseKinds(list: Building[], anchors: LonLat[], skip: (b: Building) => boolean = () => false, radiusM = 210): Map<Building, { kind: PropKind; height: number }> {
  const out = new Map<Building, { kind: PropKind; height: number }>();
  for (const a of anchors) {
    const kx = mLon(a[1]);
    // Pick from what the selected-factory view shows (the side panels cover the edges).
    const near = list
      .map((b) => {
        const x = (b.lon - a[0]) * kx, n = (b.lat - a[1]) * M_LAT;
        return { b, x, n, d: Math.hypot(x, n) };
      })
      .filter(({ b, d, x, n }) => d <= radiusM && inFactoryView(x, n, true) && !out.has(b) && !skip(b))
      .sort((p, q) => p.d - q.d);
    const sheds = near.filter(({ b }) => b.type === 0 && b.length * b.width >= 400);
    const solar = [...sheds].sort((p, q) => q.b.length * q.b.width - p.b.length * p.b.width)[0];
    if (solar) out.set(solar.b, { kind: 'bSolarWarehouse', height: solar.b.measuredHeight ? solar.b.height : Math.max(solar.b.height, 11) });
    for (const { b } of sheds.filter((s) => s !== solar).slice(0, 3)) out.set(b, { kind: 'bFactory', height: b.measuredHeight ? b.height : Math.max(b.height, 9) });
    const homes = near.filter(({ b }) => b.type !== 0 && b.length >= 14 && b.width >= 7);
    const dorm = homes.find(({ b }) => b.length >= 30) ?? homes[0];
    if (dorm) out.set(dorm.b, { kind: 'bDormitory', height: 15 });
  }
  return out;
}

export function buildingPlacements(list: Building[], origin: LonLat, opts: { radiusM?: number; max?: number; avoid?: (p: LonLat, b: Building) => boolean; upgradeRadiusM?: number; forced?: Map<Building, { kind: PropKind; height: number }> } = {}): Placement[] {
  const r = opts.radiusM ?? 1500;
  const kx = mLon(origin[1]);
  const out: (Placement & { d2: number })[] = [];
  const neighbours = industrialNeighbourCounts(list);
  list.forEach((b, i) => {
    const x = (b.lon - origin[0]) * kx;
    const z = -(b.lat - origin[1]) * M_LAT;
    const d2 = x * x + z * z;
    if (d2 > r * r) return;
    if (opts.avoid?.([b.lon, b.lat], b) || nearLandmark([b.lon, b.lat])) return;
    // Close to the view, some footprints get the newer Hi3D factory / solar warehouse / dormitory models.
    const { kind, height } = opts.forced?.get(b) ?? (d2 <= (opts.upgradeRadiusM ?? 0) ** 2 ? buildingKind(b, neighbours[i]) : { kind: BUILDING_PROP[b.type], height: b.height });
    out.push({ kind, x, z, rot: b.angle, scale: 1, size: [b.length, height, b.width], seed: footprintSeed(b), d2, ...(opts.forced?.has(b) ? { hi: true } : {}) });
  });
  out.sort((a, b) => a.d2 - b.d2);
  return out.slice(0, opts.max ?? 5000).map(({ d2: _d2, ...p }) => p);
}
