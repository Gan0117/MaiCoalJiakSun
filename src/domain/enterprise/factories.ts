/**
 * Enterprise workspace model (P03 phase: single enterprise, multi-factory).
 *
 * One account owns one enterprise workspace that contains several factories.
 * Factories wrap the existing canonical project IDs so no history, scenario
 * or fixture is rewritten:
 *
 *   FAC-01 → PROJ-A (existing factory, editable Studio). PROJ-C is FAC-01's
 *            simulated installed history, NOT a third physical factory.
 *   FAC-02 → PROJ-B (planned factory on a simulated plot).
 *   FAC-03 → synthetic demo record only (no project, no model, no history),
 *            added so filters have something to filter. Never a real facility.
 *
 * Pure module: no React, no network.
 */
import { BRAND } from '@/app/brand';
import type { LonLat } from '@/domain/geometry/polygon';
import type { Role } from '@/contracts/domain';

export const ENTERPRISE = {
  id: 'ORG-DEMO',
  name: BRAND.enterprise,
  note: 'Synthetic demo enterprise. Not a real company record.',
} as const;

export type FactoryState = 'EXISTING' | 'PLANNED';
export type SolarStatus = 'INSTALLED' | 'NOT_INSTALLED';
/** What the Studio can honestly offer for this factory. */
export type StudioSupport = 'INTERACTIVE' | 'PREVIEW' | 'UNAVAILABLE';

export interface Factory {
  id: string;
  code: string;
  name: string;
  state: FactoryState;
  solar: SolarStatus;
  /** Lifecycle stage label shown to the user. */
  lifecycle: string;
  /** Canonical project carrying this factory's assessment / scenarios. */
  projectId: string | null;
  siteId: string | null;
  /** Projects holding additional history for this factory (e.g. simulated monitoring). */
  historyProjectIds: string[];
  /** Map feature IDs that belong to this factory (first = primary footprint). */
  featureIds: string[];
  anchor: LonLat;
  locationLabel: string;
  studio: StudioSupport;
  studioNote: string;
  /** Provenance of the record itself. */
  provenance: 'CANONICAL_DEMO' | 'SYNTHETIC_DEMO' | 'USER_DRAFT';
  provenanceNote: string;
}

/** Schematic location for the extra demo record; deliberately not an address. */
export const DEMO_FACTORY_03_ANCHOR: LonLat = [103.655, 1.612];

export const CANONICAL_FACTORIES: Factory[] = [
  {
    id: 'FAC-01',
    code: 'Factory 01',
    name: 'Kulai Precision Components, Factory 01',
    state: 'EXISTING',
    solar: 'NOT_INSTALLED',
    lifecycle: 'Assessment · rooftop PV draft',
    projectId: 'PROJ-A',
    siteId: 'SITE-A',
    historyProjectIds: ['PROJ-C'],
    featureIds: ['FEAT-BUILDING-A'],
    anchor: [103.60736, 1.63656],
    locationLabel: 'i-Park@Indahpura area (approximate park centre, not a surveyed building coordinate)',
    studio: 'INTERACTIVE',
    studioNote: 'Hi3D building shell with canonical GEOM-A roof geometry; pathway, drag and capacity editing.',
    provenance: 'CANONICAL_DEMO',
    provenanceNote: 'Canonical synthetic fixture (SITE-A). Simulated installed history is kept as PROJ-C.',
  },
  {
    id: 'FAC-02',
    code: 'Factory 02',
    name: 'Kulai Precision Components, Factory 02 (planned)',
    state: 'PLANNED',
    solar: 'NOT_INSTALLED',
    lifecycle: 'Planning · future development',
    projectId: 'PROJ-B',
    siteId: 'SITE-B',
    historyProjectIds: [],
    featureIds: ['FEAT-PROPOSED-B', 'FEAT-PLOT-B'],
    anchor: [103.444806, 1.675083],
    locationLabel: 'EBP9 / IBTEC Sedenak area (community-reported approximate location, simulated plot)',
    studio: 'PREVIEW',
    studioNote: 'Planned building shown as an AI-generated Hi3D visual shell (80 × 60 × 12 m, from draft GEOM-B). Interactive layout editing, capacity and evaluation are not available for this factory yet.',
    provenance: 'CANONICAL_DEMO',
    provenanceNote: 'Canonical synthetic fixture (SITE-B). Plot and building geometry are simulated.',
  },
  {
    id: 'FAC-03',
    code: 'Factory 03',
    name: 'Factory 03 (synthetic demo record)',
    state: 'EXISTING',
    solar: 'INSTALLED',
    lifecycle: 'Operating · solar installed (demo, assumed)',
    projectId: null,
    siteId: null,
    historyProjectIds: [],
    featureIds: ['FEAT-DEMO-03'],
    anchor: DEMO_FACTORY_03_ANCHOR,
    locationLabel: 'Schematic demo location. Not an address, not a surveyed coordinate.',
    studio: 'PREVIEW',
    studioNote: 'Illustrative Hi3D visual shell for a synthetic demo record (schematic 50 × 40 × 9 m). The rooftop panels are part of the illustration, not measured assets. No assessment, layout or monitoring data exists.',
    provenance: 'SYNTHETIC_DEMO',
    provenanceNote: 'Synthetic record added to demonstrate filtering. Not a real or Beyonics facility.',
  },
];

