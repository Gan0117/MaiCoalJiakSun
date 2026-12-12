/** Small, repeatable material maps at metre scale; no external imagery or texture requests. */
import * as THREE from 'three';
import { hash01 } from './scenery';
import { factoryRoofTexture } from './sceneDetails';

export type SurfaceKind = 'concrete' | 'asphalt' | 'grass' | 'cladding';

let daylightCube: THREE.CubeTexture | null = null;
/** Soft sky/ground reflections give PBR glass and metal a believable daylight environment. */
export function daylightEnvironment(): THREE.CubeTexture {
  if (daylightCube) return daylightCube;
  const faces = Array.from({ length: 6 }, (_, face) => {
    const canvas = document.createElement('canvas'); canvas.width = canvas.height = 64;
    const ctx = canvas.getContext('2d')!;
    const gradient = ctx.createLinearGradient(0, 0, 0, 64);
    if (face === 2) { gradient.addColorStop(0, '#e7eef0'); gradient.addColorStop(1, '#c5d6df'); }
    else if (face === 3) { gradient.addColorStop(0, '#a3a995'); gradient.addColorStop(1, '#858e7e'); }
    else { gradient.addColorStop(0, '#c9dce5'); gradient.addColorStop(0.5, '#e0e5e0'); gradient.addColorStop(0.55, '#c2c6b8'); gradient.addColorStop(1, '#8c9983'); }
    ctx.fillStyle = gradient; ctx.fillRect(0, 0, 64, 64);
    return canvas;
  });
  daylightCube = new THREE.CubeTexture(faces);
  daylightCube.colorSpace = THREE.SRGBColorSpace;
  daylightCube.needsUpdate = true;
  return daylightCube;
}

export function surfaceTexture(kind: SurfaceKind, width: number, depth: number): THREE.CanvasTexture {
  const size = 512;
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const pixels = ctx.createImageData(size, size);
  const base = { concrete: [165, 173, 165], asphalt: [77, 84, 89], grass: [101, 126, 67], cladding: [222, 226, 225] }[kind];
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const grain = (hash01(x, y, 121) - 0.5) * (kind === 'asphalt' ? 25 : kind === 'grass' ? 28 : kind === 'concrete' ? 14 : 9);
    const patch = Math.sin(x * Math.PI * 2 / size) * Math.cos(y * Math.PI * 4 / size) * (kind === 'grass' ? 10 : 3);
    const i = (y * size + x) * 4;
    for (let c = 0; c < 3; c++) pixels.data[i + c] = base[c] + grain + patch;
    pixels.data[i + 3] = 255;
  }
  ctx.putImageData(pixels, 0, 0);
  if (kind === 'concrete') {
    // One tile is 12 m: two 6 m slabs with recessed joints and small aggregate marks.
    ctx.strokeStyle = 'rgba(73,84,80,.5)'; ctx.lineWidth = 2.8;
    for (const p of [0, 256, 512]) { ctx.beginPath(); ctx.moveTo(p, 0); ctx.lineTo(p, 512); ctx.moveTo(0, p); ctx.lineTo(512, p); ctx.stroke(); }
    ctx.strokeStyle = 'rgba(246,246,236,.25)'; ctx.lineWidth = 0.8;
    for (const p of [2, 258]) { ctx.beginPath(); ctx.moveTo(p, 0); ctx.lineTo(p, 512); ctx.moveTo(0, p); ctx.lineTo(512, p); ctx.stroke(); }
    for (let i = 0; i < 12; i++) {
      const x = 40 + hash01(i, 8, 125) * 432, y = 40 + hash01(i, 9, 125) * 432;
      const g = ctx.createRadialGradient(x, y, 1, x, y, 8 + hash01(i, 10, 125) * 30);
      g.addColorStop(0, 'rgba(80,89,78,.075)'); g.addColorStop(1, 'rgba(80,89,78,0)');
      ctx.fillStyle = g; ctx.fillRect(x - 40, y - 40, 80, 80);
    }
  } else if (kind === 'asphalt') {
    for (let i = 0; i < 900; i++) {
      ctx.fillStyle = i % 3 === 0 ? 'rgba(199,199,179,.19)' : 'rgba(19,29,32,.22)';
      ctx.fillRect(hash01(i, 1, 127) * size, hash01(i, 2, 127) * size, 1.2, 0.8);
    }
    ctx.strokeStyle = 'rgba(24,34,37,.18)'; ctx.lineWidth = 0.8;
    ctx.beginPath(); ctx.moveTo(157, 171); ctx.lineTo(169, 184); ctx.lineTo(166, 202); ctx.lineTo(177, 216); ctx.stroke();
  } else if (kind === 'grass') {
    for (let i = 0; i < 11000; i++) {
      const x = hash01(i, 1, 129) * size, y = hash01(i, 2, 129) * size;
      ctx.strokeStyle = i % 4 === 0 ? 'rgba(185,175,108,.3)' : i % 2 ? 'rgba(53,85,43,.35)' : 'rgba(154,172,95,.35)';
      ctx.lineWidth = 0.7; ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x + hash01(i, 3, 129) * 2 - 1, y - 1 - hash01(i, 4, 129) * 3); ctx.stroke();
    }
  } else {
    for (let x = 0; x < size; x += 16) {
      ctx.fillStyle = 'rgba(91,110,117,.24)'; ctx.fillRect(x, 0, 2, size);
      ctx.fillStyle = 'rgba(255,255,255,.65)'; ctx.fillRect(x + 2, 0, 2, size);
      for (let y = 32; y < size; y += 128) { ctx.fillStyle = '#9aa6a7'; ctx.fillRect(x + 6, y, 1.5, 1.5); }
    }
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
  const tile = kind === 'cladding' ? 8 : 12;
  texture.repeat.set(width / tile, depth / tile);
  texture.anisotropy = 8;
  return texture;
}

