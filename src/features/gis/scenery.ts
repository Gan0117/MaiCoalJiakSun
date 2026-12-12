/**
 * Pure placement rules for the 3D environment's scenery (no three.js, testable).
 *
 * Two sources, both labelled in the UI:
 *  - OSM vegetation: oil palms on OSM orchard/plantation polygons (planted on
 *    an irregular, seeded distribution), trees in OSM wood and
 *    park polygons, sparse trees on grass. The polygons are real OSM data; the
 *    individual tree positions are generated, not surveyed.
 *  - Site dressing: perimeter planting, parked cars and container trucks in an
 *    illustrative yard around each factory. Purely illustrative: no survey,
 *    parking count or logistics data is implied.
 *
 * Frame: local metres, x east, y up, z south (same as the site layer).
 */
import type { LonLat } from '@/domain/geometry/polygon';
import type { Rect } from '@/features/studio/layout';

export type PropKind = 'rainTree' | 'canopyTree' | 'palm' | 'shrub' | 'truck' | 'car' | 'cityCar' | 'trafficSignal' | 'bWarehouse' | 'bTerrace' | 'bShophouse' | 'bHouse' | 'utilitySkid' | 'bFactory' | 'bSolarWarehouse' | 'bDormitory' | 'sewagePlant' | 'substation';

export interface Placement {
  kind: PropKind;
  x: number;
  z: number;
  /** Rotation about the vertical axis (radians). */
  rot: number;
  scale: number;
  /** Per-axis size [x, y, z] in metres, for unit-box props (buildings); overrides scale. */
  size?: [number, number, number];
  /** Stable per-object seed (e.g. for colour variants), independent of the view origin. */
  seed?: number;
  /** Far from the camera: draw the low-poly model. */
  lod?: boolean;
  /** Close to the camera: draw the high-detail model. */
  hi?: boolean;
}

/** Deterministic hash → [0, 1). Same cell, same tree, wherever the camera is. */
export function hash01(a: number, b: number, seed = 0): number {
  let h = Math.imul(a | 0, 374761393) ^ Math.imul(b | 0, 668265263) ^ Math.imul(seed | 0, 2246822519);
  // murmur3 finaliser: full avalanche, so evenly spaced inputs still look random.
  h ^= h >>> 16;
  h = Math.imul(h, 0x85ebca6b);
  h ^= h >>> 13;
  h = Math.imul(h, 0xc2b2ae35);
  h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
}

/** Even-odd point-in-polygon over every ring (outer rings and holes alike). */
export function pointInRings(p: LonLat, rings: LonLat[][]): boolean {
  let inside = false;
  for (const ring of rings) {
    for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
      const [xi, yi] = ring[i];
      const [xj, yj] = ring[j];
      if (yi > p[1] !== yj > p[1] && p[0] < ((xj - xi) * (p[1] - yi)) / (yj - yi) + xi) inside = !inside;
    }
  }
  return inside;
}

const M_PER_DEG_LAT = 110_574;
const mPerDegLon = (lat: number) => 111_320 * Math.cos((lat * Math.PI) / 180);

export interface VegetationArea {
  /** Polygon rings (outer + holes) in lon/lat. */
  rings: LonLat[][];
  kind: 'plantation' | 'wood' | 'park' | 'grass';
}

/** Spacing (m) and prop for each OSM vegetation kind. */
export const VEGETATION_RULES: Record<VegetationArea['kind'], { kind: PropKind; spacingM: number; keep: number; jitterM: number; stagger: boolean }> = {
  plantation: { kind: 'palm', spacingM: 9, keep: 0.98, jitterM: 4.1, stagger: false },
  wood: { kind: 'rainTree', spacingM: 12, keep: 0.85, jitterM: 5.5, stagger: false },
  park: { kind: 'rainTree', spacingM: 20, keep: 0.55, jitterM: 6, stagger: false },
  grass: { kind: 'rainTree', spacingM: 30, keep: 0.3, jitterM: 9, stagger: false },
};

/** Map an OpenMapTiles landcover/park feature to a vegetation kind (null = no trees). */
export function vegetationKind(sourceLayer: string, cls?: unknown, subclass?: unknown): VegetationArea['kind'] | null {
  if (sourceLayer === 'park') return 'park';
  if (sourceLayer !== 'landcover') return null;
  if (cls === 'farmland') return subclass === 'orchard' || subclass === 'plantation' ? 'plantation' : null;
  if (cls === 'wood') return 'wood';
  if (cls === 'grass') return subclass === 'grass' || subclass === 'meadow' || subclass === 'park' ? 'grass' : null;
  return null;
}

