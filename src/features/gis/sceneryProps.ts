/**
 * Hi3D scenery props (trees, palms, shrubs, cars, trucks) as shared geometry,
 * drawn with InstancedMesh so thousands of trees stay cheap.
 *
 * Each prop GLB is normalised offline: ground at y = 0, centred on x/z, real
 * size in metres; vehicles have their length along z. If a GLB cannot load,
 * a simple procedural stand-in is used so the scene never breaks.
 */
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';
import { hash01, type Placement, type PropKind } from './scenery';

export const PROP_URLS: Record<PropKind, string> = {
  rainTree: '/models/scenery/rain-tree.glb',
  canopyTree: '/models/scenery/tropical-canopy.glb',
  palm: '/models/scenery/oil-palm.glb',
  shrub: '/models/scenery/shrubs.glb',
  car: '/models/scenery/car.glb',
  cityCar: '/models/scenery/city-sedan.glb',
  trafficSignal: '/models/scenery/traffic-signal.glb',
  truck: '/models/scenery/container-truck.glb',
  utilitySkid: '/models/scenery/utility-skid.glb',
  // Buildings: normalised to a 1 × 1 × 1 box, long side along x; scaled per footprint.
  bWarehouse: '/models/scenery/b-warehouse.glb',
  bTerrace: '/models/scenery/b-terrace.glb',
  bShophouse: '/models/scenery/b-shophouse.glb',
  bHouse: '/models/scenery/b-house.glb',
  // Hi3D models matched to what stands in i-Park@Indahpura (Google satellite, Dec 2026).
  bFactory: '/models/scenery/b-factory.glb',
  bSolarWarehouse: '/models/scenery/b-solar-warehouse.glb',
  bDormitory: '/models/scenery/b-dormitory.glb',
  sewagePlant: '/models/scenery/sewage-plant.glb',
  substation: '/models/scenery/substation.glb',
};

/** Generated as-is (any scale/orientation): fitted to a 1 × 1 × 1 box, long side along x, at load. */
const UNIT_BOX = new Set<PropKind>(['bFactory', 'bSolarWarehouse', 'bDormitory', 'sewagePlant', 'substation']);

export interface PropParts {
  parts: { geometry: THREE.BufferGeometry; material: THREE.Material; role?: 'walls' | 'roof' }[];
  fallback: boolean;
}

const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);

const VEGETATION = new Set<PropKind>(['rainTree', 'canopyTree', 'palm', 'shrub']);

/**
 * Simplified foliage has rough normals, so lit foliage turns near-black on its
 * shaded side. Lift it with its own texture as a soft emissive term.
 */
function foliage(src: THREE.Material, kind: PropKind): THREE.Material {
  const m = src as THREE.MeshStandardMaterial;
  // This asset has baked leaf lighting; retain it without glossy canopy reflections.
  if (kind === 'canopyTree') return new THREE.MeshBasicMaterial({ map: m.map, color: '#ffffff', side: THREE.DoubleSide, toneMapped: false });
  if (!m.isMeshStandardMaterial) return src;
  const out = m.clone();
  out.side = THREE.DoubleSide;
  out.roughness = 0.9;
  out.metalness = 0;
  out.envMapIntensity = 0;
  if (!m.map) {
    out.emissive = new THREE.Color('#496d34');
    out.emissiveIntensity = 0.35;
  }
  if (m.map) {
    out.emissiveMap = m.map;
    out.emissive = new THREE.Color('#ffffff');
    out.emissiveIntensity = 0.45;
  }
  return out;
}
const cache = new Map<PropKey, Promise<PropParts>>();

/** Plain roof colours for building models (typical Johor roofing: metal deck, clay tile). */
const BUILDING_ROOF: Partial<Record<PropKind, string>> = { bWarehouse: '#a7adb2', bTerrace: '#a85a3c', bShophouse: '#b8b2a6', bHouse: '#9c5236' };

