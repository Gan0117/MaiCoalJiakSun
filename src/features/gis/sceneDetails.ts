/** Illustrative architectural detail, batched by material to keep map navigation light. */
import * as THREE from 'three';
import type { Placement, Yard } from './scenery';

type Block = { position: THREE.Vector3; size: THREE.Vector3; angle: number };

export class DetailBatch {
  private batches = new Map<string, Block[]>();

  cylinder(color: string, x: number, y: number, z: number, diameter: number, height: number) {
    this.box(`round:${color}`, x, y, z, diameter, height, diameter);
  }

  box(color: string, x: number, y: number, z: number, w: number, h: number, d: number, angle = 0) {
    if (Math.min(w, h, d) <= 0) return;
    const list = this.batches.get(color) ?? [];
    list.push({ position: new THREE.Vector3(x, y, z), size: new THREE.Vector3(w, h, d), angle });
    this.batches.set(color, list);
  }

  build(): THREE.Group {
    const group = new THREE.Group();
    const matrix = new THREE.Matrix4();
    const rotation = new THREE.Quaternion();
    for (const [key, blocks] of this.batches) {
      const round = key.startsWith('round:');
      const color = round ? key.slice(6) : key;
      const geometry = round ? new THREE.CylinderGeometry(0.5, 0.5, 1, 10) : new THREE.BoxGeometry(1, 1, 1);
      const mesh = new THREE.InstancedMesh(geometry, new THREE.MeshStandardMaterial({ color, roughness: 0.78 }), blocks.length);
      blocks.forEach((b, i) => {
        rotation.setFromAxisAngle(THREE.Object3D.DEFAULT_UP, b.angle);
        mesh.setMatrixAt(i, matrix.compose(b.position, rotation, b.size));
      });
      mesh.computeBoundingSphere();
      group.add(mesh);
    }
    return group;
  }
}

/** Keep extra geometry close to the camera; all original buildings remain at every LOD. */
export function neighbourhoodDetails(placements: Placement[]): THREE.Group {
  const batch = new DetailBatch();
  const nearby = placements.filter((p) => p.size && !p.lod && p.x * p.x + p.z * p.z < 420 ** 2)
    .sort((a, b) => a.x * a.x + a.z * a.z - b.x * b.x - b.z * b.z).slice(0, 220);
  for (const p of nearby) {
    const [w, h, d] = p.size!;
    const industrial = p.kind === 'bWarehouse';
    const add = (color: string, x: number, y: number, z: number, sx: number, sy: number, sz: number) => {
      const c = Math.cos(p.rot), s = Math.sin(p.rot);
      batch.box(color, p.x + x * c + z * s, y, p.z - x * s + z * c, sx, sy, sz, p.rot);
    };
    // Shallow plinth, eave fascia and window bands give each existing shell a readable scale.
    add('#8b918b', 0, 0.13, 0, w + 0.16, 0.26, d + 0.16);
    for (const side of [-1, 1]) {
      add('#7b8589', 0, h * 0.74, side * (d / 2 + 0.035), w, 0.13, 0.1);
      const bays = Math.min(18, Math.max(1, Math.floor(w / (industrial ? 7 : 3.5))));
      for (let i = 0; i < bays; i++) {
        const x = -w / 2 + (i + 0.5) * w / bays;
        add('#b9c8ca', x, h * 0.54, side * (d / 2 + 0.06), Math.min(industrial ? 3.4 : 1.3, w / bays * 0.65), Math.min(1.2, h * 0.16), 0.1);
        add('#6c7d83', x, h * 0.54, side * (d / 2 + 0.12), 0.045, Math.min(1.2, h * 0.16), 0.045);
        if (industrial) add('#d4d7d2', x - w / bays * 0.42, h * 0.38, side * (d / 2 + 0.08), 0.12, h * 0.7, 0.12);
      }
    }
    if (industrial && d > 7) for (const side of [-1, 1]) {
      const doorHeight = Math.min(4, h * 0.5), doorWidth = Math.min(3.6, d * 0.35);
      add('#667781', side * (w / 2 + 0.08), doorHeight / 2 + 0.15, 0, 0.12, doorHeight, doorWidth);
      add('#a5afb1', side * (w / 2 + 0.3), doorHeight + 0.4, 0, 0.8, 0.12, doorWidth + 1.2);
      for (let y = 0.4; y < doorHeight; y += 0.3) add('#95a2a8', side * (w / 2 + 0.16), y, 0, 0.05, 0.035, doorWidth);
      for (const z of [-doorWidth / 2 - 0.35, doorWidth / 2 + 0.35]) add('#c5ad6c', side * (w / 2 + 0.55), 0.5, z, 0.12, 1, 0.12);
    }
  }
  return batch.build();
}