/**
 * Scatter props over vegetation areas inside a lon/lat window. The grid is
 * anchored to whole degrees, so panning never moves an existing tree.
 * Output positions are local metres from `origin`.
 */
export function scatterVegetation(
  areas: VegetationArea[],
  window: { west: number; south: number; east: number; north: number },
  origin: LonLat,
  opts: { max?: number; avoid?: (p: LonLat) => boolean; /** Spacing multiplier for sparse far-view planting (≥ 1). */ spacingScale?: number } = {},
): Placement[] {
  const out: Placement[] = [];
  const max = opts.max ?? 6000;
  const sc = Math.max(1, opts.spacingScale ?? 1);
  const latRef = Math.round(origin[1] * 10) / 10;
  const kx = mPerDegLon(origin[1]);
  // Vector tiles overlap at their edges, so one polygon can arrive twice: one tree per grid cell.
  const seen = new Set<string>();
  for (const area of areas) {
    const rule = VEGETATION_RULES[area.kind];
    // Bounding box of this area, clipped to the window.
    let w = Infinity, s = Infinity, e = -Infinity, n = -Infinity;
    for (const r of area.rings) for (const [lon, lat] of r) {
      w = Math.min(w, lon); e = Math.max(e, lon); s = Math.min(s, lat); n = Math.max(n, lat);
    }
    w = Math.max(w, window.west); e = Math.min(e, window.east); s = Math.max(s, window.south); n = Math.min(n, window.north);
    if (w >= e || s >= n) continue;
    const dLat = (rule.spacingM * sc) / M_PER_DEG_LAT;
    const dLon = (rule.spacingM * sc) / mPerDegLon(latRef);
    const seed = rule.spacingM * 7 + rule.kind.length;
    for (let iy = Math.floor(s / dLat); iy * dLat <= n; iy++) {
      const shift = rule.stagger && iy % 2 ? 0.5 : 0;
      for (let ix = Math.floor(w / dLon) - 1; (ix + shift) * dLon <= e; ix++) {
        const key = `${rule.spacingM * sc}:${ix}:${iy}`;
        // Broad density variation makes groves and small clearings, rather than visible planting rows.
        const patch = hash01(Math.floor(ix / 7), Math.floor(iy / 7), seed + 19);
        const woodland = area.kind === 'wood' || area.kind === 'plantation';
        const density = woodland ? 0.78 + patch * 0.22 : 0.32 + patch * 0.68;
        if (seen.has(key) || hash01(ix, iy, seed + 1) > rule.keep * density) continue;
        const jx = (hash01(ix, iy, seed + 2) - 0.5) * 2 * rule.jitterM * sc;
        const jy = (hash01(ix, iy, seed + 3) - 0.5) * 2 * rule.jitterM * sc;
        // Resolve close pairs using a stable cell priority, independent of tiles and view clipping.
        const priority = hash01(ix, iy, seed + 20);
        let crowded = false;
        for (let oy = -1; oy <= 1 && !crowded; oy++) for (let ox = -1; ox <= 1; ox++) {
          if ((!ox && !oy) || hash01(ix + ox, iy + oy, seed + 20) >= priority) continue;
          const neighbourShift = rule.stagger && (iy + oy) % 2 ? 0.5 : 0;
          const nx = (ox + neighbourShift - shift) * rule.spacingM * sc + (hash01(ix + ox, iy + oy, seed + 2) - 0.5) * 2 * rule.jitterM * sc;
          const ny = oy * rule.spacingM * sc + (hash01(ix + ox, iy + oy, seed + 3) - 0.5) * 2 * rule.jitterM * sc;
          if (Math.hypot(nx - jx, ny - jy) < rule.spacingM * sc * 0.42) { crowded = true; break; }
        }
        if (crowded) continue;
        const p: LonLat = [(ix + shift) * dLon + jx / mPerDegLon(latRef), iy * dLat + jy / M_PER_DEG_LAT];
        if (p[0] < w || p[0] > e || p[1] < s || p[1] > n) continue;
        if (!pointInRings(p, area.rings) || opts.avoid?.(p)) continue;
        seen.add(key);
        const species = hash01(ix, iy, seed + 23);
        const palm = area.kind === 'plantation' && hash01(Math.floor(ix / 2), Math.floor(iy / 2), seed + 22) >= 0.62;
        const understory = !palm && species < (area.kind === 'grass' ? 0.4 : woodland ? 0.04 : 0.1);
        const kind: PropKind = palm ? 'palm' : understory ? 'shrub' : species < 0.75 ? 'canopyTree' : rule.kind === 'palm' ? 'rainTree' : rule.kind;
        out.push({
          kind,
          x: (p[0] - origin[0]) * kx,
          z: -(p[1] - origin[1]) * M_PER_DEG_LAT,
          rot: hash01(ix, iy, seed + 4) * Math.PI * 2,
          scale: 0.55 + hash01(ix, iy, seed + 5) * 0.65,
          seed: hash01(ix, iy, seed + 6),
        });
        if (out.length >= max) return out;
      }
    }
  }
  return out;
}

