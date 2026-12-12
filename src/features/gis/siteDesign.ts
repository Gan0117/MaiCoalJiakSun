/**
 * Pure site-design helpers for the 3D environment map (no three.js, testable).
 *
 * Frame: building-local metres, x east, y up, z south (same as GEOM-A/GEOM-B).
 *
 * Solar access is GEOMETRIC ONLY: the share of sun-weighted sky positions over
 * a year that reach a roof cell without hitting the parapet, rooftop plant or a
 * modelled neighbour block. It uses a uniform assumed resource and no weather,
 * diffuse-light or LIDAR model, so it is labelled "modelled", never measured.
 */
import type { SceneModel } from './buildingModel';
import { panelCell, type ArrayLayout, type Rect } from '@/features/studio/layout';
import type { SiteResource } from '@/services/contracts/ServiceAdapter';

/** Assumed heights (m), shared with the Studio scene. */
export const PLANT_HEIGHT_M = 1.8;
export const PARAPET_HEIGHT_M = 0.6;
const PARAPET_T = 0.25;

export interface ShadeBox {
  x0: number;
  z0: number;
  x1: number;
  z1: number;
  y0: number;
  y1: number;
  kind: 'parapet' | 'plant' | 'neighbour';
}

export function shadeBoxes(m: SceneModel): ShadeBox[] {
  const y0 = m.roofY;
  const y1 = m.roofY + PARAPET_HEIGHT_M;
  const t = PARAPET_T;
  const boxes: ShadeBox[] = [
    { x0: 0, z0: 0, x1: m.width, z1: t, y0, y1, kind: 'parapet' },
    { x0: 0, z0: m.depth - t, x1: m.width, z1: m.depth, y0, y1, kind: 'parapet' },
    { x0: 0, z0: 0, x1: t, z1: m.depth, y0, y1, kind: 'parapet' },
    { x0: m.width - t, z0: 0, x1: m.width, z1: m.depth, y0, y1, kind: 'parapet' },
    ...m.obstacles.map(([x0, z0, x1, z1]) => ({ x0, z0, x1, z1, y0: m.roofY, y1: m.roofY + PLANT_HEIGHT_M, kind: 'plant' as const })),
  ];
  if (m.neighbour) {
    const n = m.neighbour;
    boxes.push({ x0: n.origin[0], z0: n.origin[2], x1: n.origin[0] + n.width, z1: n.origin[2] + n.depth, y0: n.origin[1], y1: n.origin[1] + n.height, kind: 'neighbour' });
  }
  return boxes;
}

export interface SunSample {
  /** Unit vector towards the sun (x east, y up, z south). */
  dir: [number, number, number];
  /** Weight: sine of solar altitude (beam on a horizontal plane). */
  w: number;
}

/** Day of year for the 21st of each month. */
const DAY_21 = [21, 52, 80, 111, 141, 172, 202, 233, 264, 294, 325, 355];

/** Solar position from a simple declination/hour-angle model (local solar time). */
export function sunDirection(latDeg: number, dayOfYear: number, solarHour: number): SunSample | null {
  const rad = Math.PI / 180;
  const phi = latDeg * rad;
  const decl = 23.44 * rad * Math.sin((2 * Math.PI * (284 + dayOfYear)) / 365);
  const h = 15 * (solarHour - 12) * rad;
  const sinAlt = Math.sin(phi) * Math.sin(decl) + Math.cos(phi) * Math.cos(decl) * Math.cos(h);
  if (sinAlt <= 0.02) return null;
  const cosAlt = Math.sqrt(1 - sinAlt * sinAlt);
  let cosAz = (Math.sin(decl) - sinAlt * Math.sin(phi)) / (cosAlt * Math.cos(phi));
  cosAz = Math.max(-1, Math.min(1, cosAz));
  let az = Math.acos(cosAz); // from north, clockwise (morning: east)
  if (h > 0) az = 2 * Math.PI - az; // afternoon: west
  const east = cosAlt * Math.sin(az);
  const north = cosAlt * Math.cos(az);
  return { dir: [east, sinAlt, -north], w: sinAlt };
}

export function sunSamples(latDeg: number, stepH = 0.5): SunSample[] {
  const out: SunSample[] = [];
  for (const d of DAY_21) {
    for (let hr = 6; hr <= 18.5; hr += stepH) {
      const s = sunDirection(latDeg, d, hr);
      if (s) out.push(s);
    }
  }
  return out;
}

/** Ray (origin p, direction d) hits the box in front of p. */
export function rayHitsBox(p: [number, number, number], d: [number, number, number], b: ShadeBox): boolean {
  let tmin = 1e-4;
  let tmax = Infinity;
  const lo = [b.x0, b.y0, b.z0];
  const hi = [b.x1, b.y1, b.z1];
  for (let i = 0; i < 3; i++) {
    if (Math.abs(d[i]) < 1e-12) {
      if (p[i] < lo[i] || p[i] > hi[i]) return false;
    } else {
      let t1 = (lo[i] - p[i]) / d[i];
      let t2 = (hi[i] - p[i]) / d[i];
      if (t1 > t2) [t1, t2] = [t2, t1];
      tmin = Math.max(tmin, t1);
      tmax = Math.min(tmax, t2);
      if (tmin > tmax) return false;
    }
  }
  return true;
}

export interface AccessGrid {
  x0: number;
  z0: number;
  cellM: number;
  cols: number;
  rows: number;
  /** Row-major (z then x) solar access 0..1. */
  values: number[];
  mean: number;
  min: number;
}