let vegShadowTex: THREE.CanvasTexture | null = null;
function vegetationShadowTexture(): THREE.CanvasTexture {
  if (vegShadowTex) return vegShadowTex;
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 64;
  const ctx = canvas.getContext('2d')!;
  const gradient = ctx.createRadialGradient(32, 32, 3, 32, 32, 32);
  gradient.addColorStop(0, 'rgba(24, 39, 30, 0.3)');
  gradient.addColorStop(0.45, 'rgba(24, 39, 30, 0.16)');
  gradient.addColorStop(1, 'rgba(24, 39, 30, 0)');
  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, 64, 64);
  vegShadowTex = new THREE.CanvasTexture(canvas);
  vegShadowTex.colorSpace = THREE.SRGBColorSpace;
  vegShadowTex.userData.shared = true;
  return vegShadowTex;
}

/** Soft ground contact for existing trees, without an expensive shadow map over the whole town. */
export function vegetationShadows(placements: Placement[], groundY = 0.055): THREE.Group {
  const group = new THREE.Group();
  const trees = placements.filter((p) => ['rainTree', 'canopyTree', 'palm', 'shrub'].includes(p.kind) && !p.lod && p.x * p.x + p.z * p.z < 420 ** 2).slice(0, 1800);
  if (!trees.length) return group;
  const texture = vegetationShadowTexture();
  const mesh = new THREE.InstancedMesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ map: texture, transparent: true, depthWrite: false, toneMapped: false }), trees.length);
  const object = new THREE.Object3D();
  trees.forEach((p, i) => {
    const diameter = (p.kind === 'rainTree' || p.kind === 'canopyTree' ? 10 : p.kind === 'palm' ? 7 : 2.5) * p.scale;
    object.position.set(p.x + diameter * 0.1, groundY, p.z + diameter * 0.06);
    object.rotation.set(-Math.PI / 2, 0, 0);
    object.scale.set(diameter, diameter * 0.85, 1);
    object.updateMatrix();
    mesh.setMatrixAt(i, object.matrix);
  });
  mesh.computeBoundingSphere();
  group.add(mesh);
  return group;
}

/** Detail only on the known procedural roof and inside existing plant footprints. */
export function factoryRoofDetails(width: number, depth: number, roofY: number, obstacles: [number, number, number, number][], plantHeight: number): THREE.Group {
  const b = new DetailBatch();
  for (const x of [0.45, width - 0.45]) b.box('#7d8990', x, roofY + 0.05, depth / 2, 0.22, 0.08, depth - 0.5);
  for (const [x0, z0, x1, z1] of obstacles) {
    const cx = (x0 + x1) / 2, cz = (z0 + z1) / 2;
    b.box('#d3dadd', cx, roofY + plantHeight + 0.035, cz, x1 - x0 + 0.12, 0.07, z1 - z0 + 0.12);
    // Recessed fan grilles and louvres stay within the existing obstruction volume.
    const fans = Math.max(1, Math.floor((x1 - x0) / 2.2));
    for (let i = 0; i < fans; i++) {
      const x = x0 + (i + 0.5) * (x1 - x0) / fans;
      const size = Math.min(1.45, (x1 - x0) / fans * 0.7, (z1 - z0) * 0.7);
      b.box('#505e65', x, roofY + plantHeight + 0.08, cz, size, 0.035, size);
      for (let k = -2; k <= 2; k++) b.box('#96a3aa', x, roofY + plantHeight + 0.105, cz + k * size / 6, size * 0.9, 0.015, 0.035);
    }
    for (let y = 0.3; y < plantHeight - 0.2; y += 0.2) b.box('#727f86', cx, roofY + y, z1 + 0.015, Math.max(0.1, x1 - x0 - 0.3), 0.065, 0.035);
  }
  return b.build();
}

const roofTexCache = new Map<string, THREE.CanvasTexture>();

