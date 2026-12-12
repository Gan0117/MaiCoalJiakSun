/**
 * Ground shadows of extruded buildings for a given sun position.
 *
 * A prism of height h on flat ground casts the area swept by its footprint
 * moving along the shadow direction by h / tan(sun altitude). That area is
 * the union of the footprint, the footprint at full offset, and one quad
 * per footprint edge; the map draws them in one opaque layer, so their
 * union needs no polygon clipping. Shadows fall on the ground only: they
 * are not cast onto other buildings' walls or roofs.
 */
import type { Feature, FeatureCollection, MultiPolygon } from 'geojson';
import type { LonLat } from '@/domain/geometry/polygon';
import type { SunPosition } from './sun';

export interface ShadowCaster {
  /** Outer ring, lon/lat; closed or open. */
  ring: LonLat[];
  heightM: number;
}

/** Below this altitude the sun is treated as down and nothing is drawn. */
export const MIN_SUN_ALTITUDE_DEG = 0.5;
/** Shadows fade in from the horizon and reach full strength at this altitude. */
export const FULL_SHADOW_ALTITUDE_DEG = 12;
/** Longest shadow drawn, so a low sun cannot smear a building across the map. */
export const MAX_SHADOW_M = 400;

const M_PER_DEG_LAT = 110_540;

/**
 * How strong shadows read, 0–1: low sun gives weak, diffuse shadows, so
 * they fade in after sunrise and out before sunset instead of popping.
 */
export function shadowStrength(altitudeDeg: number): number {
  const t = Math.min(1, Math.max(0, (altitudeDeg - MIN_SUN_ALTITUDE_DEG) / (FULL_SHADOW_ALTITUDE_DEG - MIN_SUN_ALTITUDE_DEG)));
  return t * t * (3 - 2 * t);
}

/** Shadow offset in metres: east and north components. */
export function shadowOffsetM(sun: SunPosition, heightM: number): [number, number] | null {
  if (sun.altitudeDeg < MIN_SUN_ALTITUDE_DEG || heightM <= 0) return null;
  const length = Math.min(heightM / Math.tan((sun.altitudeDeg * Math.PI) / 180), MAX_SHADOW_M);
  const away = ((sun.azimuthDeg + 180) * Math.PI) / 180;
  return [Math.sin(away) * length, Math.cos(away) * length];
}

function openRing(ring: LonLat[]): LonLat[] {
  const n = ring.length;
  return n > 1 && ring[0][0] === ring[n - 1][0] && ring[0][1] === ring[n - 1][1] ? ring.slice(0, -1) : ring;
}

/** Polygons (each a closed ring) whose union is the ground shadow of one building. */
export function shadowPolygons(caster: ShadowCaster, sun: SunPosition): LonLat[][] {
  const off = shadowOffsetM(sun, caster.heightM);
  const ring = openRing(caster.ring);
  if (!off || ring.length < 3) return [];
  const lat = ring[0][1];
  const dLon = off[0] / (M_PER_DEG_LAT * Math.cos((lat * Math.PI) / 180));
  const dLat = off[1] / M_PER_DEG_LAT;
  const moved = ring.map(([x, y]): LonLat => [x + dLon, y + dLat]);
  const close = (r: LonLat[]) => [...r, r[0]];
  const out: LonLat[][] = [close(ring), close(moved)];
  for (let i = 0; i < ring.length; i++) {
    const j = (i + 1) % ring.length;
    out.push(close([ring[i], ring[j], moved[j], moved[i]]));
  }
  return out;
}

/** GeoJSON for the shadow layer: one MultiPolygon per building. */
export function shadowCollection(casters: ShadowCaster[], sun: SunPosition): FeatureCollection<MultiPolygon> {
  const features: Feature<MultiPolygon>[] = [];
  for (const c of casters) {
    const polys = shadowPolygons(c, sun);
    if (polys.length) features.push({ type: 'Feature', properties: {}, geometry: { type: 'MultiPolygon', coordinates: polys.map((r) => [r]) } });
  }
  return { type: 'FeatureCollection', features };
}