export interface Yard {
  /** Illustrative yard around the building (local metres). */
  rect: Rect;
  /** Paved parking strip, if one fits. */
  parking: Rect | null;
  /** Gap left in the perimeter planting for the gate. */
  gate: [number, number, number, number];
}

const overlaps = (x: number, z: number, r: Rect, m: number) => x > r[0] - m && x < r[2] + m && z > r[1] - m && z < r[3] + m;

/**
 * Illustrative site dressing for a building of `width × depth` at (0,0) in its
 * local frame: a yard `margin` m around it, planting along the yard edge, a
 * row of parked cars on the widest side and trucks at a loading side.
 * `avoid` boxes (e.g. a neighbour block) get nothing placed on them.
 */
export function siteDressing(width: number, depth: number, opts: { margin?: number; yard?: Rect; avoid?: Rect[]; seed?: number } = {}): { yard: Yard; props: Placement[] } {
  const margin = opts.margin ?? 18;
  const rect: Rect = opts.yard ?? [-margin, -margin, width + margin, depth + margin];
  const avoid = [[0, 0, width, depth] as Rect, ...(opts.avoid ?? [])];
  const seed = opts.seed ?? 1;
  const [x0, z0, x1, z1] = rect;
  const props: Placement[] = [];
  const free = (x: number, z: number, m = 2.5) => !avoid.some((r) => overlaps(x, z, r, m));

  // Gaps between building and yard edge: north (z<0), south, west, east.
  const gaps = { north: 0 - z0, south: z1 - depth, west: 0 - x0, east: x1 - width };
  const sides = (Object.keys(gaps) as (keyof typeof gaps)[]).sort((a, b) => gaps[b] - gaps[a]);
  const parkSide = gaps[sides[0]] >= 8 ? sides[0] : null;
  const loadSide = sides.find((s) => s !== parkSide && gaps[s] >= 10) ?? null;

  // Gate: middle of the parking side (or the south edge).
  const gateSide = parkSide ?? 'south';
  const gateC = gateSide === 'north' || gateSide === 'south' ? (x0 + x1) / 2 : (z0 + z1) / 2;
  const gate: Yard['gate'] = gateSide === 'north' ? [gateC - 7, z0 - 1, gateC + 7, z0 + 3] : gateSide === 'south' ? [gateC - 7, z1 - 3, gateC + 7, z1 + 1] : gateSide === 'west' ? [x0 - 1, gateC - 7, x0 + 3, gateC + 7] : [x1 - 3, gateC - 7, x1 + 1, gateC + 7];
  const inGate = (x: number, z: number) => x >= gate[0] && x <= gate[2] && z >= gate[1] && z <= gate[3];

  // Perimeter planting: trees every 16 m, shrubs between, palms by the gate.
  const inset = 2;
  const edges: [number, number, number, number][] = [
    [x0 + inset, z0 + inset, x1 - inset, z0 + inset],
    [x1 - inset, z0 + inset, x1 - inset, z1 - inset],
    [x1 - inset, z1 - inset, x0 + inset, z1 - inset],
    [x0 + inset, z1 - inset, x0 + inset, z0 + inset],
  ];
  let k = 0;
  for (const [ax, az, bx, bz] of edges) {
    const len = Math.hypot(bx - ax, bz - az);
    for (let d = 4; d < len - 2; d += 8, k++) {
      const along = d + (hash01(k, 31, seed) - 0.5) * 3.5;
      const cross = (hash01(k, 33, seed) - 0.5) * 1.3;
      const x = ax + ((bx - ax) * along - (bz - az) * cross) / len;
      const z = az + ((bz - az) * along + (bx - ax) * cross) / len;
      if (inGate(x, z) || !free(x, z)) continue;
      const tree = hash01(k, 35, seed) > 0.38;
      props.push({ kind: tree ? k % 5 ? 'canopyTree' : 'rainTree' : 'shrub', x, z, rot: hash01(k, 3, seed) * Math.PI * 2, scale: tree ? 0.5 + hash01(k, 5, seed) * 0.5 : 0.75 + hash01(k, 7, seed) * 0.6, seed: hash01(k, 37, seed) });
    }
  }
  const gx = (gate[0] + gate[2]) / 2;
  const gz = (gate[1] + gate[3]) / 2;
  const across = gateSide === 'north' || gateSide === 'south';
  for (const sgn of [-1, 1]) {
    const x = across ? gx + sgn * 9 : gx;
    const z = across ? gz : gz + sgn * 9;
    if (free(x, z, 1)) props.push({ kind: 'palm', x, z, rot: hash01(sgn + 5, 11, seed) * 6.28, scale: 0.85 });
  }

  // Parking: perpendicular bays (2.6 m) in a strip along the building on the widest side.
  let parking: Rect | null = null;
  if (parkSide) {
    const bay = 2.6;
    const stripD = 5.5;
    const off = 4; // from the building wall
    const alongX = parkSide === 'north' || parkSide === 'south';
    const a0 = alongX ? 2 : 2;
    const a1 = alongX ? width - 2 : depth - 2;
    const c = parkSide === 'north' ? -off - stripD / 2 : parkSide === 'south' ? depth + off + stripD / 2 : parkSide === 'west' ? -off - stripD / 2 : width + off + stripD / 2;
    parking = alongX ? [a0, c - stripD / 2, a1, c + stripD / 2] : [c - stripD / 2, a0, c + stripD / 2, a1];
    const n = Math.floor((a1 - a0) / bay);
    for (let i = 0; i < n; i++) {
      if (hash01(i, 17, seed) > 0.62) continue; // some bays empty
      const a = a0 + (i + 0.5) * bay;
      const x = alongX ? a : c;
      const z = alongX ? c : a;
      if (!free(x, z, 0.5) || inGate(x, z)) continue;
      // Nose towards the building, small parking wobble.
      const base = parkSide === 'north' ? Math.PI : parkSide === 'south' ? 0 : parkSide === 'west' ? Math.PI / 2 : -Math.PI / 2;
      props.push({ kind: i % 3 ? 'cityCar' : 'car', x, z, rot: base + (hash01(i, 19, seed) - 0.5) * 0.12, scale: 1, seed: hash01(i, 23, seed) });
    }
  }

  // Loading side: one or two trucks parked parallel to the wall.
  if (loadSide) {
    const alongX = loadSide === 'north' || loadSide === 'south';
    const c = loadSide === 'north' ? -5 : loadSide === 'south' ? depth + 5 : loadSide === 'west' ? -5 : width + 5;
    const span = alongX ? width : depth;
    const count = span > 45 ? 2 : 1;
    for (let i = 0; i < count; i++) {
      const a = span * (count === 2 ? (i === 0 ? 0.3 : 0.72) : 0.5);
      const x = alongX ? a : c;
      const z = alongX ? c : a;
      if (!free(x, z, 0)) continue;
      // Vehicle props are normalised with their length along z.
      props.push({ kind: 'truck', x, z, rot: alongX ? Math.PI / 2 : 0, scale: 1 });
    }
  }
  return { yard: { rect, parking, gate }, props };
}

