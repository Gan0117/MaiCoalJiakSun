/**
 * MapLibre custom layer: 3D vegetation for the whole view in the 3D
 * environment. Oil palms stand on OSM orchard/plantation polygons, trees on
 * OSM wood, park and grass, using Hi3D props. Rebuilt when the camera settles
 * (zoom ≥ SITE_MIN_ZOOM), over the whole view: full-detail models near the
 * centre, low-poly models and sparser planting further out.
 *
 * The polygons are real OSM data; individual tree positions are generated.
 */
import * as THREE from 'three';
import type { CustomLayerInterface, Map as MLMap, MapGeoJSONFeature, CustomRenderMethodInput } from 'maplibre-gl';
import type { LonLat } from '@/domain/geometry/polygon';
import { pointInRings, roadLamps, roadVehicles, scatterVegetation, streetTrees, vegetationKind, vergeGroves, type PropKind, type VegetationArea } from './scenery';
import { disposeObject, instancedProps, loadProps, propKey } from './sceneryProps';
import { CANONICAL_FACTORIES } from '@/domain/enterprise/factories';
import { BUILDING_KINDS, footprint, FootprintGrid, resolveOverlaps } from './footprints';

/** Factories that get the Hi3D buildings and facilities round them. Factory 02 is a planned
 *  greenfield site in plantation land, so its surroundings stay trees. */
const FEATURE_FACTORIES = CANONICAL_FACTORIES.filter((f) => f.id !== 'FAC-02');
import { buildingIndex, buildingPlacements, inFactoryView, landmarkPlacements, showcaseKinds, BUILDINGS_URL, decodeBuildings, inCoverage, type Building, type BuildingData } from './buildings';
import { neighbourhoodDetails, vegetationShadows } from './sceneDetails';
import { roadFurnitureDetails } from './industrialDetails';
import { signalPlacements, streetJunctions, streetNetwork, type ContextRoad } from './trafficContext';
import { junctionMarkings, neighbourhoodContext } from './urbanContext';
import { daylightEnvironment } from '@/lib/daylightEnv';
import { factoryLandscape } from './factoryLandscape';

/** Real footprints (Overture) loaded once per session. */
let buildingsPromise: Promise<{ data: BuildingData; list: Building[]; index: ReturnType<typeof buildingIndex> } | null> | null = null;
function loadBuildings() {
  if (!buildingsPromise) {
    buildingsPromise = fetch(BUILDINGS_URL)
      .then((r) => (r.ok ? (r.json() as Promise<BuildingData>) : null))
      .then((data) => {
        if (!data) {
          buildingsPromise = null;
          return null;
        }
        const list = decodeBuildings(data);
        return { data, list, index: buildingIndex(list) };
      })
      .catch(() => {
        buildingsPromise = null;
        return null;
      });
  }
  return buildingsPromise;
}
import { localToMercator, SITE_MIN_ZOOM, type SiteSpec } from './siteLayer';

export const ENV_LAYER_ID = 'ep-env-3d';
/** Full-detail models within this distance (m) of the view centre; low-poly beyond. */
const NEAR_M = 800;
/** High-detail models within this distance (m) of the view centre. */
const HI_M = 260;
/** 3D buildings only around the view (a moderate zoom-out), not the whole area. */
const BUILDING_RADIUS_M = 1800;
/** Within this distance some footprints use the newer, detailed Hi3D building models. */
const UPGRADE_M = 500;
let showcaseCache: { list: Building[]; key: unknown; map: ReturnType<typeof showcaseKinds> } | null = null;
/** Newer building types guaranteed next to each factory (computed once per building list). */
function showcase(list: Building[], key: unknown, skip: (b: Building) => boolean) {
  if (showcaseCache?.list !== list || showcaseCache.key !== key) showcaseCache = { list, key, map: showcaseKinds(list, FEATURE_FACTORIES.map((f) => f.anchor), skip) };
  return showcaseCache.map;
}
const MAX_NEAR_TREES = 7000;
const MAX_FAR_TREES = 25_000;
/** Scenery half-size (m): ~1.5 km close up, growing as the camera pulls back, up to the ~5 km area. */
const radiusFor = (zoom: number) => Math.min(6000, Math.max(1500, 1500 * 2 ** (15.5 - zoom)));

