/**
 * Builds the 3D environment map's per-factory sites: model placement, roof
 * geometry, panel layout, modelled solar access and design KPIs.
 *
 * Panels: Factory 01 shows the Studio's current draft when one exists,
 * otherwise the canonical fixture proposal; Factory 02 shows its canonical
 * GEOM-B proposal. Factory 03 has a model only (no engineering geometry).
 */
import { useMemo } from 'react';
import type { Factory } from '@/domain/enterprise/factories';
import { toLocalMetres, type LonLat } from '@/domain/geometry/polygon';
import type { Rect } from '@/features/studio/layout';
import { useAsync } from '@/hooks/useAsync';
import { services } from '@/services';
import type { MapFeature, SiteGeometry } from '@/services/contracts/ServiceAdapter';
import { shellForFactory } from '@/features/enterprise/factoryShells';
import { FACTORY_A_SHELL } from '@/features/studio/shell';
import { canonicalLayout } from '@/features/studio/layout';
import { useStudio } from '@/features/studio/studioStore';
import { toSceneModel, type SceneModel } from './buildingModel';
import { accessUnder, designKpis, dimensionLines, panelRects, solarAccessGrid, type AccessGrid, type DesignKpis } from './siteDesign';
import type { SiteSpec } from './siteLayer';
import { siteDressing } from './scenery';

export interface SiteDesign {
  factoryId: string;
  featureId: string;
  model: SceneModel | null;
  geo: SiteGeometry | null;
  grid: AccessGrid | null;
  /** Mean modelled solar access under the panels (0..1). */
  access: number | null;
  kpis: DesignKpis | null;
  panelSource: string | null;
  spec: SiteSpec;
}

/** North-west corner of an axis-aligned footprint ring. */
function nwCorner(ring: LonLat[]): LonLat {
  return [Math.min(...ring.map((p) => p[0])), Math.max(...ring.map((p) => p[1]))];
}

export function useSiteDesign(factories: Factory[], features: MapFeature[], selectedId: string | null): SiteDesign[] {
  const geoA = useAsync(() => services.getSiteGeometry('SITE-A'), []);
  const geoB = useAsync(() => services.getSiteGeometry('SITE-B'), []);
  const studioProject = useStudio((s) => s.projectId);
  const studioLayout = useStudio((s) => s.layout);
  const studioRevision = useStudio((s) => s.revision);
  const studioPathway = useStudio((s) => s.pathway);
  const studio = { projectId: studioProject, layout: studioLayout, revision: studioRevision, pathway: studioPathway };

  const models = useMemo(() => {
    const out = new Map<string, { geo: SiteGeometry; model: SceneModel; grid: AccessGrid }>();
    for (const [siteId, g] of [['SITE-A', geoA.data], ['SITE-B', geoB.data]] as const) {
      if (!g) continue;
      const model = toSceneModel(g);
      out.set(siteId, { geo: g, model, grid: solarAccessGrid(model, g.resource.latitude, 1) });
    }
    return out;
  }, [geoA.data, geoB.data]);

  return useMemo(() => {
    const list: SiteDesign[] = [];
    for (const fac of factories) {
      const featureId = fac.featureIds.find((id) => features.some((f) => f.id === id && (f.layer === 'existing-buildings' || f.layer === 'proposed-developments')));
      const feature = features.find((f) => f.id === featureId);
      if (!feature || !featureId) continue;
      const origin = nwCorner(feature.ring);
      const dimmed = !!selectedId && selectedId !== fac.id;
      const m = fac.siteId ? models.get(fac.siteId) : undefined;
      const isA = fac.id === 'FAC-01';
      const shell = shellForFactory(fac.id);

      let panels: ReturnType<typeof panelRects> = [];
      let panelSource: string | null = null;
      if (m) {
        const draft = isA && studio.projectId === fac.projectId && studio.layout;
        const layout = draft ? studio.layout! : canonicalLayout(m.model);
        panels = panelRects(m.model, layout);
        panelSource = draft
          ? `Studio draft · ${studio.pathway?.id ?? 'edited'} · revision ${studio.revision}`
          : `Canonical fixture proposal (${m.geo.kind === 'FUTURE' ? 'GEOM-B' : 'GEOM-A'})`;
      }
      const access = m ? accessUnder(m.grid, panels) : null;
      const kpis = m ? designKpis(panels.length, m.geo.moduleW, m.geo.resource, access ?? 1) : null;

      // Illustrative yard: the factory's plot when one exists, else a margin around the building.
      const plot = features.find((f) => fac.featureIds.includes(f.id) && f.layer === 'development-plots');
      let yard: Rect | undefined;
      if (plot) {
        const pts = toLocalMetres(plot.ring, origin);
        yard = [Math.min(...pts.map((p) => p[0])), Math.min(...pts.map((p) => -p[1])), Math.max(...pts.map((p) => p[0])), Math.max(...pts.map((p) => -p[1]))];
      }
      const w = m?.model.width ?? shell?.lengthM ?? 0;
      const dpt = m?.model.depth ?? shell?.widthM ?? 0;
      const nb = m?.model.neighbour;
      const dressing = w && dpt ? siteDressing(w, dpt, { yard, margin: w > 70 ? 20 : 16, avoid: nb ? [[nb.origin[0], nb.origin[2], nb.origin[0] + nb.width, nb.origin[2] + nb.depth]] : [], seed: fac.id.length + w }) : null;

      const spec: SiteSpec = {
        id: fac.id,
        origin,
        width: m?.model.width ?? shell?.lengthM ?? 0,
        depth: m?.model.depth ?? shell?.widthM ?? 0,
        height: m?.model.height ?? shell?.heightM ?? 9,
        modelUrl: isA ? FACTORY_A_SHELL.url : (shell?.url ?? null),
        modelOffset: isA ? [0, 0] : [(shell?.lengthM ?? 0) / 2, (shell?.widthM ?? 0) / 2],
        roofCap: isA ? { cutHeight: FACTORY_A_SHELL.cutHeightM, annex: FACTORY_A_SHELL.annexRect } : null,
        design:
          m && (!selectedId || !dimmed)
            ? {
                roofRect: m.model.roofRect,
                roofY: m.model.roofY,
                grid: m.grid,
                panels,
                obstacles: m.model.obstacles,
                dimensions: dimensionLines(m.model),
                neighbour: m.model.neighbour
                  ? {
                      x0: m.model.neighbour.origin[0],
                      z0: m.model.neighbour.origin[2],
                      x1: m.model.neighbour.origin[0] + m.model.neighbour.width,
                      z1: m.model.neighbour.origin[2] + m.model.neighbour.depth,
                      height: m.model.neighbour.height,
                    }
                  : null,
              }
            : null,
        dressing,
        dimmed,
      };
      // Factory A's cut mesh always needs its roof deck, even without a design overlay.
      if (isA && m && !spec.design) spec.design = { roofRect: m.model.roofRect, roofY: m.model.roofY, grid: null, panels: [], obstacles: m.model.obstacles, dimensions: [], neighbour: null };
      list.push({ factoryId: fac.id, featureId, model: m?.model ?? null, geo: m?.geo ?? null, grid: m?.grid ?? null, access, kpis, panelSource, spec });
    }
    return list;
  }, [factories, features, selectedId, models, studioProject, studioLayout, studioRevision, studioPathway]);
}