/** Neutral roof relief: the existing per-building roof colour remains visible underneath. */
const roofTextures = new Map<boolean, THREE.CanvasTexture>();
function roofTexture(metal: boolean): THREE.CanvasTexture {
  const cached = roofTextures.get(metal);
  if (cached) return cached;
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 512;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#f1f1ef';
  ctx.fillRect(0, 0, 512, 512);
  const pitch = metal ? 8 : 32;
  for (let x = 0; x < 512; x += pitch) {
    ctx.fillStyle = metal ? '#bfc4c6' : '#c3bcb4';
    ctx.fillRect(x, 0, metal ? 1 : 2, 512);
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(x + 2, 0, 1, 512);
  }
  for (let y = 0; y < 512; y += metal ? 128 : 32) {
    ctx.fillStyle = metal ? '#d8dcdd' : '#b7b0a8';
    ctx.fillRect(0, y, 512, 1);
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 4;
  roofTextures.set(metal, texture);
  return texture;
}

/**
 * Warehouse colour variants (illustrative): common Johor cladding and roof pairs.
 * Wall vertex colours are neutralised to light grey so each instance can be tinted.
 */
export const WAREHOUSE_VARIANTS: { walls: string; roof: string }[] = [
  { walls: '#b9c8d6', roof: '#a9b0b6' }, // grey-blue cladding, zincalume roof
  { walls: '#eef0ee', roof: '#b4b8ba' }, // white cladding
  { walls: '#e6dcc3', roof: '#9fa6ab' }, // cream
  { walls: '#a9c4dd', roof: '#5f7f9e' }, // light blue, blue roof
  { walls: '#c5d7c1', roof: '#7d9a86' }, // pale green, green roof
  { walls: '#d8d9d6', roof: '#b0796a' }, // light grey, terracotta-red roof
];

/** Desaturate vertex colours to a light neutral, keeping light/dark detail (windows, doors). */
function neutralise(g: THREE.BufferGeometry) {
  const c = g.getAttribute('color');
  if (!c) return;
  let sum = 0;
  const lum = new Float32Array(c.count);
  for (let i = 0; i < c.count; i++) {
    lum[i] = 0.2126 * c.getX(i) + 0.7152 * c.getY(i) + 0.0722 * c.getZ(i);
    sum += lum[i];
  }
  const k = 0.85 / Math.max(1e-3, sum / c.count);
  for (let i = 0; i < c.count; i++) {
    const v = Math.min(1, lum[i] * k);
    c.setXYZ(i, v, v, v);
  }
  c.needsUpdate = true;
}

/**
 * Image-to-3D metal roofs come out wrinkled, and stretching a model over a 100 m footprint makes
 * that obvious. Replace the roof with a clean low-pitch gable (ridge along x, the long side) at the
 * model's own eave height, and trim wall geometry to the roof line.
 */
function cleanGable(walls: THREE.BufferGeometry, roof: THREE.BufferGeometry | null): [THREE.BufferGeometry, THREE.BufferGeometry] {
  let eave = 0.85;
  if (roof) {
    const ys = Array.from({ length: roof.getAttribute('position').count }, (_, i) => roof.getAttribute('position').getY(i)).sort((a, b) => a - b);
    if (ys.length) eave = Math.min(0.95, Math.max(0.6, ys[Math.floor(ys.length * 0.1)]));
  }
  const roofY = (z: number) => eave + (1 - eave) * Math.max(0, 1 - 2 * Math.abs(z));
  // Wall triangles entirely above the roof line are roof debris: drop them. Others are trimmed to it.
  const src = walls.index ? walls.toNonIndexed() : walls;
  const p = src.getAttribute('position');
  const keep: number[] = [];
  for (let t = 0; t < p.count; t += 3) {
    let above = 0;
    for (let v = 0; v < 3; v++) if (p.getY(t + v) > roofY(p.getZ(t + v)) - 0.01) above++;
    if (above < 3) keep.push(t);
  }
  const out = new THREE.BufferGeometry();
  for (const name of Object.keys(src.attributes)) {
    const a = src.getAttribute(name);
    const arr = new Float32Array(keep.length * 3 * a.itemSize);
    let o = 0;
    for (const t of keep) for (let v = 0; v < 3; v++) for (let k = 0; k < a.itemSize; k++) arr[o++] = a.array[(t + v) * a.itemSize + k] as number;
    out.setAttribute(name, new THREE.BufferAttribute(arr, a.itemSize));
  }
  const q = out.getAttribute('position');
  for (let i = 0; i < q.count; i++) q.setY(i, Math.min(q.getY(i), roofY(q.getZ(i))));
  out.computeVertexNormals();
  walls = out;
  // Gable: two slopes with a small overhang, plus the two gable-end triangles.
  const o = 0.01;
  const x0 = -0.5 - o, x1 = 0.5 + o, z0 = -0.5 - o, z1 = 0.5 + o, e = eave - o * (1 - eave) * 2;
  const v = [
    x0, e, z0, x1, e, z0, x1, 1, 0, x0, e, z0, x1, 1, 0, x0, 1, 0, // south slope
    x0, 1, 0, x1, 1, 0, x1, e, z1, x0, 1, 0, x1, e, z1, x0, e, z1, // north slope
    -0.5, eave, -0.5, -0.5, 1, 0, -0.5, eave, 0.5, // west gable
    0.5, eave, -0.5, 0.5, eave, 0.5, 0.5, 1, 0, // east gable
  ];
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(v, 3));
  g.computeVertexNormals();
  return [walls, g];
}

