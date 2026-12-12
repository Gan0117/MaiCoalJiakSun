/**
 * Schematic map features for the enterprise factory map, derived from the
 * canonical demo fixture (v1, as of 2026-12-05). Every polygon is
 * SYNTHETIC: no cadastral, masterplan or official boundary is implied.
 * Real context (park anchors) is labelled estimated.
 */
import { DEMO_FACTORY_03_ANCHOR } from '@/domain/enterprise/factories';
import { fromLocalMetres, rectangleAround, ringAreaM2, type LonLat } from '@/domain/geometry/polygon';

export type GeometryStatus = 'VERIFIED' | 'ESTIMATED' | 'SIMULATED';
export type MapLayerKind = 'existing-buildings' | 'development-plots' | 'proposed-developments' | 'zones' | 'solar-resource';

export interface MapFeature {
  id: string;
  layer: MapLayerKind;
  name: string;
  siteId?: string;
  projectId?: string;
  mode?: 'EXISTING' | 'FUTURE';
  geometryStatus: GeometryStatus;
  ring: LonLat[];
  anchor: LonLat;
  areaM2: number | null;
  heightM: number | null;
  sourceLabel: string;
  sourceDate?: string;
  planningStatus: string;
  /** Free-form properties for the site panel (no private data). */
  props: Record<string, string | number | null>;
}

export interface MapDefaults {
  center: LonLat;
  zoom: number;
}

const AS_OF = '2026-12-05';

export const MAP_DEFAULTS: MapDefaults = { center: [103.53, 1.65], zoom: 11 };

/** Estimated park anchors (OSM-derived / community-reported), not surveyed coordinates. */
const ANCHOR_A: LonLat = [103.60736, 1.63656];
const ANCHOR_B: LonLat = [103.444806, 1.675083];

/** GEOM-A: synthetic existing building. */
const BUILDING_A = { width: 64, depth: 50, height: 10 };
/** GEOM-B: simulated future plot (local x/z metres), proposed building and scenario neighbour. */
const FUTURE = {
  sitePlotRectXZ: [-10, -10, 110, 90] as const,
  buildingWidthM: 80,
  buildingDepthM: 60,
  heightM: 12,
  neighbour: { origin: [10, 0, -22] as const, width: 30, depth: 15, height: 24 },
};

/** Assumed uniform specific yield (no site-resolved dataset loaded). */
const SPECIFIC_YIELD_KWH_PER_KWP = 1350;

const close = (ring: LonLat[]): LonLat[] => [...ring, ring[0]];

/** Local building axes (x east, z south) → lon/lat around a building origin. */
function localRect(origin: LonLat, x: number, z: number, w: number, d: number): LonLat[] {
  return close(
    fromLocalMetres(
      [
        [x, -z],
        [x + w, -z],
        [x + w, -(z + d)],
        [x, -(z + d)],
      ],
      origin,
    ),
  );
}

