/** Street-scale paving and planted forecourts around real building placements. */
import * as THREE from 'three';
import { hash01, type Placement } from './scenery';
import { DetailBatch } from './sceneDetails';
import { dressSurface, type SurfaceKind } from './surfaceMaterials';
import type { StreetJunction } from './trafficContext';

interface SurfaceBatch { positions: number[]; uv: number[] }

/** Daylight ground shade follows building height and footprint, without per-object shadow maps. */
export function buildingGroundShadows(buildings: Placement[]): THREE.Group {
  const group = new THREE.Group();
  for (const soft of [true, false]) {
    const positions: number[] = [];
    for (const p of buildings) {
      if (!p.size) continue;
      const [w, h, d] = p.size, c = Math.cos(p.rot), s = Math.sin(p.rot);
      const points: [number, number][] = [];
      for (const x of [-w / 2, w / 2]) for (const z of [-d / 2, d / 2]) for (const top of [false, true]) {
        points.push([p.x + x * c + z * s + (top ? h * 0.5 : 0), p.z - x * s + z * c - (top ? h * 0.75 : 0)]);
      }
      points.sort((a, b) => a[0] - b[0] || a[1] - b[1]);
      const cross = (a: number[], b: number[], c: number[]) => (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
      const lower: [number, number][] = [], upper: [number, number][] = [];
      for (const point of points) { while (lower.length > 1 && cross(lower[lower.length - 2], lower[lower.length - 1], point) <= 0) lower.pop(); lower.push(point); }
      for (const point of [...points].reverse()) { while (upper.length > 1 && cross(upper[upper.length - 2], upper[upper.length - 1], point) <= 0) upper.pop(); upper.push(point); }
      const hull = [...lower.slice(0, -1), ...upper.slice(0, -1)].map(([x, z]) => {
        if (!soft) return new THREE.Vector2(x, z);
        const dx = x - p.x - h * 0.25, dz = z - p.z + h * 0.375, r = Math.hypot(dx, dz) || 1;
        return new THREE.Vector2(x + dx / r * 0.8, z + dz / r * 0.8);
      });
      for (const triangle of THREE.ShapeUtils.triangulateShape(hull, [])) for (const i of triangle) positions.push(hull[i].x, soft ? 0.075 : 0.078, hull[i].y);
    }
    if (!positions.length) continue;
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    const material = new THREE.MeshBasicMaterial({ color: '#28382f', transparent: true, opacity: soft ? 0.045 : 0.14, depthWrite: false, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
    const mesh = new THREE.Mesh(geometry, material);
    mesh.renderOrder = 1;
    group.add(mesh);
  }
  return group;
}

export function neighbourhoodContext(placements: Placement[], clear: (x: number, z: number, margin: number) => boolean) {
  const batches = new Map<SurfaceKind, SurfaceBatch>();
  const detail = new DetailBatch();
  const props: Placement[] = [];
  const ground = new THREE.Group();
  const add = (kind: SurfaceKind, p: Placement, x0: number, z0: number, x1: number, z1: number, y: number) => {
    const batch = batches.get(kind) ?? { positions: [], uv: [] };
    const c = Math.cos(p.rot), s = Math.sin(p.rot);
    const tileOffset = (p.seed ?? 0) * 12;
    for (const [x, z] of [[x0, z0], [x0, z1], [x1, z0], [x1, z0], [x0, z1], [x1, z1]]) {
      batch.positions.push(p.x + x * c + z * s, y, p.z - x * s + z * c);
      batch.uv.push((x + tileOffset) / 12, (z + tileOffset) / 12);
    }
    batches.set(kind, batch);
  };
  const buildings = placements.filter((p) => p.size && !p.lod && p.x * p.x + p.z * p.z < 650 ** 2)
    .sort((a, b) => a.x * a.x + a.z * a.z - b.x * b.x - b.z * b.z).slice(0, 300);
  for (const p of buildings) {
    const [w, , d] = p.size!;
    const industrial = p.kind === 'bWarehouse' || p.kind === 'bShophouse';
    const c = Math.cos(p.rot), s = Math.sin(p.rot);
    const world = (x: number, z: number) => [p.x + x * c + z * s, p.z - x * s + z * c] as const;
    const safe = (x0: number, z0: number, x1: number, z1: number) => [[x0, z0], [x1, z0], [x0, z1], [x1, z1], [(x0 + x1) / 2, (z0 + z1) / 2]].every(([x, z]) => clear(...world(x, z), 0.6));
    // Only the known footprint gets a base pad; outside surfaces must fit clear ground.
    add('concrete', p, -w / 2, -d / 2, w / 2, d / 2, 0.045);
    for (const side of [1, -1]) {
      const span = Math.min(w * 0.75, industrial ? 30 : 7);
      const depth = industrial ? 5.6 : 2.8;
      const z0 = side > 0 ? d / 2 + 0.35 : -d / 2 - 0.35 - depth;
      const z1 = z0 + depth;
      if (!safe(-span / 2, z0, span / 2, z1)) continue;
      add(industrial ? 'asphalt' : 'concrete', p, -span / 2, z0, span / 2, z1, 0.06);
      if (industrial) {
        const bays = Math.floor(span / 2.8);
        for (let i = 0; i <= bays; i++) {
          const x = -span / 2 + i * 2.8;
          const [wx, wz] = world(x, (z0 + z1) / 2);
          detail.box('#e1e1d6', wx, 0.09, wz, 0.075, 0.02, depth - 0.5, p.rot);
          if (i < bays && hash01(i, Math.round((p.seed ?? 0) * 10000), 207) < 0.62) {
            const [cx, cz] = world(x + 1.4, (z0 + z1) / 2);
            props.push({ kind: i % 4 ? 'cityCar' : 'car', x: cx, z: cz, rot: p.rot + (side > 0 ? Math.PI : 0), scale: 1, seed: hash01(i, Math.round((p.seed ?? 0) * 10000), 211) });
          }
        }
      }
      break;
    }
    // Small gardens break the hard paving edge without inventing parcel boundaries.
    if (!industrial) {
      const span = Math.min(w * 0.7, 8), z0 = -d / 2 - 3.7, z1 = -d / 2 - 0.6;
      if (safe(-span / 2, z0, span / 2, z1)) {
        add('grass', p, -span / 2, z0, span / 2, z1, 0.065);
        for (const x of [-span * 0.3, span * 0.25]) {
          const [wx, wz] = world(x, (z0 + z1) / 2);
          props.push({ kind: 'shrub', x: wx, z: wz, rot: (p.seed ?? 0) * Math.PI * 2, scale: 0.7 + (p.seed ?? 0) * 0.35 });
        }
      }
    } else {
      const sign = (p.seed ?? 0) > 0.5 ? 1 : -1;
      const x = sign * (w / 2 + 3.2), z = d * ((p.seed ?? 0) - 0.5) * 0.55;
      if (safe(x - 2.4, z - 2.4, x + 2.4, z + 2.4)) {
        add('grass', p, x - 2.4, z - 2.4, x + 2.4, z + 2.4, 0.07);
        const [wx, wz] = world(x, z);
        props.push({ kind: 'canopyTree', x: wx, z: wz, rot: (p.seed ?? 0) * 6.28, scale: 0.44 + (p.seed ?? 0) * 0.12, seed: p.seed });
        for (const delta of [-1.5, 1.5]) {
          const [sx, sz] = world(x + delta, z + 1.4);
          props.push({ kind: 'shrub', x: sx, z: sz, rot: delta, scale: 0.65 });
        }
      }
    }
  }
  for (const [kind, batch] of batches) {
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(batch.positions, 3));
    geometry.setAttribute('uv', new THREE.Float32BufferAttribute(batch.uv, 2));
    geometry.computeVertexNormals();
    const mesh = new THREE.Mesh(geometry, new THREE.MeshStandardMaterial({ polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1 }));
    dressSurface(mesh, kind, 12, 12);
    ground.add(mesh);
  }
  ground.add(detail.build());
  ground.add(buildingGroundShadows(buildings));
  return { ground, props };
}

/** Crossings and stop bars are aligned to the same junction arms as the signal models. */
export function junctionMarkings(junctions: StreetJunction[]): THREE.Group {
  const b = new DetailBatch();
  for (const j of junctions) for (const a of j.arms) {
    const rotation = Math.atan2(-a.dz, a.dx);
    const distance = j.clearance + 2;
    for (let t = -a.width / 2 + 0.75; t < a.width / 2 - 0.4; t += 0.95) {
      b.box('#e5e5d7', j.x + a.dx * distance - a.dz * t, 0.09, j.z + a.dz * distance + a.dx * t, 2.5, 0.015, 0.48, rotation);
    }
    const stop = j.clearance + 5;
    b.box('#e5e5d7', j.x + a.dx * stop + a.dz * a.width / 4, 0.09, j.z + a.dz * stop - a.dx * a.width / 4, 0.25, 0.015, a.width / 2 - 0.3, rotation);
  }
  return b.build();
}
