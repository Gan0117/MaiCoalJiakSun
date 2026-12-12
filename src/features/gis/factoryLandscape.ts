/** Illustrative landscape pockets on clear land around the first factory. */
import * as THREE from 'three';
import { hash01, type Placement } from './scenery';
import { DetailBatch, vegetationShadows } from './sceneDetails';
import { dressSurface } from './surfaceMaterials';

export interface LandscapePlot { x0: number; z0: number; x1: number; z1: number }
export interface LandscapePocket { x: number; z: number; radius: number; seed: number }

/** Keep each entire pocket off roads, factory yards and neighbouring footprints. */
export function landscapePockets(plot: LandscapePlot, clear: (x: number, z: number, margin: number) => boolean): LandscapePocket[] {
  const out: LandscapePocket[] = [];
  const { x0, z0, x1, z1 } = plot;
  const edges = [[x0, z0, x1, z0, 0, -1], [x1, z0, x1, z1, 1, 0], [x1, z1, x0, z1, 0, 1], [x0, z1, x0, z0, -1, 0]];
  for (let edge = 0; edge < edges.length; edge++) {
    const [ax, az, bx, bz, nx, nz] = edges[edge], length = Math.hypot(bx - ax, bz - az);
    for (let row = 0; row < 3; row++) for (let i = 0; i < length / 19; i++) {
      const seed = hash01(i, edge, 301 + row);
      if (row === 2 && seed < 0.45) continue;
      const t = (i * 19 + 7 + seed * 7 + row * 5) / length;
      if (t > 0.97) continue;
      const offset = 10 + row * 19 + hash01(i, edge, 309 + row) * 6;
      const x = ax + (bx - ax) * t + nx * offset, z = az + (bz - az) * t + nz * offset;
      const radius = 4.3 + seed * 2.5;
      if (out.some((p) => Math.hypot(p.x - x, p.z - z) < p.radius + radius + 2)) continue;
      if (!clear(x, z, radius + 1)) continue;
      let safe = true;
      for (let a = 0; a < 8; a++) if (!clear(x + Math.cos(a * Math.PI / 4) * radius, z + Math.sin(a * Math.PI / 4) * radius, 1.5)) safe = false;
      if (safe) out.push({ x, z, radius, seed });
    }
  }
  return out;
}

export function factoryLandscape(plot: LandscapePlot, clear: (x: number, z: number, margin: number) => boolean) {
  const group = new THREE.Group(), props: Placement[] = [], detail = new DetailBatch();
  const positions: number[] = [], uv: number[] = [];
  const pockets = landscapePockets(plot, clear);
  for (const [i, p] of pockets.entries()) {
    // Irregular planted islands leave open grass between groups rather than filling a grid.
    const ring = Array.from({ length: 10 }, (_, k) => {
      const angle = k * Math.PI / 5, radius = p.radius * (0.75 + hash01(i, k, 317) * 0.25);
      return [p.x + Math.cos(angle) * radius, p.z + Math.sin(angle) * radius] as const;
    });
    for (let k = 0; k < ring.length; k++) for (const [x, z] of [[p.x, p.z], ring[(k + 1) % ring.length], ring[k]]) {
      positions.push(x, 0.07, z); uv.push(x / 12, z / 12);
    }
    for (let t = 0; t < 3; t++) {
      const angle = t * 2.2 + p.seed * 6.28, radius = t ? p.radius * 0.46 : 0;
      props.push({ kind: 'canopyTree', x: p.x + Math.cos(angle) * radius, z: p.z + Math.sin(angle) * radius, rot: angle, scale: 0.55 + hash01(i, t, 319) * 0.38, seed: p.seed });
    }
    for (let t = 0; t < 5; t++) {
      const angle = t * 1.25 + p.seed, radius = p.radius * 0.72;
      props.push({ kind: 'shrub', x: p.x + Math.cos(angle) * radius, z: p.z + Math.sin(angle) * radius, rot: angle, scale: 0.65 + hash01(i, t, 323) * 0.6, seed: p.seed });
      // Small mulch beds and low edging break the uniform grass texture.
      detail.cylinder('#625c45', p.x + Math.cos(angle) * radius, 0.075, p.z + Math.sin(angle) * radius, 1.1, 0.035);
    }
  }
  if (positions.length) {
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); geometry.computeVertexNormals();
    const mesh = new THREE.Mesh(geometry, new THREE.MeshStandardMaterial({ polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }));
    dressSurface(mesh, 'grass', 12, 12); (mesh.material as THREE.MeshStandardMaterial).color.set('#81936b'); group.add(mesh);
  }
  // Segmented maintenance walks and drainage channels fit only in clear perimeter strips.
  const edges = [[plot.x0 - 4, plot.z0 - 4, plot.x1 + 4, plot.z0 - 4], [plot.x1 + 4, plot.z0 - 4, plot.x1 + 4, plot.z1 + 4], [plot.x1 + 4, plot.z1 + 4, plot.x0 - 4, plot.z1 + 4], [plot.x0 - 4, plot.z1 + 4, plot.x0 - 4, plot.z0 - 4]];
  for (const [ax, az, bx, bz] of edges) {
    const length = Math.hypot(bx - ax, bz - az), dx = (bx - ax) / length, dz = (bz - az) / length, angle = Math.atan2(-dz, dx);
    for (let d = 3; d < length - 3; d += 3) {
      const x = ax + dx * d, z = az + dz * d;
      if (!clear(x, z, 2) || !clear(x - dx * 1.5, z - dz * 1.5, 1.1) || !clear(x + dx * 1.5, z + dz * 1.5, 1.1)) continue;
      detail.box('#92998b', x, 0.09, z, 2.94, 0.1, 1.3, angle);
      detail.box('#626d58', x - dz * 1.4, 0.07, z + dx * 1.4, 2.98, 0.04, 0.65, angle);
      if (Math.round(d) % 12 === 3) for (let k = -3; k <= 3; k++) detail.box('#7f8982', x + dx * k * 0.09 - dz * 1.4, 0.1, z + dz * k * 0.09 + dx * 1.4, 0.04, 0.035, 0.62, angle);
    }
  }
  group.add(detail.build());
  group.add(vegetationShadows(props, 0.085));
  return { group, props };
}
