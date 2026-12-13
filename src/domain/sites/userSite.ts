/**
 * Factory sites the user defines in the Site Editor, as a versioned record
 * that later views can consume without the editor: the site boundary, the
 * building footprint with its height and roof, and a local metre frame
 * (centre, orientation, width × depth) that a 3D scene can place a model on.
 *
 * Geometry is stored in lon/lat; the frame is derived once when the shape
 * is saved. Pure module: no React, no map library, no network.
 */
import { centroid, fromLocalMetres, openRing, ringAreaM2, toLocalMetres, type LonLat } from '@/domain/geometry/polygon';

export const USER_SITE_SCHEMA = 1 as const;

export type UserFactoryType = 'PLANNED' | 'EXISTING_NO_SOLAR' | 'EXISTING_SOLAR';

/**
 * Oriented rectangle that best fits a shape, in metres. `bearingDeg` is the
 * compass direction of the width axis (0–180, clockwise from north); the
 * depth axis is 90° clockwise from it. `origin` is the rectangle's centre.
 */
export interface LocalFrame {
  origin: LonLat;
  bearingDeg: number;
  widthM: number;
  depthM: number;
}

export interface UserBuilding {
  /** Closed ring, lon/lat. */
  footprint: LonLat[];
  footprintAreaM2: number;
  /** Eaves height above ground, metres. */
  heightM: number;
  /** Flat roof deck at the eaves; other forms can be added with a schema bump. */
  roof: { form: 'FLAT'; deckHeightM: number };
  frame: LocalFrame;
  /** What a 3D view should draw: a massing generated from the footprint, or a supplied mesh. */
  model: { kind: 'CONCEPT' } | { kind: 'MESH'; url: string };
}

export interface UserSite {
  schema: typeof USER_SITE_SCHEMA;
  id: string;
  /** Display code continuing the enterprise's numbering, e.g. "Factory 04". */
  code: string;
  name: string;
  type: UserFactoryType;
  createdAt: string;
  updatedAt: string;
  boundary: { ring: LonLat[]; areaM2: number; frame: LocalFrame };
  building: UserBuilding | null;
  solar: { installed: boolean; capacityKwp: number | null };
  provenance: { source: 'USER_DRAWN'; verified: false };
}

const close = (ring: LonLat[]): LonLat[] => {
  const r = openRing(ring);
  return [...r, r[0]];
};

/** Rotate local metres by -θ (into a frame whose x axis has angle θ from east). */
const unrotate = ([x, y]: [number, number], cos: number, sin: number): [number, number] => [x * cos + y * sin, -x * sin + y * cos];

/** Minimum-area rectangle aligned with one of the shape's edges. */
export function orientedFrame(ring: LonLat[]): LocalFrame {
  const pts = openRing(ring);
  const c = centroid(pts);
  const local = toLocalMetres(pts, c);
  let best = { area: Infinity, theta: 0, minX: 0, maxX: 0, minY: 0, maxY: 0 };
  for (let i = 0; i < local.length; i++) {
    const [x1, y1] = local[i];
    const [x2, y2] = local[(i + 1) % local.length];
    if (x1 === x2 && y1 === y2) continue;
    const theta = Math.atan2(y2 - y1, x2 - x1);
    const cos = Math.cos(theta);
    const sin = Math.sin(theta);
    let minX = Infinity;
    let maxX = -Infinity;
    let minY = Infinity;
    let maxY = -Infinity;
    for (const p of local) {
      const [u, v] = unrotate(p, cos, sin);
      minX = Math.min(minX, u);
      maxX = Math.max(maxX, u);
      minY = Math.min(minY, v);
      maxY = Math.max(maxY, v);
    }
    const area = (maxX - minX) * (maxY - minY);
    if (area < best.area) best = { area, theta, minX, maxX, minY, maxY };
  }
  const cos = Math.cos(best.theta);
  const sin = Math.sin(best.theta);
  const cu = (best.minX + best.maxX) / 2;
  const cv = (best.minY + best.maxY) / 2;
  const [origin] = fromLocalMetres([[cu * cos - cv * sin, cu * sin + cv * cos]], c);
  // The width axis points along θ (from east, anticlockwise); as a compass bearing that is 90° − θ.
  const bearing = (((90 - (best.theta * 180) / Math.PI) % 180) + 180) % 180;
  return { origin, bearingDeg: Math.round(bearing * 10) / 10, widthM: round1(best.maxX - best.minX), depthM: round1(best.maxY - best.minY) };
}

const round1 = (n: number) => Math.round(n * 10) / 10;

