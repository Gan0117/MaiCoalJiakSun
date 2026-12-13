/** Generated street context follows OSM roads. Signals and traffic are illustrative, not surveyed. */
import type { LonLat } from '@/domain/geometry/polygon';
import { hash01, type Placement } from './scenery';

export interface ContextRoad { cls: string; line: LonLat[]; bridge?: boolean }
export const ROAD_WIDTH_M: Record<string, number> = { motorway: 22, trunk: 18, primary: 14, secondary: 11, tertiary: 9, minor: 7, service: 5 };
export interface StreetSegment { ax: number; az: number; bx: number; bz: number; width: number; cls: string; bridge: boolean }
export interface JunctionArm { dx: number; dz: number; width: number }
export interface StreetJunction { x: number; z: number; arms: JunctionArm[]; clearance: number }

export function streetNetwork(roads: ContextRoad[], origin: LonLat) {
  const kx = 111_320 * Math.cos(origin[1] * Math.PI / 180);
  const project = ([lon, lat]: LonLat) => [(lon - origin[0]) * kx, -(lat - origin[1]) * 110_574] as [number, number];
  const segments: StreetSegment[] = [];
  const cells = new Map<string, number[]>();
  const seen = new Set<string>();
  for (const road of roads) {
    const width = ROAD_WIDTH_M[road.cls];
    if (!width) continue;
    for (let i = 1; i < road.line.length; i++) {
      const a = road.line[i - 1], b = road.line[i];
      const ka = `${Math.round(a[0] * 1e6)},${Math.round(a[1] * 1e6)}`;
      const kb = `${Math.round(b[0] * 1e6)},${Math.round(b[1] * 1e6)}`;
      const id = `${road.cls}:${road.bridge}:${[ka, kb].sort().join(':')}`;
      if (seen.has(id)) continue;
      seen.add(id);
      const [ax, az] = project(a), [bx, bz] = project(b);
      if (Math.hypot(bx - ax, bz - az) < 0.1) continue;
      const index = segments.length;
      segments.push({ ax, az, bx, bz, width, cls: road.cls, bridge: !!road.bridge });
      const r = width / 2 + 1;
      for (let x = Math.floor((Math.min(ax, bx) - r) / 64); x <= Math.floor((Math.max(ax, bx) + r) / 64); x++) for (let z = Math.floor((Math.min(az, bz) - r) / 64); z <= Math.floor((Math.max(az, bz) + r) / 64); z++) {
        const cell = `${x}:${z}`, list = cells.get(cell) ?? [];
        list.push(index); cells.set(cell, list);
      }
    }
  }
  const at = (x: number, z: number, margin = 0): boolean => {
    const radius = Math.ceil(margin / 64);
    const cx = Math.floor(x / 64), cz = Math.floor(z / 64);
    for (let ox = -radius; ox <= radius; ox++) for (let oz = -radius; oz <= radius; oz++) {
      for (const i of cells.get(`${cx + ox}:${cz + oz}`) ?? []) {
        const s = segments[i];
        if (s.bridge) continue;
        const dx = s.bx - s.ax, dz = s.bz - s.az;
        const t = Math.max(0, Math.min(1, ((x - s.ax) * dx + (z - s.az) * dz) / (dx * dx + dz * dz)));
        if (Math.hypot(x - s.ax - t * dx, z - s.az - t * dz) < s.width / 2 + margin) return true;
      }
    }
    return false;
  };
  const contains = (p: LonLat, margin = 0) => { const [x, z] = project(p); return at(x, z, margin); };
  /** Closest road within `maxM`: gap from the point to its kerb, and its unit direction. */
  const nearest = (x: number, z: number, maxM: number): { gap: number; dx: number; dz: number; cls: string } | null => {
    const radius = Math.ceil(maxM / 64);
    const cx = Math.floor(x / 64), cz = Math.floor(z / 64);
    let best: { gap: number; dx: number; dz: number; cls: string } | null = null;
    for (let ox = -radius; ox <= radius; ox++) for (let oz = -radius; oz <= radius; oz++) {
      for (const i of cells.get(`${cx + ox}:${cz + oz}`) ?? []) {
        const s = segments[i];
        if (s.bridge) continue;
        const dx = s.bx - s.ax, dz = s.bz - s.az, len = Math.hypot(dx, dz);
        if (len < 1) continue;
        const t = Math.max(0, Math.min(1, ((x - s.ax) * dx + (z - s.az) * dz) / (len * len)));
        const gap = Math.hypot(x - s.ax - t * dx, z - s.az - t * dz) - s.width / 2;
        if (gap <= maxM && (!best || gap < best.gap)) best = { gap, dx: dx / len, dz: dz / len, cls: s.cls };
      }
    }
    return best;
  };
  return { segments, at, contains, nearest };
}