/** Split a geometry into walls and upward-facing roof triangles (non-indexed). */
function splitRoof(g: THREE.BufferGeometry): [THREE.BufferGeometry, THREE.BufferGeometry | null] {
  const src = g.index ? g.toNonIndexed() : g;
  const pos = src.getAttribute('position');
  const names = Object.keys(src.attributes);
  const wallIdx: number[] = [];
  const roofIdx: number[] = [];
  const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3();
  for (let t = 0; t < pos.count; t += 3) {
    a.fromBufferAttribute(pos, t);
    b.fromBufferAttribute(pos, t + 1);
    c.fromBufferAttribute(pos, t + 2);
    const n = b.sub(a).cross(c.sub(a)).normalize();
    (n.y > 0.6 ? roofIdx : wallIdx).push(t);
  }
  const pick = (tris: number[], keep: string[]) => {
    const out = new THREE.BufferGeometry();
    for (const name of keep) {
      const at = src.getAttribute(name);
      const arr = new Float32Array(tris.length * 3 * at.itemSize);
      let o = 0;
      for (const t of tris) for (let v = 0; v < 3; v++) for (let k = 0; k < at.itemSize; k++) arr[o++] = at.array[(t + v) * at.itemSize + k] as number;
      out.setAttribute(name, new THREE.BufferAttribute(arr, at.itemSize));
    }
    return out;
  };
  const roof = roofIdx.length ? pick(roofIdx, ['position', 'normal'].filter((n) => names.includes(n))) : null;
  return [pick(wallIdx, names), roof];
}