/** Geometric solar access over the usable roof zone, sampled at panel height. */
export function solarAccessGrid(m: SceneModel, latDeg: number, cellM = 1): AccessGrid {
  const [rx0, rz0, rx1, rz1] = m.roofRect;
  const cols = Math.max(1, Math.round((rx1 - rx0) / cellM));
  const rows = Math.max(1, Math.round((rz1 - rz0) / cellM));
  const suns = sunSamples(latDeg);
  const total = suns.reduce((a, s) => a + s.w, 0);
  const boxes = shadeBoxes(m);
  const values: number[] = [];
  const y = m.roofY + 0.15;
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const p: [number, number, number] = [rx0 + (c + 0.5) * cellM, y, rz0 + (r + 0.5) * cellM];
      // Cells under a rooftop plant are not usable.
      if (boxes.some((b) => b.kind === 'plant' && p[0] >= b.x0 && p[0] <= b.x1 && p[2] >= b.z0 && p[2] <= b.z1)) {
        values.push(0);
        continue;
      }
      let lit = 0;
      for (const s of suns) if (!boxes.some((b) => rayHitsBox(p, s.dir, b))) lit += s.w;
      values.push(total > 0 ? lit / total : 0);
    }
  }
  const usable = values.filter((v) => v > 0);
  return {
    x0: rx0,
    z0: rz0,
    cellM,
    cols,
    rows,
    values,
    mean: usable.length ? usable.reduce((a, v) => a + v, 0) / usable.length : 0,
    min: usable.length ? Math.min(...usable) : 0,
  };
}

/** Panel footprints (module size centred in each pitch cell). */
export function panelRects(m: SceneModel, l: ArrayLayout): Rect[] {
  const out: Rect[] = [];
  for (let i = 0; i < l.panelCount; i++) {
    const [x0, z0, x1, z1] = panelCell(m, l, i);
    const cx = (x0 + x1) / 2;
    const cz = (z0 + z1) / 2;
    out.push([cx - m.panelW / 2, cz - m.panelL / 2, cx + m.panelW / 2, cz + m.panelL / 2]);
  }
  return out;
}

/** Mean solar access under the panels (0..1), for the design KPI strip. */
export function accessUnder(grid: AccessGrid, rects: Rect[]): number | null {
  if (!rects.length) return null;
  let sum = 0;
  for (const [x0, z0, x1, z1] of rects) {
    const c = Math.min(grid.cols - 1, Math.max(0, Math.floor(((x0 + x1) / 2 - grid.x0) / grid.cellM)));
    const r = Math.min(grid.rows - 1, Math.max(0, Math.floor(((z0 + z1) / 2 - grid.z0) / grid.cellM)));
    sum += grid.values[r * grid.cols + c];
  }
  return sum / rects.length;
}

export interface MonthlyEnergy {
  month: string;
  productionKwh: number;
  usageKwh: number;
}

export interface DesignKpis {
  panels: number;
  kwp: number;
  annualKwh: number;
  /** Share of annual demand covered by production (0..1+). */
  offset: number;
  monthly: MonthlyEnergy[];
}

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const DAYS = [31, 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];

/**
 * Production from the fixture's assumed specific yield; usage spreads the
 * synthetic annual demand by days per month (no metered profile exists).
 * shadeFactor scales production by geometric access under the panels.
 */
export function designKpis(panels: number, moduleW: number, r: SiteResource, shadeFactor = 1): DesignKpis {
  const kwp = (panels * moduleW) / 1000;
  const annualKwh = kwp * r.annualSpecificYield * shadeFactor;
  return {
    panels,
    kwp,
    annualKwh,
    offset: r.annualDemandKwh > 0 ? annualKwh / r.annualDemandKwh : 0,
    monthly: MONTHS.map((month, i) => ({
      month,
      productionKwh: kwp * (r.monthlySpecificYield[i] ?? 0) * shadeFactor,
      usageKwh: (r.annualDemandKwh * DAYS[i]) / 365,
    })),
  };
}

export interface DimensionLine {
  a: [number, number];
  b: [number, number];
  label: string;
  kind: 'building' | 'zone';
}

const m1 = (v: number) => `${v.toFixed(1)} m`;

/** Edge dimensions for the building outline and usable roof zone. */
export function dimensionLines(m: SceneModel): DimensionLine[] {
  const [x0, z0, x1, z1] = m.roofRect;
  return [
    { a: [0, 0], b: [m.width, 0], label: m1(m.width), kind: 'building' },
    { a: [0, 0], b: [0, m.depth], label: m1(m.depth), kind: 'building' },
    { a: [x0, z1], b: [x1, z1], label: m1(x1 - x0), kind: 'zone' },
    { a: [x1, z0], b: [x1, z1], label: m1(z1 - z0), kind: 'zone' },
  ];
}

/** Sequential shade ramp: light = full sun, dark = most shaded. */
export const ACCESS_RAMP = ['#fde68a', '#fbbf24', '#f59e0b', '#ea580c', '#c2410c', '#7c2d12'];
/** Lower bound (solar access) of each ramp step; absolute, so colours mean the same on every roof. */
export const ACCESS_STEPS = [0.995, 0.98, 0.95, 0.9, 0.85, 0];

export function accessColor(v: number): string {
  const i = ACCESS_STEPS.findIndex((t) => v >= t);
  return ACCESS_RAMP[i < 0 ? ACCESS_RAMP.length - 1 : i];
}