type Box = [number, number, number, number]; // west, south, east, north

function areasOf(features: MapGeoJSONFeature[], sourceLayer: string): VegetationArea[] {
  const out: VegetationArea[] = [];
  for (const f of features) {
    const kind = vegetationKind(sourceLayer, f.properties?.class, f.properties?.subclass);
    if (!kind) continue;
    const g = f.geometry;
    if (g.type === 'Polygon') out.push({ kind, rings: g.coordinates as LonLat[][] });
    else if (g.type === 'MultiPolygon') for (const poly of g.coordinates) out.push({ kind, rings: poly as LonLat[][] });
  }
  return out;
}

export class EnvLayer implements CustomLayerInterface {
  id = ENV_LAYER_ID;
  type = 'custom' as const;
  renderingMode = '3d' as const;
  private map: MLMap | null = null;
  private renderer: THREE.WebGLRenderer | null = null;
  private camera = new THREE.Camera();
  private scene = new THREE.Scene();
  private group = new THREE.Group();
  private transform = new THREE.Matrix4();
  private proj = new THREE.Matrix4();
  private enabled = true;
  private avoid: Box[] = [];
  private avoidKey = '';
  private landscapeSite: SiteSpec | null = null;
  private timer: ReturnType<typeof setTimeout> | null = null;
  private lastView = '';
  private version = 0;
  /** Trees currently drawn (for the UI/legend). */
  count = 0;
  onCount: ((n: number) => void) | null = null;
  /** True when the view centre is inside the real-footprint coverage (Hi3D buildings replace flat OSM extrusions). */
  onCoverage: ((covered: boolean) => void) | null = null;
  private covered = false;

  constructor() {
    this.scene.environment = daylightEnvironment();
    this.scene.environmentIntensity = 0.25;
    this.scene.add(new THREE.HemisphereLight('#ffffff', '#8a948c', 1.2));
    const sun = new THREE.DirectionalLight('#fffaf0', 1.65);
    sun.position.set(-60, 120, 90);
    this.scene.add(sun, this.group);
  }

  private schedule = () => {
    // Continuous orbit/source events must not postpone the first scene forever.
    if (this.timer) return;
    this.timer = setTimeout(() => {
      this.timer = null;
      void this.rebuild();
    }, 250);
  };

  private onMoveEnd = () => {
    if (!this.map) return;
    const center = this.map.getCenter();
    const view = `${center.lng.toFixed(6)}:${center.lat.toFixed(6)}:${this.map.getZoom().toFixed(2)}`;
    // Scenery is centred on the map, so changing bearing/pitch needs no rebuild.
    if (view === this.lastView) return;
    this.lastView = view;
    this.schedule();
  };

  onAdd(map: MLMap, gl: WebGLRenderingContext | WebGL2RenderingContext) {
    this.map = map;
    this.renderer = new THREE.WebGLRenderer({ canvas: map.getCanvas(), context: gl, antialias: true });
    this.renderer.autoClear = false;
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.0;
    map.on('moveend', this.onMoveEnd);
    map.on('sourcedata', this.onSource);
    this.schedule();
  }

  private onSource = (e: { sourceId?: string; isSourceLoaded?: boolean }) => {
    if (e.sourceId === 'osm3d' && e.isSourceLoaded) this.schedule();
  };

  onRemove() {
    if (this.timer) clearTimeout(this.timer);
    this.map?.off('moveend', this.onMoveEnd);
    this.map?.off('sourcedata', this.onSource);
    disposeObject(this.group);
    this.renderer?.dispose();
    this.renderer = null;
    this.map = null;
  }

  setEnabled(on: boolean) {
    if (this.enabled === on) return;
    this.enabled = on;
    this.map?.triggerRepaint();
    if (on) this.schedule();
  }

