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
export function buildingPlacements(list: Building[], origin: LonLat, opts: { radiusM?: number; max?: number; avoid?: (p: LonLat, b: Building) => boolean } = {}): Placement[] {
  const r = opts.radiusM ?? 1500;
  const kx = mLon(origin[1]);
  const out: (Placement & { d2: number })[] = [];
  for (const b of list) {
    const x = (b.lon - origin[0]) * kx;
    const z = -(b.lat - origin[1]) * M_LAT;
    const d2 = x * x + z * z;
    if (d2 > r * r) continue;
    if (opts.avoid?.([b.lon, b.lat], b)) continue;
    out.push({ kind: BUILDING_PROP[b.type], x, z, rot: b.angle, scale: 1, size: [b.length, b.height, b.width], seed: hash01(Math.round(b.lon * 1e5), Math.round(b.lat * 1e5), 41), d2 });
  }
  out.sort((a, b) => a.d2 - b.d2);
  return out.slice(0, opts.max ?? 5000).map(({ d2: _d2, ...p }) => p);
}