function fallbackProp(kind: PropKind): PropParts {
  const mat = (c: string) => new THREE.MeshStandardMaterial({ color: c, roughness: 0.85 });
  const at = (g: THREE.BufferGeometry, y: number) => g.translate(0, y, 0);
  switch (kind) {
    case 'canopyTree':
      return fallbackProp('rainTree');
    case 'cityCar':
      return fallbackProp('car');
    case 'trafficSignal':
      return { fallback: true, parts: [
        { geometry: at(new THREE.CylinderGeometry(0.07, 0.1, 3.8, 10), 1.9), material: mat('#525b5d') },
        { geometry: new THREE.BoxGeometry(0.55, 1.25, 0.24).translate(0, 3.25, 0.08), material: mat('#252c2c') },
        ...['#ac3a31', '#b89538', '#39755a'].map((color, i) => ({ geometry: new THREE.CylinderGeometry(0.15, 0.15, 0.04, 16).rotateX(Math.PI / 2).translate(0, 3.65 - i * 0.4, 0.22), material: mat(color) })),
      ] };
    case 'rainTree':
      return { fallback: true, parts: [{ geometry: at(new THREE.CylinderGeometry(0.35, 0.5, 4, 6), 2), material: mat('#6b5a45') }, { geometry: at(new THREE.SphereGeometry(5, 10, 6).scale(1, 0.55, 1), 6.5), material: mat('#5c8a3f') }] };
    case 'palm':
      return { fallback: true, parts: [{ geometry: at(new THREE.CylinderGeometry(0.3, 0.4, 7, 6), 3.5), material: mat('#5e5040') }, { geometry: at(new THREE.ConeGeometry(3.5, 2.5, 8), 7.8), material: mat('#4f7f3a') }] };
    case 'shrub':
      return { fallback: true, parts: [{ geometry: at(new THREE.SphereGeometry(1, 8, 6).scale(1.1, 0.7, 1.1), 0.6), material: mat('#4f8a3c') }] };
    case 'car':
      return { fallback: true, parts: [{ geometry: at(new THREE.BoxGeometry(1.8, 1.4, 4.5), 0.7), material: mat('#c3c7cc') }] };
    case 'bWarehouse':
    case 'bTerrace':
    case 'bShophouse':
    case 'bHouse':
    case 'bFactory':
    case 'bSolarWarehouse':
    case 'bDormitory':
    case 'sewagePlant':
    case 'substation': {
      const wall = kind === 'bWarehouse' ? '#d9dcdf' : kind === 'bShophouse' ? '#ece6d6' : '#efe7d4';
      const roof = kind === 'bWarehouse' ? '#9aa3ab' : kind === 'bShophouse' ? '#b9b6ae' : '#c0683f';
      return { fallback: true, parts: [{ geometry: at(new THREE.BoxGeometry(1, 0.75, 1), 0.375), material: mat(wall) }, { geometry: at(new THREE.ConeGeometry(0.72, 0.25, 4).rotateY(Math.PI / 4).scale(1.4, 1, 1.4), 0.875), material: mat(roof) }] };
    }
    case 'truck':
      return { fallback: true, parts: [{ geometry: at(new THREE.BoxGeometry(2.5, 3.9, 16.5), 1.95), material: mat('#3f6fb0') }] };
    case 'utilitySkid':
      return { fallback: true, parts: [
        { geometry: at(new THREE.BoxGeometry(3.6, 0.18, 1.8), 0.09), material: mat('#58666b') },
        { geometry: new THREE.CylinderGeometry(0.5, 0.5, 1.8, 16).translate(-0.35, 1.05, 0), material: mat('#c8cfd0') },
        { geometry: new THREE.BoxGeometry(0.8, 1.9, 0.7).translate(1, 1.1, 0), material: mat('#b7c1c6') },
        { geometry: new THREE.BoxGeometry(1.1, 0.5, 0.7).translate(-1, 0.5, 0.4), material: mat('#365f86') },
      ] };
  }
}

/** Kinds with a low-poly far-view model (`*-lo.glb`) and a high-detail close-up model (`*-hi.glb`). */
const HAS_LOD = new Set<PropKind>(['rainTree', 'canopyTree', 'palm', 'shrub', 'bWarehouse', 'bTerrace', 'bShophouse', 'bHouse', 'bFactory', 'bSolarWarehouse', 'bDormitory']);
export type PropKey = PropKind | `${PropKind}:lo` | `${PropKind}:hi`;
export type PropKeyFull = PropKey | `${PropKind}:hi`;
export const propKey = (p: { kind: PropKind; lod?: boolean; hi?: boolean }): PropKeyFull =>
  p.lod && HAS_LOD.has(p.kind) ? `${p.kind}:lo` : p.hi && HAS_LOD.has(p.kind) ? `${p.kind}:hi` : p.kind;

/**
 * Bounds of the building body: image-to-3D models carry the ground pad
 * (parking, apron) from the reference picture, which is wide and thin.
 * Only vertices above the bottom 6 % of the height count for x/z.
 */
