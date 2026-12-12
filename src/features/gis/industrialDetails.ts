/** Additional illustrative site furniture; never used as analytical geometry. */
import * as THREE from 'three';
import type { Rect } from '@/features/studio/layout';
import type { Placement, RoadLamp, Yard } from './scenery';
import { DetailBatch } from './sceneDetails';

export interface AccessRoad { a: [number, number]; b: [number, number]; radius: number }

export function nearAccessRoad(x: number, z: number, roads: AccessRoad[], margin = 0): boolean {
  return roads.some(({ a, b, radius }) => {
    const dx = b[0] - a[0], dz = b[1] - a[1];
    const t = Math.max(0, Math.min(1, ((x - a[0]) * dx + (z - a[1]) * dz) / Math.max(1e-8, dx * dx + dz * dz)));
    return Math.hypot(x - a[0] - dx * t, z - a[1] - dz * t) < radius + margin;
  });
}

/** A compact service pad fits only on clear ground, away from existing vehicles and planting. */
export function utilityPlacements(width: number, depth: number, yard: Yard, occupied: Placement[], annex: Rect | null = null, roads: AccessRoad[] = []): Placement[] {
  const [x0, z0, x1, z1] = yard.rect;
  const candidates: [number, number, number][] = [
    [width + 3.8, depth * 0.65, Math.PI / 2], [-3.8, depth * 0.65, Math.PI / 2],
    [width * 0.7, -3.8, 0], [width * 0.7, depth + 3.8, 0],
  ];
  for (const [x, z, rot] of candidates) {
    const hx = rot ? 1.45 : 2.45, hz = rot ? 2.45 : 1.45;
    const overlaps = (r: Rect) => x + hx > r[0] && x - hx < r[2] && z + hz > r[1] && z - hz < r[3];
    if (x - hx < x0 + 5 || x + hx > x1 - 5 || z - hz < z0 + 5 || z + hz > z1 - 5) continue;
    if (overlaps([0, 0, width, depth]) || overlaps(yard.gate) || (yard.parking && overlaps(yard.parking)) || (annex && overlaps(annex))) continue;
    if (nearAccessRoad(x, z, roads, Math.hypot(hx, hz))) continue;
    if (occupied.some((p) => {
      const length = p.kind === 'truck' ? 17 : p.kind === 'car' || p.kind === 'cityCar' ? 4.8 : p.kind === 'rainTree' || p.kind === 'canopyTree' ? 6 * p.scale : 2.5;
      const breadth = p.kind === 'truck' ? 3 : p.kind === 'car' || p.kind === 'cityCar' ? 2 : length;
      const px = (Math.abs(Math.cos(p.rot)) * breadth + Math.abs(Math.sin(p.rot)) * length) / 2 + 0.8;
      const pz = (Math.abs(Math.sin(p.rot)) * breadth + Math.abs(Math.cos(p.rot)) * length) / 2 + 0.8;
      return overlaps([p.x - px, p.z - pz, p.x + px, p.z + pz]);
    })) continue;
    return [{ kind: 'utilitySkid', x, z, rot, scale: 1 }];
  }
  return [];
}

function lamp(b: DetailBatch, x: number, z: number, angle: number, height = 6.2) {
  const dx = Math.cos(angle), dz = -Math.sin(angle);
  b.box('#a4aaa5', x, 0.16, z, 0.55, 0.32, 0.55);
  b.cylinder('#657277', x, height / 2, z, 0.13, height);
  b.box('#7b878b', x + dx * 0.55, height - 0.08, z + dz * 0.55, 1.2, 0.09, 0.1, angle);
  b.box('#536168', x + dx * 1.15, height - 0.13, z + dz * 1.15, 0.75, 0.13, 0.3, angle);
  b.box('#ede5c5', x + dx * 1.15, height - 0.205, z + dz * 1.15, 0.58, 0.025, 0.23, angle);
}

export function roadFurnitureDetails(placements: RoadLamp[]): THREE.Group {
  const b = new DetailBatch();
  for (const p of placements) lamp(b, p.x, p.z, p.rot, 7.2);
  return b.build();
}