export function dressSurface(mesh: THREE.Mesh, kind: SurfaceKind, width: number, depth: number) {
  const material = mesh.material as THREE.MeshStandardMaterial;
  const texture = surfaceTexture(kind, width, depth);
  material.color.set('#ffffff');
  material.map = texture;
  material.bumpMap = texture;
  material.bumpScale = kind === 'grass' ? 0.07 : kind === 'cladding' ? 0.035 : 0.025;
  material.roughness = kind === 'cladding' ? 0.55 : 0.96;
  material.metalness = kind === 'cladding' ? 0.3 : 0;
  material.needsUpdate = true;
}

/** Cladding bands cover only the plain service-wall field; windows, doors and roof stay exposed. */
export function factoryCladding(width: number, depth: number, height: number): THREE.Group {
  const group = new THREE.Group();
  const band = height * 0.43;
  const span = Math.max(1, depth - 12);
  const side = new THREE.Mesh(new THREE.PlaneGeometry(span, band), new THREE.MeshStandardMaterial());
  side.rotation.y = Math.PI / 2;
  side.position.set(width + 0.075, 1.3 + band / 2, depth / 2);
  dressSurface(side, 'cladding', span, band);
  group.add(side);
  return group;
}

/** Material skin follows the existing GLB roof triangles; walls and rooftop volumes are preserved. */
export function decorateFactoryRoof(model: THREE.Object3D, width: number, depth: number, height: number, includeRoof = true) {
  model.updateMatrixWorld(true);
  const inverse = model.matrixWorld.clone().invert();
  const vertices: number[] = [], uv: number[] = [];
  const groundVertices: number[] = [], groundUv: number[] = [];
  const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3();
  const ab = new THREE.Vector3(), ac = new THREE.Vector3();
  model.traverse((object) => {
    const mesh = object as THREE.Mesh;
    if (!mesh.isMesh) return;
    const positions = mesh.geometry.getAttribute('position');
    if (!positions) return;
    const indices = mesh.geometry.index;
    const count = indices?.count ?? positions.count;
    const material = Array.isArray(mesh.material) ? null : mesh.material as THREE.MeshStandardMaterial;
    const image = material?.map?.image as (CanvasImageSource & { width: number; height: number }) | undefined;
    let sampled: ImageData | null = null;
    if (image?.width) {
      const canvas = document.createElement('canvas'); canvas.width = canvas.height = 256;
      const ctx = canvas.getContext('2d')!;
      ctx.drawImage(image, 0, 0, 256, 256);
      sampled = ctx.getImageData(0, 0, 256, 256);
    }
    const sourceUv = mesh.geometry.getAttribute('uv');
    for (let i = 0; i + 2 < count; i += 3) {
      a.fromBufferAttribute(positions, indices ? indices.getX(i) : i).applyMatrix4(mesh.matrixWorld);
      b.fromBufferAttribute(positions, indices ? indices.getX(i + 1) : i + 1).applyMatrix4(mesh.matrixWorld);
      c.fromBufferAttribute(positions, indices ? indices.getX(i + 2) : i + 2).applyMatrix4(mesh.matrixWorld);
      const normal = ab.subVectors(b, a).cross(ac.subVectors(c, a)).normalize();
      if (normal.y < 0.8) continue;
      const roofFace = includeRoof && Math.min(a.y, b.y, c.y) >= height * 0.76;
      let groundFace = Math.max(a.y, b.y, c.y) < height * 0.08;
      if (groundFace && sampled && sourceUv) {
        let u = 0, v = 0;
        for (let k = 0; k < 3; k++) { const index = indices ? indices.getX(i + k) : i + k; u += sourceUv.getX(index) / 3; v += sourceUv.getY(index) / 3; }
        const pixel = (Math.max(0, Math.min(255, Math.floor(v * 256))) * 256 + Math.max(0, Math.min(255, Math.floor(u * 256)))) * 4;
        // Keep embedded asphalt, planting and painted markings; refine only light concrete faces.
        groundFace = Math.min(sampled.data[pixel], sampled.data[pixel + 1], sampled.data[pixel + 2]) > 110;
      }
      if (!roofFace && !groundFace) continue;
      for (const point of [a, b, c]) {
        point.applyMatrix4(inverse);
        if (roofFace) { vertices.push(point.x, point.y, point.z); uv.push(point.x / width + 0.5, point.z / depth + 0.5); }
        else { groundVertices.push(point.x, point.y, point.z); groundUv.push(point.x / 12, point.z / 12); }
      }
    }
  });
  const detail = new THREE.Group();
  detail.name = 'ep-roof-material-detail';
  if (groundVertices.length) {
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(groundVertices, 3));
    geometry.setAttribute('uv', new THREE.Float32BufferAttribute(groundUv, 2));
    geometry.computeVertexNormals();
    const ground = new THREE.Mesh(geometry, new THREE.MeshStandardMaterial({ polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }));
    dressSurface(ground, 'concrete', 12, 12);
    detail.add(ground);
  }
  if (!vertices.length) { if (detail.children.length) model.add(detail); return; }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(vertices, 3));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geometry.computeVertexNormals();
  const texture = factoryRoofTexture(width, depth);
  const roof = new THREE.Mesh(geometry, new THREE.MeshStandardMaterial({ color: '#b9c1c4', map: texture, bumpMap: texture, bumpScale: 0.02, roughness: 0.7, metalness: 0.2, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }));
  detail.add(roof);
  model.add(detail);
}