function bodyBounds(scene: THREE.Object3D, all: THREE.Box3): THREE.Box3 {
  const cut = all.min.y + (all.max.y - all.min.y) * 0.06;
  const body = new THREE.Box3();
  const v = new THREE.Vector3();
  scene.traverse((o) => {
    const m = o as THREE.Mesh;
    if (!m.isMesh) return;
    const pos = m.geometry.getAttribute('position');
    for (let i = 0; i < pos.count; i += 3) {
      v.fromBufferAttribute(pos, i).applyMatrix4(m.matrixWorld);
      if (v.y > cut) body.expandByPoint(v);
    }
  });
  if (body.isEmpty()) return all;
  body.min.y = all.min.y;
  return body;
}

/** Remove the ground pad: triangles lying entirely in the bottom 4 % of the unit box. */
function dropGroundPad(geometry: THREE.BufferGeometry): void {
  const pos = geometry.getAttribute('position');
  const src = geometry.index ? Array.from(geometry.index.array) : Array.from({ length: pos.count }, (_, i) => i);
  const keep: number[] = [];
  for (let t = 0; t < src.length; t += 3) {
    const a = src[t], b = src[t + 1], c = src[t + 2];
    if (Math.max(pos.getY(a), pos.getY(b), pos.getY(c)) < 0.04) continue;
    keep.push(a, b, c);
  }
  geometry.setIndex(keep);
}

/** Gable (or hip) roof over a unit footprint, ridge along x, from y0 to y1. */
function roofPrism(y0: number, y1: number, hip = 0): THREE.BufferGeometry {
  const r = 0.5 - hip;
  const v = [
    -0.5, y0, -0.5, 0.5, y0, -0.5, 0.5, y0, 0.5, -0.5, y0, 0.5, // eaves
    -r, y1, 0, r, y1, 0, // ridge
  ];
  const idx = [0, 4, 1, 1, 4, 5, 3, 2, 4, 2, 5, 4, 0, 3, 4, 1, 5, 2];
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(v, 3));
  g.setIndex(idx);
  const flat = g.toNonIndexed();
  flat.computeVertexNormals();
  return flat;
}

/**
 * Light stand-ins for the Hi3D building models at middle and far distance,
 * drawn to match each model's look (thousands of instances; the Hi3D mesh
 * is used close up only). Unit box, long side along x, front facing +z.
 */
function proceduralBuilding(kind: 'bFactory' | 'bSolarWarehouse' | 'bDormitory', far: boolean): PropParts {
  const mat = (color: string, extra: THREE.MeshStandardMaterialParameters = {}) => new THREE.MeshStandardMaterial({ color, roughness: 0.8, ...extra });
  const box = (sx: number, sy: number, sz: number, x: number, y: number, z: number) => new THREE.BoxGeometry(sx, sy, sz).translate(x, y + sy / 2, z);
  const parts: PropParts['parts'] = [];
  if (kind === 'bFactory') {
    parts.push({ geometry: box(1, 0.78, 1, 0, 0, 0), material: mat('#e3e6e8') });
    parts.push({ geometry: roofPrism(0.78, 1), material: mat('#b7bec4', { metalness: 0.3, roughness: 0.55, side: THREE.DoubleSide }) });
    if (!far) {
      parts.push({ geometry: box(0.3, 0.62, 0.14, -0.33, 0, 0.47), material: mat('#58788c', { metalness: 0.4, roughness: 0.2 }) });
      for (const x of [0.05, 0.22, 0.39]) parts.push({ geometry: box(0.12, 0.42, 0.01, x, 0, 0.5), material: mat('#3d4247') });
      parts.push({ geometry: box(1.002, 0.12, 1.002, 0, 0, 0), material: mat('#bfc4c7') });
    }
  } else if (kind === 'bSolarWarehouse') {
    parts.push({ geometry: box(1, 0.8, 1, 0, 0, 0), material: mat('#e8eaeb') });
    parts.push({ geometry: roofPrism(0.8, 0.95), material: mat('#c3c8cc', { metalness: 0.3, roughness: 0.55, side: THREE.DoubleSide }) });
    const panel = mat('#25386b', { metalness: 0.5, roughness: 0.25 });
    for (const side of [-1, 1]) for (let i = 0; i < (far ? 1 : 4); i++) {
      const n = far ? 1 : 4;
      const w = 0.9 / n;
      const g = new THREE.BoxGeometry(w * 0.92, 0.008, 0.36).rotateX(side * Math.atan2(0.15, 0.5)).translate(-0.45 + w * (i + 0.5), 0.88, side * 0.24);
      parts.push({ geometry: g, material: panel });
    }
    if (!far) for (let i = 0; i < 6; i++) parts.push({ geometry: box(0.07, 0.35, 0.01, -0.4 + i * 0.16, 0, 0.5), material: mat('#4a5056') });
  } else {
    parts.push({ geometry: box(1, 0.3, 1, 0, 0, 0), material: mat('#a8bdd2') });
    parts.push({ geometry: box(1, 0.55, 1, 0, 0.3, 0), material: mat('#eee2c3') });
    parts.push({ geometry: roofPrism(0.85, 1, 0.12), material: mat('#c4623a', { side: THREE.DoubleSide }) });
    if (!far) for (let f = 0; f < 4; f++) parts.push({ geometry: box(0.94, 0.05, 0.02, 0, 0.12 + f * 0.19, 0.5), material: mat('#6f8599') });
  }
  return { parts, fallback: false };
}