function buildMapFeatures(): MapFeature[] {
  const buildingA = rectangleAround(ANCHOR_A, BUILDING_A.width, BUILDING_A.depth);
  const [px0, pz0, px1, pz1] = FUTURE.sitePlotRectXZ;
  const plotW = px1 - px0;
  const plotD = pz1 - pz0;
  const plotB = rectangleAround(ANCHOR_B, plotW, plotD);
  const plotNW = fromLocalMetres([[-plotW / 2 - px0, plotD / 2 + pz0]], ANCHOR_B)[0];
  const buildingB = localRect(plotNW, 0, 0, FUTURE.buildingWidthM, FUTURE.buildingDepthM);
  const nb = FUTURE.neighbour;
  const neighbour = localRect(plotNW, nb.origin[0], nb.origin[2], nb.width, nb.depth);
  const demo03 = rectangleAround(DEMO_FACTORY_03_ANCHOR, 50, 40);

  const features: MapFeature[] = [
    {
      id: 'FEAT-BUILDING-A',
      layer: 'existing-buildings',
      name: 'Kulai Precision Components (synthetic factory)',
      siteId: 'SITE-A',
      projectId: 'PROJ-A',
      mode: 'EXISTING',
      geometryStatus: 'SIMULATED',
      ring: buildingA,
      anchor: ANCHOR_A,
      areaM2: Math.round(ringAreaM2(buildingA)),
      heightM: BUILDING_A.height,
      sourceLabel: 'Synthetic 64 × 50 m footprint placed at estimated park centre — not the actual property',
      sourceDate: AS_OF,
      planningStatus: 'Existing (synthetic)',
      props: { footprintId: 'GEOM-A', usableRoofM2: 2760, proposed: '200 kWp (P-LOAN draft)' },
    },
    {
      id: 'FEAT-PLOT-B',
      layer: 'development-plots',
      name: 'PLOT-B-DEMO-01 (simulated plot)',
      siteId: 'SITE-B',
      projectId: 'PROJ-B',
      mode: 'FUTURE',
      geometryStatus: 'SIMULATED',
      ring: plotB,
      anchor: ANCHOR_B,
      areaM2: Math.round(ringAreaM2(plotB)),
      heightM: null,
      sourceLabel: 'Synthetic 120 × 100 m plot — not the actual EBP9 plan or a cadastral parcel',
      sourceDate: AS_OF,
      planningStatus: 'Planning (demo) — approval not verified',
      props: { plotId: 'PLOT-B-DEMO-01', stage: 'PLANNING' },
    },
    {
      id: 'FEAT-PROPOSED-B',
      layer: 'proposed-developments',
      name: 'Proposed factory B (draft)',
      siteId: 'SITE-B',
      projectId: 'PROJ-B',
      mode: 'FUTURE',
      geometryStatus: 'SIMULATED',
      ring: buildingB,
      anchor: ANCHOR_B,
      areaM2: Math.round(ringAreaM2(buildingB)),
      heightM: FUTURE.heightM,
      sourceLabel: 'Draft geometry GEOM-B (80 × 60 × 12 m), assumed',
      sourceDate: AS_OF,
      planningStatus: 'Draft — stage PLANNING, commissioning 2029 (simulated)',
      props: { plannedUse: 'Precision components manufacturing', estHeightM: FUTURE.heightM },
    },
    {
      id: 'FEAT-NEIGHBOUR-B',
      layer: 'proposed-developments',
      name: 'Proposed adjacent tall building (scenario)',
      siteId: 'SITE-B',
      mode: 'FUTURE',
      geometryStatus: 'SIMULATED',
      ring: neighbour,
      anchor: ANCHOR_B,
      areaM2: Math.round(ringAreaM2(neighbour)),
      heightM: nb.height,
      sourceLabel: 'Synthetic neighbour for shading-conflict scenario; no validated shading',
      sourceDate: AS_OF,
      planningStatus: 'Hypothetical',
      props: { estHeightM: nb.height },
    },
    {
      // Synthetic demo record (FAC-03): schematic location, no address.
      id: 'FEAT-DEMO-03',
      layer: 'existing-buildings',
      name: 'Factory 03 (synthetic demo record)',
      siteId: 'SITE-DEMO-03',
      mode: 'EXISTING',
      geometryStatus: 'SIMULATED',
      ring: demo03,
      anchor: DEMO_FACTORY_03_ANCHOR,
      areaM2: Math.round(ringAreaM2(demo03)),
      heightM: 9,
      sourceLabel: 'Synthetic demo record: schematic 50 × 40 m block at a schematic location. Not a real or Beyonics facility.',
      sourceDate: AS_OF,
      planningStatus: 'Demo record (assumed)',
      props: { record: 'SYNTHETIC_DEMO', model: 'none' },
    },
    {
      id: 'ZONE-KULAI-CONTEXT',
      layer: 'zones',
      name: 'Kulai / Indahpura industrial context (schematic)',
      geometryStatus: 'SIMULATED',
      ring: rectangleAround([103.6, 1.64], 9000, 7000),
      anchor: [103.6, 1.64],
      areaM2: null,
      heightM: null,
      sourceLabel: 'Schematic context area — no licensed IRDA/JS-SEZ boundary; no membership asserted',
      planningStatus: 'Unknown',
      props: { authority: 'IRDA context (S-IRDA)' },
    },
    {
      id: 'ZONE-SEDENAK-CONTEXT',
      layer: 'zones',
      name: 'Kulai–Sedenak (Flagship F) context (schematic)',
      geometryStatus: 'SIMULATED',
      ring: rectangleAround([103.45, 1.68], 11000, 9000),
      anchor: [103.45, 1.68],
      areaM2: null,
      heightM: null,
      sourceLabel: 'Schematic — precise JS-SEZ flagship boundary not independently verified',
      planningStatus: 'Unknown',
      props: { authority: 'IRDA regional planning context' },
    },
  ];

  for (let i = 0; i < 4; i++) {
    for (let j = 0; j < 3; j++) {
      const c: LonLat = [103.4 + i * 0.07, 1.6 + j * 0.05];
      features.push({
        id: `SOLAR-${i}-${j}`,
        layer: 'solar-resource',
        name: 'Assumed specific yield sample cell',
        geometryStatus: 'SIMULATED',
        ring: rectangleAround(c, 7000, 5000),
        anchor: c,
        areaM2: null,
        heightM: null,
        sourceLabel: 'ASSUMED 1,350 kWh/kWp/yr for demo; PVGIS/Global Solar Atlas query not available',
        planningStatus: 'n/a',
        props: { specificYield: SPECIFIC_YIELD_KWH_PER_KWP, resolution: '≈7 × 5 km sample, uniform' },
      });
    }
  }
  return features;
}

export const MAP_FEATURES: MapFeature[] = buildMapFeatures();