  /** Lon/lat boxes (factory yards) where no generated vegetation should stand. */
  setAvoid(boxes: Box[], sites: SiteSpec[] = []) {
    const landscape = sites.find((s) => s.id === 'FAC-01') ?? null;
    const key = `${boxes.map((b) => b.map((n) => n.toFixed(6)).join(',')).join('|')}::${landscape?.id ?? ''}:${landscape?.dressing ? 1 : 0}`;
    if (key === this.avoidKey) return;
    this.avoidKey = key;
    this.avoid = boxes;
    this.landscapeSite = landscape;
    this.schedule();
  }

  private clear() {
    this.scene.remove(this.group);
    disposeObject(this.group);
    this.group = new THREE.Group();
    this.scene.add(this.group);
    this.setCount(0);
  }

  private setCount(n: number) {
    if (n === this.count) return;
    this.count = n;
    this.onCount?.(n);
  }

  private async rebuild() {
    const map = this.map;
    const v = ++this.version;
    let ready = false;
    try {
      // The style can be swapped or the map removed while the debounce was pending.
      ready = !!map && !!map.style && !!map.getSource('osm3d');
    } catch {
      ready = false;
    }
    if (!map || !this.enabled || !ready || map.getZoom() < SITE_MIN_ZOOM) {
      if (map && map.getZoom() < SITE_MIN_ZOOM) this.clear();
      return;
    }
    const c = map.getCenter();
    const origin: LonLat = [c.lng, c.lat];
    const radius = radiusFor(map.getZoom());
    const box = (r: number) => {
      const dLat = r / 110_574;
      const dLon = r / (111_320 * Math.cos((c.lat * Math.PI) / 180));
      return { west: c.lng - dLon, east: c.lng + dLon, south: c.lat - dLat, north: c.lat + dLat };
    };
    const win = box(radius);
    const near = box(NEAR_M * 1.2);
    const inNear = (p: LonLat) => p[0] >= near.west && p[0] <= near.east && p[1] >= near.south && p[1] <= near.north;
    let areas: VegetationArea[] = [];
    try {
      const query = (sourceLayer: string) => map.querySourceFeatures('osm3d', { sourceLayer }) as unknown as MapGeoJSONFeature[];
      areas = [...areasOf(query('landcover'), 'landcover'), ...areasOf(query('park'), 'park')];
    } catch {
      return;
    }
    const avoidBoxes = this.avoid;
    // Not inside factory yards, and not inside OSM buildings (indexed by ~55m spatial cells).
    const buildings: LonLat[][][] = [];
    const bldCells = new Map<string, number[]>();
    const BLD_CELL = 0.0005;
    try {
      for (const f of map.querySourceFeatures('osm3d', { sourceLayer: 'building' })) {
        const polys = f.geometry.type === 'Polygon'
          ? [f.geometry.coordinates as LonLat[][]]
          : f.geometry.type === 'MultiPolygon'
            ? (f.geometry.coordinates as LonLat[][][])
            : [];
        for (const rings of polys) {
          const idx = buildings.length;
          buildings.push(rings);
          let minLon = Infinity, minLat = Infinity, maxLon = -Infinity, maxLat = -Infinity;
          for (const ring of rings) {
            for (const [lon, lat] of ring) {
              if (lon < minLon) minLon = lon;
              if (lon > maxLon) maxLon = lon;
              if (lat < minLat) minLat = lat;
              if (lat > maxLat) maxLat = lat;
            }
          }
          for (let cx = Math.floor(minLon / BLD_CELL); cx <= Math.floor(maxLon / BLD_CELL); cx++) {
            for (let cy = Math.floor(minLat / BLD_CELL); cy <= Math.floor(maxLat / BLD_CELL); cy++) {
              const k = `${cx}:${cy}`;
              const bucket = bldCells.get(k);
              if (bucket) bucket.push(idx);
              else bldCells.set(k, [idx]);
            }
          }
        }
      }
    } catch {
      /* no building layer */
    }
    const inFactoryYard = (p: LonLat) => avoidBoxes.some(([w, s, e, n]) => p[0] >= w && p[0] <= e && p[1] >= s && p[1] <= n);
    const inOsmBuilding = (p: LonLat) => {
      const bucket = bldCells.get(`${Math.floor(p[0] / BLD_CELL)}:${Math.floor(p[1] / BLD_CELL)}`);
      if (!bucket) return false;
      for (let i = 0; i < bucket.length; i++) {
        if (pointInRings(p, buildings[bucket[i]])) return true;
      }
      return false;
    };
    const avoidBase = (p: LonLat) => inFactoryYard(p) || inOsmBuilding(p);
    const roads: ContextRoad[] = [];
    try {
      for (const f of map.querySourceFeatures('osm3d', { sourceLayer: 'transportation' })) {
        const cls = String(f.properties?.class ?? '');
        if (f.properties?.brunnel === 'tunnel') continue;
        const bridge = f.properties?.brunnel === 'bridge';
        if (f.geometry.type === 'LineString') roads.push({ cls, line: f.geometry.coordinates as LonLat[], bridge });
        else if (f.geometry.type === 'MultiLineString') for (const l of f.geometry.coordinates) roads.push({ cls, line: l as LonLat[], bridge });
      }
    } catch {
      /* no roads */
    }
    // Generate widely, then keep the trees nearest the view centre (the cap must not fill from far away).
    const bld = await loadBuildings();
    if (v !== this.version || !this.map) return;
    const covered = !!bld && inCoverage(bld.data, origin);
    if (covered !== this.covered) {
      this.covered = covered;
      this.onCoverage?.(covered);
    }
    const inBuilding = (p: LonLat) => !!bld && bld.index.contains(p, 1.5);
    const avoid = (p: LonLat) => avoidBase(p) || inBuilding(p);
    const network = streetNetwork(roads, origin);
    const avoidTrees = (p: LonLat) => avoid(p) || network.contains(p, 0.9);
    const d2 = (p: { x: number; z: number }) => p.x * p.x + p.z * p.z;
    const byDist = (p: { x: number; z: number }, q: { x: number; z: number }) => d2(p) - d2(q);
    // Close: full density, full detail. Far: sparser planting with low-poly models.
    const nearTrees = [...scatterVegetation(areas, near, origin, { max: 60_000, avoid: avoidTrees }), ...streetTrees(roads, near, origin, { max: 8000, avoid: avoidTrees }), ...vergeGroves(roads, near, origin, avoidTrees)].sort(byDist).slice(0, MAX_NEAR_TREES);
    const sparse = Math.max(1.5, radius / 3000);
    const farTrees = [...scatterVegetation(areas, win, origin, { max: 100_000, spacingScale: sparse, avoid: (p) => inNear(p) || avoidTrees(p) }), ...streetTrees(roads, win, origin, { max: 15_000, spacingM: 18 * sparse, avoid: (p) => inNear(p) || avoidTrees(p) })]
      .sort(byDist)
      .slice(0, MAX_FAR_TREES)
      .map((p) => ({ ...p, kind: p.kind === 'canopyTree' ? 'rainTree' as const : p.kind, lod: true }));
    let detailedCanopies = 0;
    let standardCanopies = 0;
    const placements = [...nearTrees.map((p) => {
      if (p.kind === 'canopyTree' && standardCanopies++ >= 160) p.kind = 'rainTree';
      const close = p.kind === 'canopyTree'
        ? d2(p) < 180 ** 2 && detailedCanopies++ < 64
        : d2(p) < HI_M * HI_M;
      return close ? { ...p, hi: true } : p;
    }), ...farTrees];
    // The real road network takes priority over approximate building bounding boxes for traffic.
    const vehicles = roadVehicles(roads.filter((r) => !r.bridge), win, origin, { avoid: inFactoryYard, gapM: 34, max: 12_000 }).sort(byDist).slice(0, 900);
    placements.push(...vehicles);
    // Real footprints as Hi3D buildings (not inside the factories' own yards).
    if (bld) {
      // A building is dropped if any part of its footprint (half-diagonal around its centre) reaches a yard.
      const inYard = (p: LonLat, b: Building) => {
        const r = Math.hypot(b.length, b.width) / 2 + 2;
        const dLat = r / 110_574;
        const dLon = r / (111_320 * Math.cos((p[1] * Math.PI) / 180));
        return avoidBoxes.some(([w, s2, e, n]) => p[0] >= w - dLon && p[0] <= e + dLon && p[1] >= s2 - dLat && p[1] <= n + dLat);
      };
      // Every real footprint in range: full detail close, low-poly beyond.
      for (const p of buildingPlacements(bld.list, origin, { radiusM: Math.min(radius * 1.2, BUILDING_RADIUS_M), max: 40_000, avoid: inYard, upgradeRadiusM: UPGRADE_M, forced: showcase(bld.list, avoidBoxes, (b) => inYard([b.lon, b.lat], b)) })) placements.push(d2(p) > NEAR_M * NEAR_M ? { ...p, lod: true } : d2(p) < HI_M * HI_M ? { ...p, hi: true } : p);
      const lonLat = (x: number, z: number): LonLat => [origin[0] + x / (111_320 * Math.cos(origin[1] * Math.PI / 180)), origin[1] - z / 110_574];
      // Each factory's own compact substation and wastewater plant, on open ground in its first view.
      // Placed like real ones: on a plot fronting a road and parallel to it, never on another
      // building, the wastewater plant away from homes and the factory unit among industry.
      const kept = new FootprintGrid();
      for (const q of placements) if (q.size && BUILDING_KINDS.has(q.kind)) kept.add(footprint(q, 1.5));
      const homes = placements.filter((q) => q.kind === 'bHouse' || q.kind === 'bTerrace' || q.kind === 'bShophouse' || q.kind === 'bDormitory');
      const homeWithin = (x: number, z: number, m: number) => homes.some((q) => Math.hypot(q.x - x, q.z - z) < m);
      const CLEAR_OF_HOMES_M: Partial<Record<PropKind, number>> = { sewagePlant: 35, bFactory: 22, substation: 12 };
      for (const f of FEATURE_FACTORIES) {
        const fx = (f.anchor[0] - origin[0]) * 111_320 * Math.cos(origin[1] * Math.PI / 180), fz = (origin[1] - f.anchor[1]) * 110_574;
        if (fx * fx + fz * fz > BUILDING_RADIUS_M ** 2) continue;
        const seen = (kind: string) => placements.some((q) => q.kind === kind && inFactoryView(q.x - fx, fz - q.z) && Math.hypot(q.x - fx, q.z - fz) < 230);
        const facilities: [PropKind, [number, number, number]][] = [['substation', [16, 6, 13]], ['sewagePlant', [24, 4, 18]]];
        // No real long building in view to show as a dormitory or factory unit: build one on a free plot.
        if (!seen('bDormitory')) facilities.push(['bDormitory', [26, 14, 10]]);
        if (!seen('bFactory')) facilities.push(['bFactory', [30, 9, 20]]);
        // Larger pieces first, so the small facilities fill the gaps left.
        facilities.sort((p, q) => q[1][0] * q[1][2] - p[1][0] * p[1][2]);
        for (const [kind, size] of facilities) {
          // Nearest suitable plot in the factory's first view, on any side of it: first one fronting
          // a road, else one reached by a short driveway, else (no street near the open land) an
          // on-site plot beside the factory. Always laid out parallel to the nearest street.
          // If nothing fits, try again a little closer to homes (each factory still gets every facility).
          placing: for (const relax of [1, 0.4]) for (const frontage of [16, 45, 250]) for (let k = 0; k < 1200; k++) {
            const ang = k * 2.39996, r = 58 + Math.sqrt(k) * 5.5; // clear of the factory model, which hides what is just behind it
            const x = fx + Math.cos(ang) * r, z = fz + Math.sin(ang) * r;
            if (!inFactoryView(x - fx, fz - z) || inFactoryYard(lonLat(x, z))) continue;
            // Road frontage: the long side faces a street a few metres away.
            const road = network.nearest(x, z, size[2] / 2 + frontage);
            if (!road || road.cls === 'motorway' || road.gap < size[2] / 2 + 2.5) continue;
            if (frontage > 45 && Math.hypot(x - fx, z - fz) > 110) continue; // on-site: keep it by the factory
            const rot = Math.atan2(-road.dz, road.dx);
            const spot = { x, z, rot, size };
            const corners = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([a, b]) => [x + Math.cos(rot) * a * size[0] / 2 + Math.sin(rot) * b * size[2] / 2, z - Math.sin(rot) * a * size[0] / 2 + Math.cos(rot) * b * size[2] / 2]);
            if (corners.some(([cx, cz]) => network.at(cx, cz, 1) || inFactoryYard(lonLat(cx, cz)))) continue;
            if (kept.hits(footprint(spot, 1.5))) continue;
            const clear = CLEAR_OF_HOMES_M[kind];
            if (clear && homeWithin(x, z, clear * relax + Math.hypot(size[0], size[2]) / 2)) continue;
            placements.push({ kind, x, z, rot, scale: 1, size: [...size], hi: true });
            kept.add(footprint(spot, 6)); // a little yard round each one
            if (kind === 'bDormitory') homes.push(placements[placements.length - 1]);
            break placing;
          }
        }
      }
      placements.push(...landmarkPlacements(origin, Math.min(radius * 1.2, BUILDING_RADIUS_M)).map((p) => ({ ...p, hi: true })));
    }
    const lonLat = (x: number, z: number): LonLat => [origin[0] + x / (111_320 * Math.cos(origin[1] * Math.PI / 180)), origin[1] - z / 110_574];
    const junctions = streetJunctions(roads, origin, 750, network).filter((j) => !inFactoryYard(lonLat(j.x, j.z)));
    placements.push(...signalPlacements(junctions, (x, z) => inFactoryYard(lonLat(x, z)) || network.at(x, z, 0.3)));
    const context = neighbourhoodContext(placements, (x, z, margin) => !network.at(x, z, margin) && !avoidBase(lonLat(x, z)) && !(bld?.index.contains(lonLat(x, z), 0.1)));
    placements.push(...context.props);
    const site = this.landscapeSite;
    if (site?.dressing) {
      const x = (site.origin[0] - origin[0]) * 111_320 * Math.cos(origin[1] * Math.PI / 180), z = (origin[1] - site.origin[1]) * 110_574;
      if (x * x + z * z < 1500 ** 2) {
        const [x0, z0, x1, z1] = site.dressing.yard.rect;
        const landscape = factoryLandscape({ x0: x + x0, z0: z + z0, x1: x + x1, z1: z + z1 }, (px, pz, margin) => {
          const point = lonLat(px, pz);
          return !network.at(px, pz, margin) && !avoidBase(point) && !(bld?.index.contains(point, margin));
        });
        context.ground.add(landscape.group);
        placements.push(...landscape.props);
      }
    }
    for (const p of placements) if (p.kind === 'cityCar' && d2(p) > 400 ** 2) p.kind = 'car';
    // No building inside another, and nothing growing or parked inside a new building.
    const resolved = resolveOverlaps(placements);
    placements.length = 0;
    placements.push(...resolved);
    const props = await loadProps(placements.map(propKey));
    if (v !== this.version || !this.map) { disposeObject(context.ground); return; }
    this.scene.remove(this.group);
    disposeObject(this.group);
    this.group = instancedProps(placements, props);
    this.group.add(neighbourhoodDetails(placements));
    this.group.add(vegetationShadows(placements));
    this.group.add(roadFurnitureDetails(roadLamps(roads, origin, avoid)));
    this.group.add(context.ground, junctionMarkings(junctions));
    this.scene.add(this.group);
    this.transform = localToMercator(origin);
    this.setCount(placements.length);
    this.map.triggerRepaint();
  }

  render(_gl: WebGLRenderingContext | WebGL2RenderingContext, { defaultProjectionData: { mainMatrix: matrix } }: CustomRenderMethodInput) {
    const r = this.renderer;
    const map = this.map;
    if (!r || !map || !this.enabled || map.getZoom() < SITE_MIN_ZOOM || !this.count) return;
    this.proj.fromArray(matrix as ArrayLike<number>);
    this.camera.projectionMatrix.multiplyMatrices(this.proj, this.transform);
    r.resetState();
    r.render(this.scene, this.camera);
  }
}