export function loadProp(key: PropKey): Promise<PropParts> {
  let p = cache.get(key);
  if (!p) {
    const lod = key.endsWith(':lo') ? 'lo' : key.endsWith(':hi') ? 'hi' : '';
    const kind = (lod ? key.slice(0, -3) : key) as PropKind;
    if ((kind === 'bFactory' || kind === 'bSolarWarehouse' || kind === 'bDormitory') && lod !== 'hi') {
      p = Promise.resolve(proceduralBuilding(kind, lod === 'lo'));
      cache.set(key, p);
      return p;
    }
    p = loader
      .loadAsync(lod ? PROP_URLS[kind].replace(/\.glb$/, `-${lod}.glb`) : PROP_URLS[kind])
      .then((g) => {
        const parts: PropParts['parts'] = [];
        if (['cityCar', 'trafficSignal', 'canopyTree'].includes(kind)) {
          g.scene.updateMatrixWorld(true);
          let bounds = new THREE.Box3().setFromObject(g.scene);
          let size = bounds.getSize(new THREE.Vector3());
          if (kind === 'cityCar' && size.x > size.z) {
            g.scene.rotateY(Math.PI / 2); g.scene.updateMatrixWorld(true);
            bounds = new THREE.Box3().setFromObject(g.scene); size = bounds.getSize(new THREE.Vector3());
          }
          const center = bounds.getCenter(new THREE.Vector3());
          const scale = kind === 'cityCar' ? Math.min(1.9 / size.x, 1.65 / size.y, 4.6 / size.z) : kind === 'trafficSignal' ? 4.1 / size.y : Math.min(9 / size.y, 11 / Math.max(size.x, size.z));
          g.scene.scale.multiplyScalar(scale);
          g.scene.position.add(new THREE.Vector3(-center.x * scale, -bounds.min.y * scale, -center.z * scale));
        }
        const BUILDING_MODEL = kind === 'bFactory' || kind === 'bSolarWarehouse' || kind === 'bDormitory';
        if (UNIT_BOX.has(kind)) {
          g.scene.updateMatrixWorld(true);
          let bounds = new THREE.Box3().setFromObject(g.scene);
          if (BUILDING_MODEL) bounds = bodyBounds(g.scene, bounds);
          let size = bounds.getSize(new THREE.Vector3());
          if (size.z > size.x) {
            g.scene.rotateY(Math.PI / 2); g.scene.updateMatrixWorld(true);
            bounds = new THREE.Box3().setFromObject(g.scene);
            if (BUILDING_MODEL) bounds = bodyBounds(g.scene, bounds);
            size = bounds.getSize(new THREE.Vector3());
          }
          const center = bounds.getCenter(new THREE.Vector3());
          g.scene.scale.multiply(new THREE.Vector3(1 / Math.max(size.x, 1e-4), 1 / Math.max(size.y, 1e-4), 1 / Math.max(size.z, 1e-4)));
          g.scene.position.add(new THREE.Vector3(-center.x / size.x, -bounds.min.y / size.y, -center.z / size.z));
        }
        if (kind === 'utilitySkid') {
          // Generated assemblies are fitted uniformly, preserving round pipes and equipment proportions.
          g.scene.updateMatrixWorld(true);
          const bounds = new THREE.Box3().setFromObject(g.scene);
          const size = bounds.getSize(new THREE.Vector3());
          const center = bounds.getCenter(new THREE.Vector3());
          const scale = Math.min(3.6 / Math.max(size.x, 0.001), 2.5 / Math.max(size.y, 0.001), 1.8 / Math.max(size.z, 0.001));
          g.scene.scale.multiplyScalar(scale);
          g.scene.position.add(new THREE.Vector3(-center.x * scale, -bounds.min.y * scale, -center.z * scale));
        }
        g.scene.updateMatrixWorld(true);
        g.scene.traverse((o) => {
          const m = o as THREE.Mesh;
          if (!m.isMesh) return;
          // Meshopt GLBs store quantised (normalised int) attributes with the scale in the node
          // transform: de-quantise to float before baking that transform in.
          const geometry = new THREE.BufferGeometry();
          for (const [name, a] of Object.entries(m.geometry.attributes)) {
            const out = new Float32Array(a.count * a.itemSize);
            const get = [a.getX, a.getY, a.getZ, a.getW];
            for (let i = 0; i < a.count; i++) for (let k = 0; k < a.itemSize; k++) out[i * a.itemSize + k] = get[k].call(a, i);
            geometry.setAttribute(name, new THREE.BufferAttribute(out, a.itemSize));
          }
          if (m.geometry.index) geometry.setIndex(m.geometry.index.clone());
          geometry.applyMatrix4(m.matrixWorld);
          if (BUILDING_MODEL) dropGroundPad(geometry);
          if (!geometry.hasAttribute('normal')) geometry.computeVertexNormals();
          const materials = Array.isArray(m.material) ? m.material : [m.material];
          if (BUILDING_ROOF[kind] && materials.length === 1) {
            // Image-to-3D only sees the façade: its generated roof texture is noise. Draw roof faces plain.
            let [walls, roof] = splitRoof(geometry);
            const variants = kind === 'bWarehouse';
            if (variants || kind === 'bTerrace') [walls, roof] = cleanGable(walls, roof);
            if (variants) neutralise(walls);
            parts.push({ geometry: walls, material: materials[0], role: 'walls' });
            // Warehouse roofs are tinted per instance, so their base colour is white.
            if (roof) {
              const p = roof.getAttribute('position');
              const uv = new Float32Array(p.count * 2);
              for (let i = 0; i < p.count; i++) { uv[i * 2] = p.getX(i) + 0.5; uv[i * 2 + 1] = p.getZ(i) + 0.5; }
              roof.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
              parts.push({ geometry: roof, material: new THREE.MeshStandardMaterial({ color: variants ? '#ffffff' : BUILDING_ROOF[kind], map: roofTexture(variants || kind === 'bShophouse'), roughness: 0.85, metalness: variants ? 0.2 : 0, side: THREE.DoubleSide }), role: 'roof' });
            }
            return;
          }
          for (const material of materials) parts.push({ geometry, material: VEGETATION.has(kind) ? foliage(material, kind) : material });
        });
        return parts.length ? { parts, fallback: false } : fallbackProp(kind);
      })
      .catch(() => fallbackProp(kind));
    cache.set(key, p);
  }
  return p;
}