export function streetJunctions(
  roads: ContextRoad[],
  origin: LonLat,
  radius = 750,
  prebuilt?: ReturnType<typeof streetNetwork>,
): StreetJunction[] {
  const network = prebuilt ?? streetNetwork(roads.filter((r) => !r.bridge && !['motorway', 'trunk', 'service'].includes(r.cls)), origin);
  const nodes = new Map<string, { x: number; z: number; arms: JunctionArm[]; eligible: boolean }>();
  const kx = 111_320 * Math.cos(origin[1] * Math.PI / 180);
  const eligibleSegments: StreetSegment[] = [];
  for (const s of network.segments) {
    if (s.bridge || ['motorway', 'trunk', 'service'].includes(s.cls)) continue;
    const length = Math.hypot(s.bx - s.ax, s.bz - s.az);
    if (length < 5) continue;
    if (Math.min(s.ax, s.bx) <= radius && Math.max(s.ax, s.bx) >= -radius && Math.min(s.az, s.bz) <= radius && Math.max(s.az, s.bz) >= -radius) {
      eligibleSegments.push(s);
    }
    for (const reverse of [false, true]) {
      const x = reverse ? s.bx : s.ax, z = reverse ? s.bz : s.az;
      if (x * x + z * z > radius * radius) continue;
      const id = `${Math.round((origin[0] + x / kx) * 1e5)}:${Math.round((origin[1] - z / 110_574) * 1e5)}`;
      const node = nodes.get(id) ?? { x, z, arms: [], eligible: false };
      const sign = reverse ? -1 : 1, dx = (s.bx - s.ax) / length * sign, dz = (s.bz - s.az) / length * sign;
      if (!node.arms.some((a) => a.dx * dx + a.dz * dz > 0.92)) node.arms.push({ dx, dz, width: s.width });
      node.eligible ||= ['primary', 'secondary', 'tertiary', 'minor'].includes(s.cls);
      nodes.set(id, node);
    }
  }
  // Spatial cell hash (64m) avoids O(S^2) pair checks while finding T-junction intersections.
  const segCells = new Map<string, number[]>();
  const checkedPairs = new Set<string>();
  for (let i = 0; i < eligibleSegments.length; i++) {
    const s = eligibleSegments[i];
    for (let cx = Math.floor(Math.min(s.ax, s.bx) / 64); cx <= Math.floor(Math.max(s.ax, s.bx) / 64); cx++) {
      for (let cz = Math.floor(Math.min(s.az, s.bz) / 64); cz <= Math.floor(Math.max(s.az, s.bz) / 64); cz++) {
        const k = `${cx}:${cz}`;
        const list = segCells.get(k);
        if (list) list.push(i);
        else segCells.set(k, [i]);
      }
    }
  }
  for (const list of segCells.values()) {
    for (let p = 0; p < list.length; p++) {
      for (let q = p + 1; q < list.length; q++) {
        const i = list[p], k = list[q];
        const pairKey = i < k ? `${i}:${k}` : `${k}:${i}`;
        if (checkedPairs.has(pairKey)) continue;
        checkedPairs.add(pairKey);
        const a = eligibleSegments[i], b = eligibleSegments[k];
        if (Math.max(a.ax, a.bx) < Math.min(b.ax, b.bx) || Math.max(b.ax, b.bx) < Math.min(a.ax, a.bx) || Math.max(a.az, a.bz) < Math.min(b.az, b.bz) || Math.max(b.az, b.bz) < Math.min(a.az, a.bz)) continue;
        const adx = a.bx - a.ax, adz = a.bz - a.az, bdx = b.bx - b.ax, bdz = b.bz - b.az;
        const determinant = adx * bdz - adz * bdx;
        if (Math.abs(determinant) < 1e-5) continue;
        const qx = b.ax - a.ax, qz = b.az - a.az;
        const t = (qx * bdz - qz * bdx) / determinant, u = (qx * adz - qz * adx) / determinant;
        if (t < -1e-6 || t > 1.000001 || u < -1e-6 || u > 1.000001) continue;
        const x = a.ax + t * adx, z = a.az + t * adz;
        if (x * x + z * z > radius * radius) continue;
        const id = `${Math.round((origin[0] + x / kx) * 1e5)}:${Math.round((origin[1] - z / 110_574) * 1e5)}`;
        const node = nodes.get(id) ?? { x, z, arms: [], eligible: false };
        for (const [s, fraction] of [[a, t], [b, u]] as const) {
          const length = Math.hypot(s.bx - s.ax, s.bz - s.az);
          for (const direction of [-1, 1]) {
            if ((direction < 0 ? fraction : 1 - fraction) * length < 3) continue;
            const dx = (s.bx - s.ax) / length * direction, dz = (s.bz - s.az) / length * direction;
            if (!node.arms.some((arm) => arm.dx * dx + arm.dz * dz > 0.92)) node.arms.push({ dx, dz, width: s.width });
          }
          node.eligible ||= ['primary', 'secondary', 'tertiary', 'minor'].includes(s.cls);
        }
        nodes.set(id, node);
      }
    }
  }
  const result: StreetJunction[] = [];
  for (const n of [...nodes.values()].sort((a, b) => a.x * a.x + a.z * a.z - b.x * b.x - b.z * b.z)) {
    if (!n.eligible || n.arms.length < 3 || n.arms.length > 4 || result.some((p) => Math.hypot(p.x - n.x, p.z - n.z) < 45)) continue;
    result.push({ x: n.x, z: n.z, arms: n.arms, clearance: Math.max(...n.arms.map((a) => a.width)) / 2 + 2 });
    if (result.length >= 20) break;
  }
  return result;
}

export function signalPlacements(junctions: StreetJunction[], avoid: (x: number, z: number) => boolean): Placement[] {
  const out: Placement[] = [];
  for (const j of junctions) for (const a of j.arms) {
    const distance = j.clearance + 7, offset = a.width / 2 + 1.1;
    const x = j.x + a.dx * distance + a.dz * offset, z = j.z + a.dz * distance - a.dx * offset;
    if (!avoid(x, z)) out.push({ kind: 'trafficSignal', x, z, rot: Math.atan2(a.dx, a.dz), scale: 1, seed: hash01(Math.round(x), Math.round(z), 197) });
  }
  return out;
}