/** Kerb-to-tree offset (m from the centre line) per OpenMapTiles road class; others get no street trees. */
export const STREET_TREE_OFFSET_M: Record<string, number> = { trunk: 12, primary: 10, secondary: 9, tertiary: 8, minor: 6.5 };

export interface RoadLamp { x: number; z: number; rot: number }

/** Generated lamps along the actual road edges, close to the camera, with no building/yard collisions. */
export function roadLamps(roads: { cls: string; line: LonLat[] }[], origin: LonLat, avoid: (p: LonLat) => boolean): RoadLamp[] {
  const out: RoadLamp[] = [];
  const seen = new Set<string>();
  const kx = mPerDegLon(origin[1]);
  for (const { cls, line } of roads) {
    const off = STREET_TREE_OFFSET_M[cls];
    if (!off) continue;
    let carry = 0;
    for (let i = 1; i < line.length; i++) {
      const ax = (line[i - 1][0] - origin[0]) * kx, az = -(line[i - 1][1] - origin[1]) * M_PER_DEG_LAT;
      const bx = (line[i][0] - origin[0]) * kx, bz = -(line[i][1] - origin[1]) * M_PER_DEG_LAT;
      const length = Math.hypot(bx - ax, bz - az);
      if (length < 0.01) continue;
      const dx = (bx - ax) / length, dz = (bz - az) / length;
      for (let t = 52 - carry; t < length; t += 52) for (const side of [-1, 1]) {
        const x = ax + dx * t - dz * (off - 2) * side;
        const z = az + dz * t + dx * (off - 2) * side;
        if (x * x + z * z > 420 ** 2) continue;
        // Fixed geographic grid, independent of the view's moving local origin.
        const lon = origin[0] + x / kx, lat = origin[1] - z / M_PER_DEG_LAT;
        const key = `${Math.round(lon * 25000)}:${Math.round(lat * 25000)}`;
        if (seen.has(key) || avoid([lon, lat])) continue;
        seen.add(key);
        out.push({ x, z, rot: Math.atan2(dx * side, dz * side) });
      }
      carry = (carry + length) % 52;
    }
  }
  return out.sort((a, b) => a.x * a.x + a.z * a.z - b.x * b.x - b.z * b.z).slice(0, 100);
}

