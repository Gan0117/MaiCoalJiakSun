/**
 * Procedural aerial-photo-like ground textures for the 3D environment.
 *
 * No imagery is used: each texture is value noise in a small palette whose
 * tones were sampled from typical Kulai aerial views (dark blue-green canopy,
 * olive scrub, laterite soil, weathered concrete). Areas follow real OSM land
 * use; the texture itself is illustrative.
 */
import type { Map as MLMap } from 'maplibre-gl';

export interface GroundTexture {
  /** Palette from dark to light; noise blends between neighbours. */
  colors: string[];
  /** Blob size in texture pixels (bigger = coarser mottling). */
  grain: number;
  /** Fine speckle strength 0..1. */
  speckle: number;
  surface?: 'paving' | 'housing' | 'vegetation';
}

export const GROUND: Record<string, GroundTexture> = {
  'g-asphalt': { colors: ['#41494e', '#525b60', '#657075'], grain: 2, speckle: 0.9 },
  // Unmapped land around Kulai: secondary scrub and grass.
  'g-scrub': { colors: ['#4f5e48', '#5f6b52', '#6f735c', '#7d7a64'], grain: 14, speckle: 0.35 },
  // Forest canopy: dark blue-green crowns with shadow gaps.
  'g-forest': { colors: ['#2f4a3e', '#385647', '#46604c', '#56705a'], grain: 6, speckle: 0.6 },
  // Oil palm / orchard: canopy with lighter inter-row ground.
  'g-plantation': { colors: ['#3d5640', '#4c6549', '#5d7253', '#7b7c62'], grain: 5, speckle: 0.55 },
  // Mown grass, fields and parks: olive with dry patches.
  'g-grass': { colors: ['#6f7a56', '#7e8461', '#8e8a6c', '#9c947a'], grain: 18, speckle: 0.25 },
  // Farmland / cleared land: brownish olive.
  'g-farm': { colors: ['#7f7a62', '#8f8873', '#9e937c', '#a99a82'], grain: 20, speckle: 0.2 },
  // Bare laterite (construction, brownfield).
  'g-laterite': { colors: ['#a4806c', '#b48f79', '#c29f88', '#cdab94'], grain: 16, speckle: 0.3 },
  // Industrial parks: a patchwork of grass verges, worn grass, bare laterite and concrete yards.
  'g-concrete': { colors: ['#41513b', '#526345', '#5c6d4c', '#6f7b59', '#85866a', '#999780'], grain: 8, speckle: 0.65, surface: 'paving' },
  // Housing estates between roofs: driveways, small gardens.
  'g-housing': { colors: ['#526044', '#687759', '#788269', '#8b8e78', '#999a85'], grain: 8, speckle: 0.55, surface: 'housing' },
};

const SIZE = 256;

function hex(c: string): [number, number, number] {
  const n = parseInt(c.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

/** Deterministic hash → [0, 1). */
function h(x: number, y: number, s: number) {
  let n = (x * 374761393 + y * 668265263 + s * 2147483647) | 0;
  n = Math.imul(n ^ (n >>> 13), 1274126177);
  return ((n ^ (n >>> 16)) >>> 0) / 4294967296;
}

/** Tileable value noise at a given cell size. */
function noise(x: number, y: number, cell: number, seed: number) {
  const n = Math.max(1, Math.round(SIZE / cell));
  const fx = (x / SIZE) * n;
  const fy = (y / SIZE) * n;
  const x0 = Math.floor(fx), y0 = Math.floor(fy);
  const tx = fx - x0, ty = fy - y0;
  const sx = tx * tx * (3 - 2 * tx), sy = ty * ty * (3 - 2 * ty);
  const v = (i: number, j: number) => h(((i % n) + n) % n, ((j % n) + n) % n, seed);
  const a = v(x0, y0) + (v(x0 + 1, y0) - v(x0, y0)) * sx;
  const b = v(x0, y0 + 1) + (v(x0 + 1, y0 + 1) - v(x0, y0 + 1)) * sx;
  return a + (b - a) * sy;
}

const groundTextureCache = new Map<string, { width: number; height: number; data: Uint8Array }>();

export function textureImage(t: GroundTexture, seed = 1): { width: number; height: number; data: Uint8Array } {
  const key = `${t.surface}:${t.grain}:${t.speckle}:${t.colors.join(',')}:${seed}`;
  const cached = groundTextureCache.get(key);
  if (cached) return cached;
  const pal = t.colors.map(hex);
  const data = new Uint8Array(SIZE * SIZE * 4);
  for (let y = 0; y < SIZE; y++) {
    for (let x = 0; x < SIZE; x++) {
      // Two octaves of blobs plus fine speckle.
      let v = 0.5 + (noise(x, y, t.grain * 2, seed) - 0.5) * 0.55 + (noise(x, y, t.grain / 2, seed + 7) - 0.5) * 0.35;
      v += (h(x, y, seed + 13) - 0.5) * 0.65 * t.speckle;
      v = Math.min(0.999, Math.max(0, v));
      const f = v * (pal.length - 1);
      const i = Math.floor(f);
      const k = f - i;
      const c0 = pal[i], c1 = pal[Math.min(i + 1, pal.length - 1)];
      const o = (y * SIZE + x) * 4;
      const joint = t.surface === 'paving' && (x % 64 === 0 || y % 64 === 0) ? -12 : 0;
      const aggregate = t.surface === 'paving' && h(x, y, seed + 21) > 0.97 ? -10 : 0;
      for (let c = 0; c < 3; c++) data[o + c] = Math.round(c0[c] + (c1[c] - c0[c]) * k + joint + aggregate);
      data[o + 3] = 255;
    }
  }
  const out = { width: SIZE, height: SIZE, data };
  groundTextureCache.set(key, out);
  return out;
}

/** Register all ground textures on the map (idempotent). */
export function addGroundTextures(map: MLMap) {
  let seed = 1;
  for (const [id, t] of Object.entries(GROUND)) {
    if (!map.hasImage(id)) map.addImage(id, textureImage(t, seed));
    seed++;
  }
}