export interface NewUserSite {
  id: string;
  code: string;
  name: string;
  type: UserFactoryType;
  boundary: LonLat[];
  building: LonLat[] | null;
  heightM: number;
  now?: Date;
  /** Keep the original creation time when a site is edited. */
  createdAt?: string;
}

export function createUserSite(input: NewUserSite): UserSite {
  const at = (input.now ?? new Date()).toISOString();
  const boundary = close(input.boundary);
  return {
    schema: USER_SITE_SCHEMA,
    id: input.id,
    code: input.code,
    name: input.name.trim(),
    type: input.type,
    createdAt: input.createdAt ?? at,
    updatedAt: at,
    boundary: { ring: boundary, areaM2: Math.round(ringAreaM2(boundary)), frame: orientedFrame(boundary) },
    building: input.building ? makeBuilding(close(input.building), input.heightM) : null,
    solar: { installed: input.type === 'EXISTING_SOLAR', capacityKwp: null },
    provenance: { source: 'USER_DRAWN', verified: false },
  };
}

function makeBuilding(footprint: LonLat[], heightM: number): UserBuilding {
  return {
    footprint,
    footprintAreaM2: Math.round(ringAreaM2(footprint)),
    heightM,
    roof: { form: 'FLAT', deckHeightM: heightM },
    frame: orientedFrame(footprint),
    model: { kind: 'CONCEPT' },
  };
}

/** The same site with a new building height (roof deck follows a flat roof). */
export function withBuildingHeight(site: UserSite, heightM: number, now = new Date()): UserSite {
  if (!site.building) return site;
  return { ...site, updatedAt: now.toISOString(), building: { ...site.building, heightM, roof: { ...site.building.roof, deckHeightM: heightM } } };
}

/** True when every corner of `inner` lies inside `outer` (ray casting). */
export function ringInside(inner: LonLat[], outer: LonLat[]): boolean {
  const ring = openRing(outer);
  const inside = ([x, y]: LonLat) => {
    let hit = false;
    for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
      const [xi, yi] = ring[i];
      const [xj, yj] = ring[j];
      if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) hit = !hit;
    }
    return hit;
  };
  return openRing(inner).every(inside);
}

/**
 * Reads a stored record, upgrading the first unversioned shape (plain rings
 * and a height). Returns null for anything unreadable so bad data is dropped.
 */
export function migrateUserSite(raw: unknown): UserSite | null {
  if (!raw || typeof raw !== 'object') return null;
  const r = raw as Record<string, unknown>;
  if (r.schema === USER_SITE_SCHEMA) return r as unknown as UserSite;
  if (r.schema === undefined && Array.isArray(r.boundary) && typeof r.id === 'string') {
    const site = createUserSite({
      id: r.id,
      code: String(r.code ?? r.id),
      name: String(r.name ?? ''),
      type: (r.type as UserFactoryType) ?? 'PLANNED',
      boundary: r.boundary as LonLat[],
      building: Array.isArray(r.building) ? (r.building as LonLat[]) : null,
      heightM: Number(r.heightM) || 10,
      now: typeof r.createdAt === 'string' ? new Date(r.createdAt) : undefined,
    });
    return site;
  }
  return null;
}

/**
 * What a 3D scene needs to place this site, with no map library involved:
 * the building frame and height, the footprint and boundary in metres in
 * that frame (x along the width axis, y along the depth axis, origin at the
 * frame centre), the roof, the model to draw and the solar state.
 * Null when there is no building yet.
 */
export interface Site3DInput {
  id: string;
  state: 'PLANNED' | 'EXISTING';
  frame: LocalFrame;
  heightM: number;
  roof: UserBuilding['roof'];
  footprintLocal: [number, number][];
  boundaryLocal: [number, number][];
  model: UserBuilding['model'];
  solarInstalled: boolean;
  verified: false;
}

export function toSite3D(site: UserSite): Site3DInput | null {
  const b = site.building;
  if (!b) return null;
  const theta = ((90 - b.frame.bearingDeg) * Math.PI) / 180;
  const cos = Math.cos(theta);
  const sin = Math.sin(theta);
  const inFrame = (ring: LonLat[]) => toLocalMetres(openRing(ring), b.frame.origin).map((p) => unrotate(p, cos, sin).map(round1) as [number, number]);
  return {
    id: site.id,
    state: site.type === 'PLANNED' ? 'PLANNED' : 'EXISTING',
    frame: b.frame,
    heightM: b.heightM,
    roof: b.roof,
    footprintLocal: inFrame(b.footprint),
    boundaryLocal: inFrame(site.boundary.ring),
    model: b.model,
    solarInstalled: site.solar.installed,
    verified: false,
  };
}