/** All enterprise factories (the factory map's list). */
export const FACTORIES = CANONICAL_FACTORIES;

const BUSINESS_ROLES: Role[] = ['BUSINESS', 'APPROVER', 'DEVELOPER'];

/**
 * Factories visible to this account: always the three enterprise factories.
 * Sites drawn on the map stay map sketches and never join this list.
 * Other roles (regional, stakeholders) get nothing private.
 */
export function factoriesForAccount(role: Role): Factory[] {
  if (!BUSINESS_ROLES.includes(role)) return [];
  return CANONICAL_FACTORIES;
}

export interface FactoryFilter {
  query: string;
  state: 'ALL' | FactoryState;
  solar: 'ALL' | SolarStatus;
}

export const DEFAULT_FILTER: FactoryFilter = { query: '', state: 'ALL', solar: 'ALL' };

export function filterFactories(list: Factory[], f: FactoryFilter): Factory[] {
  const q = f.query.trim().toLowerCase();
  return list.filter(
    (x) =>
      (f.state === 'ALL' || x.state === f.state) &&
      (f.solar === 'ALL' || x.solar === f.solar) &&
      (!q || `${x.code} ${x.name} ${x.id} ${x.projectId ?? ''} ${x.lifecycle}`.toLowerCase().includes(q)),
  );
}

export function isFilterActive(f: FactoryFilter): boolean {
  return f.query.trim() !== '' || f.state !== 'ALL' || f.solar !== 'ALL';
}

/** Bounding box [[west, south], [east, north]] around factory anchors, with a minimum span. */
export function factoryBounds(list: Factory[], minSpanDeg = 0.01): [LonLat, LonLat] | null {
  if (!list.length) return null;
  let w = Infinity;
  let s = Infinity;
  let e = -Infinity;
  let n = -Infinity;
  for (const { anchor: [lon, lat] } of list) {
    w = Math.min(w, lon);
    e = Math.max(e, lon);
    s = Math.min(s, lat);
    n = Math.max(n, lat);
  }
  const padX = Math.max(0, (minSpanDeg - (e - w)) / 2);
  const padY = Math.max(0, (minSpanDeg - (n - s)) / 2);
  return [
    [w - padX, s - padY],
    [e + padX, n + padY],
  ];
}

/** Factory that owns a project, including history projects (PROJ-C → FAC-01). */
export function factoryForProject(list: Factory[], projectId: string | null | undefined): Factory | null {
  if (!projectId) return null;
  return list.find((f) => f.projectId === projectId || f.historyProjectIds.includes(projectId)) ?? null;
}

export function factoryForFeature(list: Factory[], featureId: string | null | undefined): Factory | null {
  if (!featureId) return null;
  return list.find((f) => f.featureIds.includes(featureId)) ?? null;
}

export const STATE_LABEL: Record<FactoryState, string> = { EXISTING: 'Existing', PLANNED: 'Planned' };
export const SOLAR_LABEL: Record<SolarStatus, string> = { INSTALLED: 'Solar installed', NOT_INSTALLED: 'No solar installed' };