export async function loadProps(kinds: Iterable<PropKey>): Promise<Map<PropKey, PropParts>> {
  const list = [...new Set(kinds)];
  const loaded = await Promise.all(list.map(loadProp));
  return new Map(list.map((k, i) => [k, loaded[i]]));
}

/** One InstancedMesh per prop part; geometry/material are shared (userData.shared). */
export function instancedProps(placements: Placement[], props: Map<PropKey, PropParts>, y = 0, tint?: THREE.Color): THREE.Group {
  const group = new THREE.Group();
  const byKind = new Map<PropKey, Placement[]>();
  for (const p of placements) {
    const k = propKey(p);
    const list = byKind.get(k) ?? [];
    list.push(p);
    byKind.set(k, list);
  }
  const m = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const up = new THREE.Vector3(0, 1, 0);
  const pos = new THREE.Vector3();
  const scl = new THREE.Vector3();
  const col = new THREE.Color();
  for (const [kind, list] of byKind) {
    const prop = props.get(kind);
    if (!prop) continue;
    for (const part of prop.parts) {
      const inst = new THREE.InstancedMesh(part.geometry, part.material, list.length);
      list.forEach((p, i) => {
        q.setFromAxisAngle(up, p.rot);
        if (p.size) scl.set(p.size[0], p.size[1], p.size[2]);
        else scl.set(p.scale, p.scale, p.scale);
        if (!p.size && VEGETATION.has(p.kind)) {
          const shape = p.seed ?? hash01(Math.round(p.rot * 10000), Math.round(p.scale * 10000), 61);
          scl.multiply(new THREE.Vector3(0.84 + shape * 0.32, 0.8 + hash01(Math.round(shape * 10000), 7, 63) * 0.4, 1.14 - shape * 0.28));
          if (p.kind === 'palm') scl.multiply(new THREE.Vector3(1.18, 0.85, 1.18));
        }
        m.compose(pos.set(p.x, y, p.z), q, scl);
        inst.setMatrixAt(i, m);
        if (tint) inst.setColorAt(i, tint);
        else if (VEGETATION.has(p.kind)) {
          // Rotation and scale are stable across camera rebuilds; avoid view-relative colour changes.
          const tone = hash01(Math.round(p.rot * 10000), Math.round(p.scale * 10000), 59);
          inst.setColorAt(i, col.setHSL(0.23 + tone * 0.045, 0.13 + tone * 0.08, 0.76 + tone * 0.14));
        }
        else if (p.kind === 'bWarehouse' && part.role) {
          const v = WAREHOUSE_VARIANTS[Math.floor((p.seed ?? hash01(Math.round(p.x), Math.round(p.z), 41)) * WAREHOUSE_VARIANTS.length)];
          inst.setColorAt(i, col.set(part.role === 'roof' ? v.roof : v.walls));
        }
        else if (p.kind === 'cityCar' || p.kind === 'car') {
          const palette = ['#ffffff', '#d3d8dc', '#8f9ca6', '#bdc4ce', '#a1adb7'];
          inst.setColorAt(i, col.set(palette[Math.floor((p.seed ?? 0.5) * palette.length) % palette.length]));
        }
      });
      inst.instanceMatrix.needsUpdate = true;
      inst.computeBoundingSphere();
      inst.userData.shared = true;
      group.add(inst);
    }
  }
  return group;
}

/** Dispose a group, leaving shared prop geometry/materials alone. */
export function disposeObject(g: THREE.Object3D) {
  g.traverse((o) => {
    if (o.userData.shared) {
      (o as THREE.InstancedMesh).dispose?.();
      return;
    }
    const m = o as THREE.Mesh;
    if ((m as THREE.InstancedMesh).isInstancedMesh) (m as THREE.InstancedMesh).dispose();
    m.geometry?.dispose?.();
    const mats = Array.isArray(m.material) ? m.material : m.material ? [m.material] : [];
    for (const mat of mats) {
      (mat as THREE.MeshBasicMaterial).map?.dispose();
      mat.dispose();
    }
  });
}