/** Roof seams live in the deck material: sub-metre overlapping meshes flicker in Mercator depth. */
export function factoryRoofTexture(width: number, depth: number): THREE.CanvasTexture {
  const key = `${Math.round(width)}:${Math.round(depth)}`;
  const cached = roofTexCache.get(key);
  if (cached) return cached;
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 1024;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#f0f2f1';
  ctx.fillRect(0, 0, 1024, 1024);
  const pitch = 1024 / Math.max(1, Math.round(width / 1.4));
  for (let x = 0; x < 1024; x += pitch) {
    ctx.fillStyle = '#b8c0c4'; ctx.fillRect(x, 0, 1.5, 1024);
    ctx.fillStyle = '#ffffff'; ctx.fillRect(x + 2, 0, 1.5, 1024);
  }
  const panels = 1024 / Math.max(1, Math.round(depth / 8));
  ctx.fillStyle = '#d8dedd';
  for (let y = panels; y < 1024; y += panels) ctx.fillRect(0, y, 1024, 1);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 8;
  texture.userData.shared = true;
  roofTexCache.set(key, texture);
  return texture;
}

let cachedPvTexture: THREE.CanvasTexture | null = null;

/** Cell subdivisions and aluminium border use one texture for the whole instanced PV array. */
export function photovoltaicTexture(): THREE.CanvasTexture {
  if (cachedPvTexture) return cachedPvTexture;
  const canvas = document.createElement('canvas');
  canvas.width = 128; canvas.height = 256;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#596c80'; ctx.fillRect(0, 0, 128, 256);
  ctx.fillStyle = '#15334e'; ctx.fillRect(2, 2, 124, 252);
  for (let row = 0; row < 12; row++) for (let col = 0; col < 6; col++) {
    const x = 3 + col * 20.4, y = 3 + row * 20.8;
    ctx.fillStyle = (row + col) % 3 === 0 ? '#244761' : '#203f5c';
    ctx.fillRect(x, y, 19.3, 19.7);
    ctx.fillStyle = '#456079'; ctx.fillRect(x + 5, y, 0.4, 19.7); ctx.fillRect(x + 14, y, 0.4, 19.7);
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 8;
  texture.userData.shared = true;
  cachedPvTexture = texture;
  return texture;
}

export function yardDetails(yard: Yard, roadAt: (x: number, z: number) => boolean = () => false): THREE.Group {
  const b = new DetailBatch();
  const [x0, z0, x1, z1] = yard.rect;
  const [gx0, gz0, gx1, gz1] = yard.gate;
  const gateAlongX = gx1 - gx0 > gz1 - gz0;
  const inGate = (x: number, z: number) => x >= gx0 - 2 && x <= gx1 + 2 && z >= gz0 - 2 && z <= gz1 + 2;
  // Raised kerbs, walkway slabs and drainage grates; leave the existing gate clear.
  const edges = [[x0 + 4, z0 + 4, x1 - 4, z0 + 4], [x0 + 4, z1 - 4, x1 - 4, z1 - 4], [x0 + 4, z0 + 4, x0 + 4, z1 - 4], [x1 - 4, z0 + 4, x1 - 4, z1 - 4]];
  for (const [ax, az, bx, bz] of edges) {
    const length = Math.hypot(bx - ax, bz - az);
    const alongX = bx !== ax;
    for (let t = 0.75; t < length; t += 1.5) {
      const x = ax + (bx - ax) * t / length, z = az + (bz - az) * t / length;
      if (inGate(x, z) || roadAt(x, z)) continue;
      b.box('#dce0d8', x, 0.12, z, alongX ? 1.46 : 0.7, 0.16, alongX ? 0.7 : 1.46);
      if (Math.floor(t / 1.5) % 5 === 0) b.box('#65716c', x, 0.205, z, alongX ? 0.5 : 0.25, 0.015, alongX ? 0.25 : 0.5);
    }
  }
  const cx = (gx0 + gx1) / 2, cz = (gz0 + gz1) / 2;
  for (const side of [-1, 1]) {
    const x = gateAlongX ? cx + side * 6.7 : cx;
    const z = gateAlongX ? cz : cz + side * 6.7;
    b.box('#d7ddd7', x, 0.65, z, 0.5, 1.3, 0.5);
    b.box('#d6ab4f', x, 0.88, z, 0.52, 0.2, 0.52);
  }
  for (let i = -4; i <= 4; i++) b.box('#f2eee0', gateAlongX ? cx + i * 0.9 : cx, 0.085, gateAlongX ? cz : cz + i * 0.9, gateAlongX ? 0.48 : 2.5, 0.02, gateAlongX ? 2.5 : 0.48);
  if (yard.parking) {
    const [a, c, e, f] = yard.parking;
    const along = e - a > f - c;
    const length = along ? e - a : f - c;
    for (let t = 1.3; t < length; t += 2.6) b.box('#d9d3bf', along ? a + t : a + 0.6, 0.17, along ? c + 0.6 : c + t, along ? 1.5 : 0.18, 0.16, along ? 0.18 : 1.5);
  }
  return b.build();
}