/**
 * Street trees along real OSM road centre lines (both sides, every
 * `spacingM`), positions generated. Deduplicated on a 4 m grid because
 * vector tiles repeat geometry in their edge buffers.
 */
export function streetTrees(
  roads: { cls: string; line: LonLat[] }[],
  window: { west: number; south: number; east: number; north: number },
  origin: LonLat,
  opts: { spacingM?: number; max?: number; avoid?: (p: LonLat) => boolean } = {},
): Placement[] {
  const spacing = opts.spacingM ?? 18;
  const max = opts.max ?? 3000;
  const kx = mPerDegLon(origin[1]);
  const seen = new Set<string>();
  const out: Placement[] = [];
  for (const { cls, line } of roads) {
    const off = STREET_TREE_OFFSET_M[cls];
    if (!off || line.length < 2) continue;
    // Walk the line in local metres; trees at global arc positions keep their place when re-tiled.
    const pts = line.map(([lon, lat]) => [(lon - origin[0]) * kx, -(lat - origin[1]) * M_PER_DEG_LAT] as [number, number]);
    let carry = 0;
    for (let i = 1; i < pts.length; i++) {
      const [ax, az] = pts[i - 1];
      const [bx, bz] = pts[i];
      const len = Math.hypot(bx - ax, bz - az);
      if (len < 1e-6) continue;
      const nx = -(bz - az) / len;
      const nz = (bx - ax) / len;
      for (let d = spacing - carry; d < len; d += spacing) {
        const cx = ax + ((bx - ax) * d) / len;
        const cz = az + ((bz - az) * d) / len;
        for (const side of [-1, 1]) {
          const worldX = Math.round((origin[0] + cx / kx) * 1e6), worldY = Math.round((origin[1] - cz / M_PER_DEG_LAT) * 1e6);
          const along = (hash01(worldX, worldY, side + 98) - 0.5) * 6;
          const edge = off + (hash01(worldX, worldY, side + 99) - 0.5) * 1.8;
          const x = cx + (bx - ax) / len * along + nx * edge * side;
          const z = cz + (bz - az) / len * along + nz * edge * side;
          const key = `${Math.round(x / 4)}:${Math.round(z / 4)}`;
          if (seen.has(key)) continue;
          const p: LonLat = [origin[0] + x / kx, origin[1] - z / M_PER_DEG_LAT];
          if (p[0] < window.west || p[0] > window.east || p[1] < window.south || p[1] > window.north) continue;
          if (opts.avoid?.(p)) continue;
          seen.add(key);
          const h = hash01(worldX, worldY, 91 + side);
          out.push({ kind: h > 0.3 ? 'canopyTree' : 'rainTree', x, z, rot: h * Math.PI * 2, scale: 0.42 + hash01(worldY, worldX, 92 + side) * 0.3, seed: h });
          if (out.length >= max) return out;
        }
      }
      carry = (carry + len) % spacing;
    }
  }
  return out;
}

/** Lane offset (m from centre line) per road class that gets illustrative parked/stopped traffic. */
export const TRAFFIC_LANE_M: Record<string, number> = { trunk: 4.5, primary: 3.5, secondary: 2.8, tertiary: 2.3, minor: 1.7, service: 1.2 };