/** Ground-level parking shelters and compact service pockets for Factory 01. */
export function factoryYardActivity(width: number, depth: number, yard: Yard, props: Placement[], annex: Rect | null, roads: AccessRoad[]): THREE.Group {
  const b = new DetailBatch();
  if (yard.parking) {
    const [x0, z0, x1, z1] = yard.parking, alongX = x1 - x0 > z1 - z0;
    const length = alongX ? x1 - x0 : z1 - z0, span = alongX ? z1 - z0 : x1 - x0;
    for (let d = 2.6; d < length - 2; d += 5.2) {
      const x = alongX ? x0 + d : (x0 + x1) / 2, z = alongX ? (z0 + z1) / 2 : z0 + d;
      if (nearAccessRoad(x, z, roads, 4)) continue;
      b.box('#687b7e', x, 3.15, z, alongX ? 5.08 : span + 0.2, 0.12, alongX ? span + 0.2 : 5.08);
      for (const side of [-1, 1]) {
        const px = alongX ? x + side * 2.4 : x + span / 2 - 0.12, pz = alongX ? z + span / 2 - 0.12 : z + side * 2.4;
        b.box('#a8b0ac', px, 0.13, pz, 0.45, 0.24, 0.45);
        b.box('#64757a', px, 1.62, pz, 0.12, 3.05, 0.12);
        b.box('#859492', px, 2.92, pz, alongX ? 0.12 : span, 0.12, alongX ? span : 0.12);
      }
      for (let t = -2.3; t <= 2.3; t += 0.3) b.box('#8b9b9b', alongX ? x + t : x, 3.22, alongX ? z : z + t, alongX ? 0.04 : span, 0.025, alongX ? span : 0.04);
    }
  }
  const [x0, z0, x1, z1] = yard.rect;
  const overlap = (x: number, z: number, r: Rect, margin = 0) => x + 3 > r[0] - margin && x - 3 < r[2] + margin && z + 2 > r[1] - margin && z - 2 < r[3] + margin;
  const candidates = [[width + 7, depth * 0.3], [-7, depth * 0.65], [width * 0.75, -12], [width * 0.8, depth + 12]];
  let added = 0;
  for (const [x, z] of candidates) {
    if (x - 3 < x0 + 4 || x + 3 > x1 - 4 || z - 2 < z0 + 4 || z + 2 > z1 - 4) continue;
    if (overlap(x, z, [0, 0, width, depth], 1) || overlap(x, z, yard.gate, 3) || (yard.parking && overlap(x, z, yard.parking)) || (annex && overlap(x, z, annex))) continue;
    if (nearAccessRoad(x, z, roads, 4) || props.some((p) => Math.hypot(x - p.x, z - p.z) < (p.kind === 'truck' ? 13 : p.kind === 'car' || p.kind === 'cityCar' ? 6 : 5))) continue;
    b.box('#727d77', x, 0.1, z, 6, 0.12, 4);
    for (let t = -2.7; t < 2.8; t += 0.65) b.box('#c6b56b', x + t, 0.17, z + 1.7, 0.3, 0.02, 0.3, Math.PI / 4);
    for (let i = 0; i < 3; i++) {
      const px = x - 1.9 + i * 1.4;
      b.box(i === 2 ? '#57735d' : '#6b8287', px, 0.72, z - 0.7, 1.05, 1.15, 1.15);
      b.box('#384d4b', px, 1.32, z - 0.7, 1.12, 0.12, 1.2);
      for (const dx of [-0.35, 0.35]) b.cylinder('#35443f', px + dx, 0.18, z - 0.3, 0.15, 0.13);
      for (let t = 0; t < 3; t++) b.box('#9c8a66', px, 0.25 + t * 0.14, z + 0.8, 1.1, 0.07, 0.85);
    }
    for (const dx of [-2.8, 2.8]) { b.cylinder('#c6af62', x + dx, 0.55, z + 1.4, 0.13, 1); b.cylinder('#444e47', x + dx, 0.6, z + 1.4, 0.14, 0.18); }
    if (++added === 2) break;
  }
  return b.build();
}

