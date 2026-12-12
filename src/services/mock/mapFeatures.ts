/**
 * Schematic map features derived from the canonical fixture. Every polygon
 * here is SYNTHETIC (canonical §2): no cadastral, masterplan or official
 * boundary is implied. Real context (park anchors) is labelled ESTIMATED.
 */
import type { CanonicalFixture } from '@/contracts/fixture';
import { fromLocalMetres, rectangleAround, ringAreaM2, type LonLat } from '@/domain/geometry/polygon';
import { DEMO_FACTORY_03_ANCHOR } from '@/domain/enterprise/factories';
import type { MapFeature } from '../contracts/ServiceAdapter';

const close = (ring: LonLat[]): LonLat[] => [...ring, ring[0]];

/** Local building axes (x east, z south) → lon/lat around a building origin. */
function localRect(origin: LonLat, x: number, z: number, w: number, d: number): LonLat[] {
  // z points south, so north offset = -z.
  return close(fromLocalMetres([[x, -z], [x + w, -z], [x + w, -(z + d)], [x, -(z + d)]], origin));
}

export function buildMapFeatures(fx: CanonicalFixture, includeRegional: boolean): MapFeature[] {
  const siteA = fx.sites.find((s) => s.id === 'SITE-A')!;
  const siteB = fx.sites.find((s) => s.id === 'SITE-B')!;
  const anchorA = siteA.location.value as LonLat;
  const anchorB = siteB.location.value as LonLat;
  const g = fx.geometry;
  const gf = fx.geometryFuture;

  // Building A centred on the (estimated) park anchor — schematic placement.
  const buildingA = rectangleAround(anchorA, g.building.width, g.building.depth);
  // Plot B 120 x 100 m centred on the community-reported marker.
  const plotW = gf.sitePlotRectXZ[2] - gf.sitePlotRectXZ[0];
  const plotD = gf.sitePlotRectXZ[3] - gf.sitePlotRectXZ[1];
  const plotB = rectangleAround(anchorB, plotW, plotD);
  // Proposed building B and neighbour use plot-local axes; plot NW corner = origin offset.
  const plotNW = fromLocalMetres([[-plotW / 2 - gf.sitePlotRectXZ[0], plotD / 2 + gf.sitePlotRectXZ[1]]], anchorB)[0];
  const buildingB = localRect(plotNW, 0, 0, gf.buildingWidthM, gf.buildingDepthM);
  const nb = gf.neighbourProposed;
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
      anchor: anchorA,
      areaM2: Math.round(ringAreaM2(buildingA)),
      heightM: g.building.height,
      sourceLabel: 'Synthetic 64 × 50 m footprint placed at estimated park centre — not the actual property',
      sourceDate: fx.asOf,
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
      anchor: anchorB,
      areaM2: Math.round(ringAreaM2(plotB)),
      heightM: null,
      sourceLabel: 'Synthetic 120 × 100 m plot — not the actual EBP9 plan or a cadastral parcel',
      sourceDate: fx.asOf,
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
      anchor: anchorB,
      areaM2: Math.round(ringAreaM2(buildingB)),
      heightM: gf.heightM,
      sourceLabel: 'Draft geometry GEOM-B (80 × 60 × 12 m), assumed',
      sourceDate: fx.asOf,
      planningStatus: 'Draft — stage PLANNING, commissioning 2029 (simulated)',
      props: { plannedUse: 'Precision components manufacturing', estHeightM: gf.heightM },
    },
    {
      id: 'FEAT-NEIGHBOUR-B',
      layer: 'proposed-developments',
      name: 'Proposed adjacent tall building (scenario)',
      siteId: 'SITE-B',
      mode: 'FUTURE',
      geometryStatus: 'SIMULATED',
      ring: neighbour,
      anchor: anchorB,
      areaM2: Math.round(ringAreaM2(neighbour)),
      heightM: nb.height,
      sourceLabel: 'Synthetic neighbour for shading-conflict scenario; no validated shading',
      sourceDate: fx.asOf,
      planningStatus: 'Hypothetical',
      props: { estHeightM: nb.height },
    },
    {
      // Synthetic demo record (FAC-03), not part of the frozen fixture. Exists
      // only to exercise enterprise filters; schematic location, no address.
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
      sourceDate: fx.asOf,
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

  // Solar resource: uniform assumed yield (no site-resolved dataset loaded).
  const yieldKwhPerKwp = 1350;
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
        props: { specificYield: yieldKwhPerKwp, resolution: '≈7 × 5 km sample, uniform' },
      });
    }
  }

  if (includeRegional) {
    const anchors: Record<string, LonLat> = { 'ZONE-KULAI': [103.6, 1.64], 'ZONE-SEDENAK': [103.45, 1.68] };
    const aggs = (fx.regionalAggregates as { zoneId: string; suppressed: boolean; assessed: number | null; feasible: number | null; synthetic: boolean }[]) ?? [];
    for (const a of aggs) {
      const anchor = anchors[a.zoneId];
      if (!anchor) continue;
      features.push({
        id: `AGG-${a.zoneId}`,
        layer: 'regional-aggregate',
        name: `${a.zoneId} aggregate (synthetic cohort)`,
        geometryStatus: 'SIMULATED',
        ring: rectangleAround(anchor, 3000, 3000),
        anchor,
        areaM2: null,
        heightM: null,
        sourceLabel: 'Aggregate-only synthetic demo cohort; not IRDA figures',
        planningStatus: 'n/a',
        props: { assessed: a.suppressed ? null : a.assessed, feasible: a.suppressed ? null : a.feasible },
      });
    }
  }
  return features;
}