/** Small irregular verge groves soften large open gaps between existing buildings and roads. */
export function vergeGroves(
  roads: { cls: string; line: LonLat[] }[],
  window: { west: number; south: number; east: number; north: number },
  origin: LonLat,
  avoid: (p: LonLat) => boolean,
): Placement[] {
  const anchors = streetTrees(roads, window, origin, { spacingM: 48, max: 1800, avoid });
  const kx = mPerDegLon(origin[1]);
  const result: Placement[] = [];
  for (const p of anchors) {
    const seed = Math.round((p.seed ?? 0.5) * 1e6);
    if (hash01(seed, 1, 221) > 0.58) continue;
    const reach = 10 + hash01(seed, 2, 221) * 24;
    const x = p.x + Math.cos(p.rot) * reach, z = p.z + Math.sin(p.rot) * reach;
    for (let i = 0; i < 3; i++) {
      const px = x + (hash01(seed, i, 223) - 0.5) * 8, pz = z + (hash01(seed, i, 227) - 0.5) * 8;
      const location: LonLat = [origin[0] + px / kx, origin[1] - pz / M_PER_DEG_LAT];
      if (location[0] < window.west || location[0] > window.east || location[1] < window.south || location[1] > window.north || avoid(location)) continue;
      result.push({ kind: i === 0 ? 'canopyTree' : 'shrub', x: px, z: pz, rot: p.rot + i, scale: i === 0 ? 0.42 + hash01(seed, i, 229) * 0.34 : 0.8 + hash01(seed, i, 231) * 0.5, seed: p.seed });
      if (result.length >= 1200) return result;
    }
  }
  return result;
}

/**
 * Illustrative vehicles on real OSM roads: about one per `gapM` per lane,
 * kept by hash so ~half the slots are empty. Cars drive on the left
 * (Malaysia). Not traffic data.
 */
export function roadVehicles(
  roads: { cls: string; line: LonLat[] }[],
  window: { west: number; south: number; east: number; north: number },
  origin: LonLat,
  opts: { gapM?: number; max?: number; avoid?: (p: LonLat) => boolean } = {},
): Placement[] {
  const gap = opts.gapM ?? 45;
  const max = opts.max ?? 600;
  const kx = mPerDegLon(origin[1]);
  const seen = new Set<string>();
  const out: Placement[] = [];
  for (const { cls, line } of roads) {
    const lane = TRAFFIC_LANE_M[cls];
    if (!lane || line.length < 2) continue;
    const pts = line.map(([lon, lat]) => [(lon - origin[0]) * kx, -(lat - origin[1]) * M_PER_DEG_LAT] as [number, number]);
    for (let i = 1; i < pts.length; i++) {
      const [ax, az] = pts[i - 1];
      const [bx, bz] = pts[i];
      const len = Math.hypot(bx - ax, bz - az);
      if (len < 8) continue;
      const dx = (bx - ax) / len;
      const dz = (bz - az) / len;
      for (let d = gap / 2; d < len - 4; d += gap) {
        const cx = ax + dx * d;
        const cz = az + dz * d;
        for (const side of [-1, 1]) {
          // Keep left: the lane on the left of the travel direction; side flips direction.
          const x = cx + dz * lane * side;
          const z = cz - dx * lane * side;
          const key = `${Math.round(x / 2)}:${Math.round(z / 2)}`;
          if (seen.has(key)) continue;
          seen.add(key);
          const seedX = Math.round((origin[0] + x / kx) * 1e6), seedY = Math.round((origin[1] - z / M_PER_DEG_LAT) * 1e6);
          if (hash01(seedX, seedY, 77) > 0.65) continue;
          const p: LonLat = [origin[0] + x / kx, origin[1] - z / M_PER_DEG_LAT];
          if (p[0] < window.west || p[0] > window.east || p[1] < window.south || p[1] > window.north || opts.avoid?.(p)) continue;
          // Prop length is along z: heading angle so +z points along travel.
          const heading = Math.atan2(dx * -side, dz * -side);
          const seed = hash01(seedX, seedY, 78);
          const truck = ['trunk', 'primary', 'secondary'].includes(cls) && seed < 0.12;
          out.push({ kind: truck ? 'truck' : seed > 0.35 ? 'cityCar' : 'car', x, z, rot: heading, scale: 1, seed });
          if (out.length >= max) return out;
        }
      }
    }
  }
  return out;
}