export function industrialDetails(width: number, depth: number, height: number, yard: Yard, props: Placement[], annex: Rect | null = null, roads: AccessRoad[] = []): THREE.Group {
  const b = new DetailBatch();
  const [x0, z0, x1, z1] = yard.rect;
  const gate = yard.gate;
  const inGate = (x: number, z: number, m = 0.8) => x > gate[0] - m && x < gate[2] + m && z > gate[1] - m && z < gate[3] + m;
  const onVehicle = (x: number, z: number) => props.some((p) => (p.kind === 'car' || p.kind === 'cityCar' || p.kind === 'truck') && Math.hypot(x - p.x, z - p.z) < (p.kind === 'truck' ? 10 : 3.5));

  // Thin panel fence outside the existing tree row, with a real opening at the gate.
  const edges = [[x0 + 0.6, z0 + 0.6, x1 - 0.6, z0 + 0.6], [x1 - 0.6, z0 + 0.6, x1 - 0.6, z1 - 0.6], [x1 - 0.6, z1 - 0.6, x0 + 0.6, z1 - 0.6], [x0 + 0.6, z1 - 0.6, x0 + 0.6, z0 + 0.6]];
  for (const [ax, az, bx, bz] of edges) {
    const length = Math.hypot(bx - ax, bz - az);
    const dx = (bx - ax) / length, dz = (bz - az) / length;
    const angle = Math.atan2(-dz, dx);
    const count = Math.ceil(length / 2.4), panel = length / count;
    for (let i = 0; i < count; i++) {
      const x = ax + dx * (i + 0.5) * panel, z = az + dz * (i + 0.5) * panel;
      if (inGate(x, z, 1.5) || nearAccessRoad(x, z, roads, panel / 2)) continue;
      b.box('#89948d', x, 0.14, z, panel, 0.25, 0.2, angle);
      b.box('#63766e', x - dx * panel / 2, 1.05, z - dz * panel / 2, 0.09, 2.1, 0.09);
      for (const y of [0.42, 1.8]) b.box('#63766e', x, y, z, panel, 0.065, 0.055, angle);
      for (let t = -panel / 2 + 0.18; t < panel / 2; t += 0.24) b.box('#81938a', x + dx * t, 1.1, z + dz * t, 0.032, 1.55, 0.032);
      // Small hedge clusters between the existing larger trees.
      if (i % 2 === 0 && !inGate(x, z, 3)) {
        const inwardX = -dz, inwardZ = dx;
        b.box('#4c704d', x + inwardX * 0.8, 0.45, z + inwardZ * 0.8, panel * 0.75, 0.7, 0.6, angle);
      }
    }
    // Taller light fittings are intentionally infrequent and stay out of the vehicle routes.
    for (let t = 11; t < length - 5; t += 28) {
      const x = ax + dx * t - dz * 4.5, z = az + dz * t + dx * 4.5;
      if (!inGate(x, z, 3) && !onVehicle(x, z) && !nearAccessRoad(x, z, roads, 0.8)) lamp(b, x, z, angle + Math.PI / 2);
    }
  }

  // Expansion joints make the concrete forecourt read as slabs, not one featureless plane.
  for (let x = x0 + 6; x < x1 - 4; x += 6) {
    if (z0 < -4) b.box('#b9bfba', x, 0.065, (z0 + 4) / 2, 0.035, 0.018, Math.max(0.1, -z0 - 4));
    if (z1 > depth + 4) b.box('#b9bfba', x, 0.065, (z1 + depth) / 2 - 2, 0.035, 0.018, z1 - depth - 4);
  }
  for (let z = z0 + 6; z < z1 - 4; z += 6) {
    if (x0 < -4) b.box('#b9bfba', (x0 + 4) / 2, 0.065, z, -x0 - 4, 0.018, 0.035);
    if (x1 > width + 4) b.box('#b9bfba', (x1 + width) / 2 - 2, 0.065, z, x1 - width - 4, 0.018, 0.035);
  }

  // Downpipes, collars and a protected wall ladder on the service façade.
  for (let z = 3; z < depth - 1; z += 14) {
    b.cylinder('#8c999e', width + 0.18, height / 2, z, 0.18, height);
    b.box('#697a81', width + 0.18, height - 0.1, z, 0.38, 0.2, 0.38);
    for (let y = 0.8; y < height; y += 2.4) b.cylinder('#5c6c74', width + 0.18, y, z, 0.235, 0.09);
    b.box('#737f7c', width + 0.35, 0.12, z, 0.6, 0.15, 0.6);
  }
  const ladderZ = depth * 0.22;
  for (const dz of [-0.35, 0.35]) b.cylinder('#8d9ca3', width + 0.38, height / 2, ladderZ + dz, 0.055, height);
  for (let y = 0.35; y < height; y += 0.32) b.box('#abb7bd', width + 0.38, y, ladderZ, 0.07, 0.045, 0.75);

  // Loading bay detail follows existing trucks, respecting a front annex if present.
  for (const p of props.filter((p) => p.kind === 'truck')) {
    const alongX = Math.abs(Math.sin(p.rot)) > 0.7;
    const south = p.z > depth, east = p.x > width;
    const x = alongX ? p.x : east ? width + 0.12 : -0.12;
    const z = alongX ? south ? depth + 0.12 : -0.12 : p.z;
    if (annex && x > annex[0] - 3 && x < annex[2] + 3 && z > annex[1] - 2 && z < annex[3] + 2) continue;
    const angle = alongX ? 0 : Math.PI / 2;
    b.box('#7f8b90', x, 2.1, z, 3.5, 4.1, 0.16, angle);
    b.box('#d1d6d5', x, 4.3, z, 5.2, 0.18, 2.2, angle);
    for (let y = 0.3; y < 4; y += 0.25) b.box('#aab4b7', x, y, z + (alongX ? south ? 0.1 : -0.1 : 0), 3.3, 0.045, 0.2, angle);
    for (const side of [-1, 1]) {
      const bx = alongX ? x + side * 2.25 : x + (east ? 1 : -1);
      const bz = alongX ? z + (south ? 1 : -1) : z + side * 2.25;
      b.cylinder('#dfb64f', bx, 0.65, bz, 0.16, 1.3);
      b.cylinder('#3c4749', bx, 0.65, bz, 0.17, 0.2);
    }
  }

  // Safety islands and access covers in the unoccupied strip beside the service wall.
  if (x1 - width > 7) for (let z = 5; z < depth - 3; z += 12) {
    if (onVehicle(width + 2.2, z)) continue;
    b.box('#7e8984', width + 2.2, 0.09, z, 0.65, 0.035, 0.65);
    b.cylinder('#525f59', width + 2.2, 0.115, z, 0.42, 0.025);
  }

  // Entry kiosk occupies a free pocket beside the gate, never its drive-through opening.
  const horizontalGate = gate[2] - gate[0] > gate[3] - gate[1];
  const gx = (gate[0] + gate[2]) / 2, gz = (gate[1] + gate[3]) / 2;
  const inward = horizontalGate ? (gz < 0 ? 1 : -1) : (gx < 0 ? 1 : -1);
  for (const side of [1, -1]) {
    const x = horizontalGate ? gx + side * 10 : gx + inward * 7;
    const z = horizontalGate ? gz + inward * 7 : gz + side * 10;
    const onBuilding = x > -2 && x < width + 2 && z > -2 && z < depth + 2;
    const onAnnex = annex && x > annex[0] - 2 && x < annex[2] + 2 && z > annex[1] - 2 && z < annex[3] + 2;
    if (onBuilding || onAnnex || x < x0 + 5 || x > x1 - 5 || z < z0 + 5 || z > z1 - 5 || onVehicle(x, z) || nearAccessRoad(x, z, roads, 2.5)) continue;
    if (props.some((p) => !['car', 'cityCar', 'truck'].includes(p.kind) && Math.hypot(x - p.x, z - p.z) < 4)) continue;
    b.box('#a5b0ab', x, 0.14, z, 3.5, 0.26, 2.9);
    b.box('#dce2de', x, 1.5, z, 2.8, 2.7, 2.2);
    b.box('#52717c', x, 1.8, z + 1.13, 2.2, 1, 0.08);
    b.box('#52717c', x + 1.43, 1.8, z, 0.08, 1, 1.6);
    for (const dx of [-0.7, 0, 0.7]) b.box('#acbcbf', x + dx, 1.8, z + 1.18, 0.045, 1, 0.04);
    b.box('#435b65', x, 2.98, z, 3.5, 0.2, 2.9);
    b.box('#647b81', x - 0.6, 1.17, z - 1.13, 0.85, 2.05, 0.08);
    break;
  }

  // Compact fire points and wall-mounted service cabinets give the blank side a human scale.
  for (const z of [depth * 0.4, depth * 0.82]) {
    b.box('#a9564b', width + 0.32, 1.5, z, 0.35, 0.9, 0.7);
    b.box('#d7ded9', width + 0.51, 1.5, z, 0.025, 0.56, 0.44);
    if (!onVehicle(width + 1.3, z)) {
      b.cylinder('#a45447', width + 1.3, 0.42, z, 0.22, 0.8);
      b.cylinder('#cfb17a', width + 1.3, 0.86, z, 0.27, 0.15);
      b.box('#a45447', width + 1.3, 0.64, z, 0.52, 0.14, 0.14);
    }
  }
  return b.build();
}
