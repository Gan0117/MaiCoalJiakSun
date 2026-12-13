/**
 * MapLibre map (FR-004/005/006/007). Pan/zoom/rotate/pitch, switchable
 * basemap styles, layer toggles, click selection, polygon drawing, factory
 * emphasis and fit-to-bounds. Calls onUnavailable when the network style or
 * WebGL fails so the page can switch to the schematic map (FR-008).
 * Lazy-loaded with the Explore route (NFR-010).
 */
import { useEffect, useRef } from 'react';
import { Minus, Plus } from 'lucide-react';
import maplibregl, { type GeoJSONSource, type Map as MLMap, type MapLayerMouseEvent } from 'maplibre-gl';
import 'maplibre-gl/dist/maplibre-gl.css';
import type { LonLat } from '@/domain/geometry/polygon';
import type { MapFeature } from '@/services/contracts/ServiceAdapter';
import type { DrawnSite, LayerId, MapCamera, MapStyleId } from '@/stores/gis';
import { basemap, MAP_COLORS, OSM_BUILDINGS_TILEJSON, STYLE_TIMEOUT_MS } from './mapStyle';
import { addGroundTextures } from './groundTextures';
import { SITE_LAYER_ID, SITE_MIN_ZOOM, SiteLayer, type SiteLayerOptions, type SiteSpec } from './siteLayer';
import { ENV_LAYER_ID, EnvLayer } from './envLayer';
import { fromLocalMetres } from '@/domain/geometry/polygon';
import { prefersReducedMotion } from '@/lib/webgl';

const DEFAULT_SITE_OPTIONS: SiteLayerOptions = { models: true, solarAccess: false, panels: true, dimensions: true, scenery: true };

/** Camera commands from the on-map view controls. */
export type CameraCommand = { kind: 'top' | 'tilt' | 'north' } | { kind: 'rotate'; deg: number } | { kind: 'orbit'; on: boolean };

export interface FlyTarget {
  center: LonLat;
  zoom: number;
  pitch?: number;
  bearing?: number;
  /** When set, fit these bounds instead of center/zoom. */
  bounds?: [LonLat, LonLat];
  /** Screen padding (px) so the target lands in the visible gap between panels. */
  padding?: { top: number; bottom: number; left: number; right: number };
  nonce: number;
}

/** A factory marker on the enterprise map. */
export interface FactoryMarker {
  id: string;
  code: string;
  subtitle: string;
  anchor: LonLat;
  /** selected: the focused factory; normal: visible; dimmed: another factory is focused; hidden: filtered out. */
  emphasis: 'selected' | 'normal' | 'dimmed' | 'hidden';
}

/** Emphasis per map feature: 2 focused, 1 normal, 0 subdued, -1 filtered out. */
export type FeatureEmphasis = Record<string, 2 | 1 | 0 | -1>;

export interface MapViewProps {
  center: LonLat;
  zoom: number;
  initialCamera?: MapCamera | null;
  mapStyle: MapStyleId;
  features: MapFeature[];
  drawnSites: DrawnSite[];
  layers: Record<LayerId, boolean>;
  selectedId: string | null;
  multiIds: string[];
  emphasis: FeatureEmphasis;
  drawing: boolean;
  draftRing: LonLat[];
  flyTo: FlyTarget | null;
  factoryMarkers: FactoryMarker[];
  onFeatureClick: (id: string | null) => void;
  onFactoryClick: (id: string) => void;
  onMapClick: (lngLat: LonLat) => void;
  onMapDoubleClick: () => void;
  onCamera: (c: MapCamera) => void;
  onUnavailable: (reason: string) => void;
  /** 3D environment: factory models and roof design overlays. */
  sites?: SiteSpec[];
  siteOptions?: SiteLayerOptions;
  /** Map features whose flat extrusion is replaced by a 3D model. */
  modelFeatureIds?: string[];
  onZoom?: (zoom: number) => void;
  /** Factory callouts to hide (e.g. at roof zoom, where the 3D model identifies the factory). */
  hideMarkerIds?: string[];
  cameraCommand?: (CameraCommand & { nonce: number }) | null;
  /** Camera may not leave this box (3D environment: the enterprise's factories). */
  maxBounds?: [LonLat, LonLat] | null;
  /** Orbit stopped (user took the camera, or turned it off). */
  onOrbitChange?: (on: boolean) => void;
  /** Number of generated 3D trees in view (environment layer). */
  onSceneryCount?: (n: number) => void;
}

const FEATURE_LAYERS = ['ep-fill', 'ep-extrude', 'drawn-fill'];
const ROAD_RE = /road|street|highway|motorway|trunk|primary|secondary|tertiary|bridge|tunnel|transportation|path|rail/i;
const BOUNDARY_RE = /boundary|admin/i;
const BUILDING_RE = /building/i;

function toFC(features: MapFeature[], drawn: DrawnSite[], emphasis: FeatureEmphasis) {
  return {
    type: 'FeatureCollection' as const,
    features: [
      ...features.map((f) => ({
        type: 'Feature' as const,
        id: f.id,
        properties: { id: f.id, layer: f.layer, status: f.geometryStatus, height: f.heightM ?? 0, name: f.name, emph: emphasis[f.id] ?? 1 },
        geometry: { type: 'Polygon' as const, coordinates: [f.ring] },
      })),
      ...drawn.map((d) => ({
        type: 'Feature' as const,
        id: d.id,
        properties: { id: d.id, layer: 'drawn', status: 'USER', height: 0, name: d.label, emph: 1 },
        geometry: { type: 'Polygon' as const, coordinates: [d.ring] },
      })),
    ],
  };
}

export default function MapView(props: MapViewProps) {
  const container = useRef<HTMLDivElement>(null);
  const mapRef = useRef<MLMap | null>(null);
  const loaded = useRef(false);
  const styleId = useRef<MapStyleId>(props.mapStyle);
  const markers = useRef<maplibregl.Marker[]>([]);
  const siteLayer = useRef<SiteLayer | null>(null);
  const envLayer = useRef<EnvLayer | null>(null);
  const orbit = useRef<number | null>(null);
  /** View centre inside real-footprint coverage: Hi3D buildings replace the flat OSM extrusions. */
  const covered = useRef(false);
  const latest = useRef(props);
  latest.current = props;

  // ── init ────────────────────────────────────────────────────────────────
  useEffect(() => {
    if (!container.current) return;
    const cam = props.initialCamera;
    const b = basemap(props.mapStyle);
    let map: MLMap;
    try {
      map = new maplibregl.Map({
        container: container.current,
        style: b.url!,
        center: cam?.center ?? props.center,
        zoom: cam?.zoom ?? props.zoom,
        pitch: cam?.pitch ?? (b.threeD ? 50 : 0),
        bearing: cam?.bearing ?? (b.threeD ? -20 : 0),
        maxPitch: 70,
        attributionControl: false,
        doubleClickZoom: false,
      });
    } catch (e) {
      props.onUnavailable(e instanceof Error ? `WebGL unavailable: ${e.message}` : 'WebGL unavailable');
      return;
    }
    mapRef.current = map;
    if (import.meta.env.DEV) (window as unknown as { __epMap?: MLMap }).__epMap = map;
    map.addControl(new maplibregl.ScaleControl({ unit: 'metric' }), 'bottom-left');

    const timeout = window.setTimeout(() => {
      if (!loaded.current) latest.current.onUnavailable('Map style did not load in time (network unavailable).');
    }, STYLE_TIMEOUT_MS);

    map.on('error', (e) => {
      const msg = (e as { error?: Error }).error?.message ?? 'Map error';
      // Before load: basemap failure → fallback. After load: tolerate tile errors.
      if (!loaded.current && !/openfreemap/i.test(msg)) latest.current.onUnavailable(msg);
    });

    // Fires on first load and after every setStyle(): overlays are re-added
    // on top of the new basemap, so selection and layers survive.
    map.on('style.load', () => {
      loaded.current = true;
      window.clearTimeout(timeout);
      addOverlays(map);
      applyBasemapTweaks(map);
      syncAll(map);
    });

    map.on('zoomend', () => latest.current.onZoom?.(map.getZoom()));
    map.on('moveend', () => {
      const c = map.getCenter();
      latest.current.onCamera({ center: [c.lng, c.lat], zoom: map.getZoom(), pitch: map.getPitch(), bearing: map.getBearing() });
    });

    const onClick = (e: MapLayerMouseEvent | maplibregl.MapMouseEvent) => {
      const p = latest.current;
      if (p.drawing) {
        p.onMapClick([e.lngLat.lng, e.lngLat.lat]);
        return;
      }
      const hits = map.queryRenderedFeatures(e.point, { layers: FEATURE_LAYERS.filter((l) => map.getLayer(l)) });
      // Prefer the most specific (smallest) feature under the cursor; ignore filtered-out factories.
      const ids = hits.map((h) => String(h.properties?.id)).filter((id) => (p.emphasis[id] ?? 1) >= 0);
      const rank = (id: string) => {
        const f = p.features.find((x) => x.id === id);
        return f?.areaM2 ?? (f ? Number.MAX_SAFE_INTEGER : 0);
      };
      ids.sort((a, b) => rank(a) - rank(b));
      p.onFeatureClick(ids[0] ?? null);
    };
    map.on('click', onClick);
    map.on('dblclick', (e) => {
      if (latest.current.drawing) {
        e.preventDefault();
        latest.current.onMapDoubleClick();
      }
    });
    let hoverRaf: number | null = null;
    let lastMousePt: maplibregl.Point | null = null;
    map.on('mousemove', (e) => {
      if (latest.current.drawing) {
        map.getCanvas().style.cursor = 'crosshair';
        return;
      }
      lastMousePt = e.point;
      if (hoverRaf != null) return;
      hoverRaf = requestAnimationFrame(() => {
        hoverRaf = null;
        if (!lastMousePt || latest.current.drawing || !mapRef.current) return;
        const hits = map.queryRenderedFeatures(lastMousePt, { layers: FEATURE_LAYERS.filter((l) => map.getLayer(l)) });
        map.getCanvas().style.cursor = hits.length ? 'pointer' : '';
      });
    });

    return () => {
      window.clearTimeout(timeout);
      if (hoverRaf != null) cancelAnimationFrame(hoverRaf);
      markers.current.forEach((m) => m.remove());
      map.remove();
      mapRef.current = null;
      loaded.current = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  function addOverlays(map: MLMap) {
    if (map.getSource('ep')) return;
    const day = styleId.current === '3d';
    try {
      map.addSource('osm3d', { type: 'vector', url: OSM_BUILDINGS_TILEJSON });
      if (day) {
        addGroundTextures(map);
        // Ground coloured by real OSM land use, in typical aerial tones for Johor (concrete yards,
        // housing, red laterite on construction sites). Colours are illustrative, not imagery.
        map.addLayer({
          id: 'osm-landuse',
          type: 'fill',
          source: 'osm3d',
          'source-layer': 'landuse',
          paint: {
            'fill-pattern': ['match', ['get', 'class'], ['industrial', 'commercial', 'retail', 'railway'], 'g-concrete', ['residential', 'suburb', 'neighbourhood', 'school', 'hospital'], 'g-housing', ['construction', 'brownfield', 'quarry', 'landfill'], 'g-laterite', 'cemetery', 'g-grass', 'g-scrub'],
          },
        });
        // Real OSM vegetation (OpenMapTiles landcover/park) as green ground in the 3D environment.
        map.addLayer({
          id: 'osm-green',
          type: 'fill',
          source: 'osm3d',
          'source-layer': 'landcover',
          filter: ['in', ['get', 'class'], ['literal', ['wood', 'grass', 'farmland', 'wetland']]],
          paint: { 'fill-pattern': ['match', ['get', 'subclass'], ['orchard', 'plantation', 'vineyard'], 'g-plantation', ['match', ['get', 'class'], ['wood', 'wetland'], 'g-forest', 'farmland', 'g-farm', 'g-grass']] },
        });
        map.addLayer({ id: 'osm-park', type: 'fill', source: 'osm3d', 'source-layer': 'park', paint: { 'fill-pattern': 'g-grass' } });
      }
      if (day) {
        // Real OSM road network drawn at true width (metres → pixels per zoom), with kerbs and lane markings.
        const W: maplibregl.ExpressionSpecification = ['match', ['get', 'class'], 'motorway', 22, 'trunk', 18, 'primary', 14, 'secondary', 11, 'tertiary', 9, 'minor', 7, 'service', 5, 0];
        // 512 px tiles: 1 m ≈ 2^z / 78271 / cos(lat) px; lat ≈ 1.6° so cos ≈ 1.
        const px = (k: number): maplibregl.ExpressionSpecification => ['interpolate', ['exponential', 2], ['zoom'], 12, ['*', W, k * 4096 / 78271], 20, ['*', W, k * 1048576 / 78271]];
        const roadFilter: maplibregl.FilterSpecification = ['all', ['in', ['get', 'class'], ['literal', ['motorway', 'trunk', 'primary', 'secondary', 'tertiary', 'minor', 'service']]], ['!=', ['get', 'brunnel'], 'tunnel']];
        map.addLayer({
          id: 'osm-road-walkway', type: 'line', source: 'osm3d', 'source-layer': 'transportation', minzoom: 15,
          filter: ['all', roadFilter, ['in', ['get', 'class'], ['literal', ['secondary', 'tertiary', 'minor', 'service']]], ['!=', ['get', 'brunnel'], 'bridge']],
          layout: { 'line-cap': 'round', 'line-join': 'round' },
          paint: { 'line-color': '#c6c5b9', 'line-width': px(1.42) },
        });
        map.addLayer({ id: 'osm-road-kerb', type: 'line', source: 'osm3d', 'source-layer': 'transportation', minzoom: 13, filter: roadFilter, layout: { 'line-cap': 'round', 'line-join': 'round' }, paint: { 'line-color': '#b8bcb6', 'line-width': px(1.18) } });
        map.addLayer({ id: 'osm-road', type: 'line', source: 'osm3d', 'source-layer': 'transportation', minzoom: 13, filter: roadFilter, layout: { 'line-cap': 'round', 'line-join': 'round' }, paint: { 'line-color': '#5f6469', 'line-pattern': 'g-asphalt', 'line-width': px(1) } });
        // Fine edge lines follow the actual road geometry and scale in metres with zoom.
        for (const side of [-1, 1]) map.addLayer({
          id: `osm-road-edge-${side}`, type: 'line', source: 'osm3d', 'source-layer': 'transportation', minzoom: 16,
          filter: ['all', roadFilter, ['in', ['get', 'class'], ['literal', ['motorway', 'trunk', 'primary', 'secondary', 'tertiary']]]],
          layout: { 'line-join': 'round' },
          paint: { 'line-color': '#dddccf', 'line-opacity': 0.8, 'line-width': ['interpolate', ['exponential', 2], ['zoom'], 16, 0.35, 20, 2.4], 'line-offset': px(side * 0.43) },
        });
        map.addLayer({
          id: 'osm-road-marking',
          type: 'line',
          source: 'osm3d',
          'source-layer': 'transportation',
          minzoom: 16,
          filter: ['all', roadFilter, ['!=', ['get', 'class'], 'service']],
          paint: { 'line-color': '#f2f2ee', 'line-width': ['interpolate', ['exponential', 2], ['zoom'], 16, 0.6, 20, 4], 'line-dasharray': [3, 3] },
        });
      }
      map.addLayer({
        id: 'osm-buildings',
        type: 'fill-extrusion',
        source: 'osm3d',
        'source-layer': 'building',
        minzoom: 13,
        paint: {
          // Daylight: lighter low buildings, cooler tall ones; vertical gradient shades walls toward the ground.
          'fill-extrusion-color': day ? ['interpolate', ['linear'], ['coalesce', ['get', 'render_height'], 6], 4, '#e4e1da', 12, '#d6d8d9', 30, '#c3cad1'] : MAP_COLORS.osmBuilding,
          'fill-extrusion-vertical-gradient': true,
          'fill-extrusion-height': ['coalesce', ['get', 'render_height'], 6],
          'fill-extrusion-base': ['coalesce', ['get', 'render_min_height'], 0],
          'fill-extrusion-opacity': day ? 1 : 0.85,
        },
      });
    } catch {
      /* optional context layer */
    }

    const p = latest.current;
    map.addSource('ep', { type: 'geojson', data: toFC(p.features, p.drawnSites, p.emphasis), promoteId: 'id' });
    map.addSource('draft', { type: 'geojson', data: { type: 'FeatureCollection', features: [] } });

    const byLayer: maplibregl.ExpressionSpecification = [
      'match',
      ['get', 'layer'],
      'existing-buildings', MAP_COLORS.existing,
      'development-plots', MAP_COLORS.plot,
      'proposed-developments', MAP_COLORS.proposed,
      'zones', MAP_COLORS.zone,
      'solar-resource', MAP_COLORS.solar,
      'regional-aggregate', MAP_COLORS.regional,
      'drawn', MAP_COLORS.drawn,
      '#cccccc',
    ];
    // Subdued features keep their shape but lose their colour.
    const color: maplibregl.ExpressionSpecification = ['case', ['<=', ['get', 'emph'], 0], MAP_COLORS.dimmed, byLayer];
    map.addLayer({
      id: 'ep-fill',
      type: 'fill',
      source: 'ep',
      filter: ['!=', ['get', 'layer'], 'existing-buildings'],
      paint: {
        'fill-color': color,
        'fill-opacity': [
          'case',
          ['<', ['get', 'emph'], 0], 0.04,
          ['==', ['get', 'emph'], 0], 0.08,
          ['match', ['get', 'layer'], 'zones', 0.06, 'solar-resource', 0.1, 'regional-aggregate', 0.25, 0.18],
        ],
      },
    });
    map.addLayer({
      id: 'ep-extrude',
      type: 'fill-extrusion',
      source: 'ep',
      filter: ['in', ['get', 'layer'], ['literal', ['existing-buildings', 'proposed-developments']]],
      paint: {
        'fill-extrusion-color': color,
        'fill-extrusion-height': ['get', 'height'],
        'fill-extrusion-opacity': 0.85,
      },
    });
    // SIMULATED geometry: dashed outline; user-drawn: dotted white (FR-007).
    map.addLayer({
      id: 'ep-line',
      type: 'line',
      source: 'ep',
      paint: { 'line-color': color, 'line-width': ['case', ['<', ['get', 'emph'], 0], 0.6, 1.6], 'line-dasharray': [3, 2] },
    });
    map.addLayer({
      id: 'ep-selected',
      type: 'line',
      source: 'ep',
      filter: ['==', ['get', 'id'], ''],
      paint: { 'line-color': MAP_COLORS.selected, 'line-width': 3.5 },
    });
    addSiteLayer(map);
    map.addLayer({ id: 'draft-line', type: 'line', source: 'draft', paint: { 'line-color': '#ffffff', 'line-width': 2, 'line-dasharray': [1, 1] } });
    map.addLayer({ id: 'draft-pts', type: 'circle', source: 'draft', filter: ['==', ['geometry-type'], 'Point'], paint: { 'circle-radius': 4, 'circle-color': MAP_COLORS.selected, 'circle-stroke-color': '#0c110f', 'circle-stroke-width': 1.5 } });
  }

  /** three.js layer for factory models + roof design (3D styles only). */
  function addSiteLayer(map: MLMap) {
    const p = latest.current;
    if (!basemap(p.mapStyle).threeD || map.getLayer(SITE_LAYER_ID)) return;
    if (!map.getLayer(ENV_LAYER_ID)) {
      const env = new EnvLayer();
      env.onCount = (n) => latest.current.onSceneryCount?.(n);
      env.onCoverage = (c) => {
        covered.current = c;
        if (loaded.current) syncAll(map);
      };
      envLayer.current = env;
      map.addLayer(env);
      env.setEnabled((p.siteOptions ?? DEFAULT_SITE_OPTIONS).scenery);
      env.setAvoid(yardBoxes(p.sites ?? []), p.sites ?? []);
    }
    const layer = new SiteLayer();
    siteLayer.current = layer;
    map.addLayer(layer);
    layer.update(p.sites ?? [], p.siteOptions ?? DEFAULT_SITE_OPTIONS);
  }

  /** Style-specific presentation of the basemap's own layers. */
  function applyBasemapTweaks(map: MLMap) {
    if (styleId.current === '3d') {
      try {
        // Sky and haze at the horizon when pitched.
        map.setSky({ 'sky-color': '#a9cbe8', 'horizon-color': '#e6eef3', 'fog-color': '#c9cfc4', 'sky-horizon-blend': 0.6, 'horizon-fog-blend': 0.7, 'fog-ground-blend': 0.85 });
      } catch {
        /* sky unsupported */
      }
      // Daylight ground: warmer land, clearer water, roads kept white.
      for (const l of map.getStyle().layers ?? []) {
        try {
          if (l.type === 'background') {
            // Unmapped land: secondary scrub, textured like an aerial view.
            addGroundTextures(map);
            map.setPaintProperty(l.id, 'background-pattern', 'g-scrub');
          }
          else if (l.type === 'fill' && /water/i.test(l.id)) map.setPaintProperty(l.id, 'fill-color', '#b5d3e7');
          else if (l.type === 'fill' && /park|landcover|wood|grass/i.test(l.id)) map.setPaintProperty(l.id, 'fill-pattern', 'g-grass');
          else if (l.type === 'fill' && /landuse|residential|industrial/i.test(l.id)) map.setPaintProperty(l.id, 'fill-pattern', 'g-housing');
          else if (l.type === 'fill' && BUILDING_RE.test(l.id)) map.setLayoutProperty(l.id, 'visibility', 'none');
        } catch {
          /* layer without that property */
        }
      }
      return;
    }
    if (styleId.current !== 'dark-roads') return;
    for (const l of map.getStyle().layers ?? []) {
      if (l.id.startsWith('ep-') || l.id.startsWith('draft') || l.id === 'osm-buildings') continue;
      try {
        if (BUILDING_RE.test(l.id)) map.setLayoutProperty(l.id, 'visibility', 'none');
        else if (l.type === 'line' && BOUNDARY_RE.test(l.id)) {
          map.setPaintProperty(l.id, 'line-color', '#a98bea');
          map.setPaintProperty(l.id, 'line-opacity', 0.9);
        } else if (l.type === 'line' && ROAD_RE.test(l.id)) {
          map.setPaintProperty(l.id, 'line-color', '#7f9a8e');
          map.setPaintProperty(l.id, 'line-opacity', 0.95);
        }
      } catch {
        /* layer without that property */
      }
    }
  }

  function syncAll(map: MLMap) {
    const p = latest.current;
    if (mapRef.current !== map || !map.style || !map.getSource('ep')) return;
    const threeD = basemap(p.mapStyle).threeD;
    (map.getSource('ep') as GeoJSONSource | undefined)?.setData(toFC(p.features, p.drawnSites, p.emphasis));
    const vis = (on: boolean) => (on ? 'visible' : 'none');
    const visibleLayers = Object.entries(p.layers).filter(([, v]) => v).map(([k]) => k);
    const filter: maplibregl.FilterSpecification = ['in', ['get', 'layer'], ['literal', [...visibleLayers, 'drawn']]];
    map.setFilter('ep-fill', ['all', ['!=', ['get', 'layer'], 'existing-buildings'], filter]);
    map.setFilter('ep-line', filter);
    // Close up, a factory's 3D model replaces its flat extrusion.
    const modelled = p.siteOptions?.models && threeD && map.getZoom() >= SITE_MIN_ZOOM ? (p.modelFeatureIds ?? []) : [];
    map.setFilter('ep-extrude', ['all', ['in', ['get', 'layer'], ['literal', ['existing-buildings', 'proposed-developments']]], ['!', ['in', ['get', 'id'], ['literal', modelled]]], filter]);
    if (map.getLayer('ep-extrude')) map.setLayoutProperty('ep-extrude', 'visibility', vis(threeD));
    if (map.getLayer('osm-buildings')) map.setLayoutProperty('osm-buildings', 'visibility', vis(p.layers['osm-buildings'] && threeD && !(covered.current && map.getZoom() >= SITE_MIN_ZOOM && (p.siteOptions ?? DEFAULT_SITE_OPTIONS).scenery)));
    const sel = [p.selectedId, ...p.multiIds].filter(Boolean) as string[];
    map.setFilter('ep-selected', ['in', ['get', 'id'], ['literal', sel]]);
    // Without extrusions, buildings need a flat fill too.
    if (!threeD) map.setFilter('ep-fill', filter);
    const ring = p.draftRing;
    (map.getSource('draft') as GeoJSONSource | undefined)?.setData({
      type: 'FeatureCollection',
      features: [
        ...(ring.length > 1 ? [{ type: 'Feature' as const, properties: {}, geometry: { type: 'LineString' as const, coordinates: ring } }] : []),
        ...ring.map((c) => ({ type: 'Feature' as const, properties: {}, geometry: { type: 'Point' as const, coordinates: c } })),
      ],
    });
  }

  // ── sync props → map ────────────────────────────────────────────────────
  useEffect(() => {
    const map = mapRef.current;
    if (map && loaded.current) syncAll(map);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [props.features, props.drawnSites, props.layers, props.selectedId, props.multiIds, props.emphasis, props.draftRing]);

  useEffect(() => {
    siteLayer.current?.update(props.sites ?? [], props.siteOptions ?? DEFAULT_SITE_OPTIONS);
    envLayer.current?.setEnabled((props.siteOptions ?? DEFAULT_SITE_OPTIONS).scenery);
    envLayer.current?.setAvoid(yardBoxes(props.sites ?? []), props.sites ?? []);
    const map = mapRef.current;
    if (map && loaded.current) syncAll(map);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [props.sites, props.siteOptions, props.modelFeatureIds]);

  // Re-filter extrusions when crossing the model zoom threshold.
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    let above = map.getZoom() >= SITE_MIN_ZOOM;
    const onZoom = () => {
      const now = map.getZoom() >= SITE_MIN_ZOOM;
      if (now !== above && loaded.current) syncAll(map);
      above = now;
    };
    map.on('zoom', onZoom);
    return () => {
      map.off('zoom', onZoom);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Basemap style: swap the style, keep camera; overlays are re-added on style.load.
  useEffect(() => {
    const map = mapRef.current;
    if (!map || styleId.current === props.mapStyle) return;
    const next = basemap(props.mapStyle);
    styleId.current = props.mapStyle;
    // Always rebuild (even for the same document) so tweaks from the previous preset are undone.
    siteLayer.current = null;
    envLayer.current = null;
    covered.current = false;
    stopOrbit();
    map.setStyle(next.url!, { diff: false });
    map.easeTo({ pitch: next.threeD ? 50 : 0, bearing: next.threeD ? map.getBearing() || -20 : 0, duration: prefersReducedMotion() ? 0 : 600 });
  }, [props.mapStyle]);

  useEffect(() => {
    const map = mapRef.current;
    const f = props.flyTo;
    if (!map || !f) return;
    const reduce = prefersReducedMotion();
    if (f.bounds) {
      // Leave room for the left panel and for marker labels, which extend right of their pin.
      const w = map.getContainer().clientWidth;
      const h = map.getContainer().clientHeight;
      const padding = { top: Math.min(110, h * 0.18), bottom: Math.min(90, h * 0.15), left: Math.min(340, w * 0.4), right: Math.min(230, w * 0.28) };
      map.fitBounds(f.bounds, { padding, maxZoom: 15, pitch: f.pitch ?? map.getPitch(), bearing: f.bearing ?? map.getBearing(), duration: reduce ? 0 : 1400 });
      return;
    }
    const w = map.getContainer().clientWidth;
    const pad = f.padding && w > 640 ? f.padding : { top: 0, bottom: 0, left: 0, right: 0 };
    map.flyTo({ center: f.center, zoom: f.zoom, pitch: f.pitch ?? map.getPitch(), bearing: f.bearing ?? map.getBearing(), padding: pad, duration: reduce ? 0 : 1600, essential: true });
  }, [props.flyTo]);

  function stopOrbit() {
    if (orbit.current == null) return;
    cancelAnimationFrame(orbit.current);
    orbit.current = null;
    latest.current.onOrbitChange?.(false);
  }

  // Boundary: keep the camera within the enterprise area.
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    map.setMaxBounds(props.maxBounds ?? null);
  }, [props.maxBounds]);

  // On-map view controls: top / 3D tilt / rotate / north / orbit.
  useEffect(() => {
    const map = mapRef.current;
    const c = props.cameraCommand;
    if (!map || !c) return;
    const reduce = prefersReducedMotion();
    const d = reduce ? 0 : 700;
    if (c.kind !== 'orbit') stopOrbit();
    if (c.kind === 'top') map.easeTo({ pitch: 0, duration: d });
    else if (c.kind === 'tilt') map.easeTo({ pitch: 60, duration: d });
    else if (c.kind === 'north') map.easeTo({ bearing: 0, duration: d });
    else if (c.kind === 'rotate') map.easeTo({ bearing: map.getBearing() + c.deg, duration: d });
    else if (c.kind === 'orbit') {
      // Orbit only starts on an explicit click and stops on any input, so it runs under reduced motion too.
      if (!c.on) return stopOrbit();
      if (orbit.current != null) return;
      if (map.getPitch() < 35) map.setPitch(55);
      let last = performance.now();
      const step = (t: number) => {
        map.setBearing(map.getBearing() + ((t - last) / 1000) * 8); // 8°/s around the view centre
        last = t;
        orbit.current = requestAnimationFrame(step);
      };
      orbit.current = requestAnimationFrame(step);
      latest.current.onOrbitChange?.(true);
      // Any user camera input takes over.
      const stop = () => stopOrbit();
      map.once('mousedown', stop);
      map.once('touchstart', stop);
      map.once('wheel', stop);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [props.cameraCommand]);

  useEffect(() => () => stopOrbit(), []); // eslint-disable-line react-hooks/exhaustive-deps

  // Factory markers: every enterprise factory is labelled; focus subdues others.
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    markers.current.forEach((m) => m.remove());
    markers.current = props.factoryMarkers
      .filter((c) => c.emphasis !== 'hidden' && !(props.hideMarkerIds ?? []).includes(c.id))
      .map((c) => {
        const sel = c.emphasis === 'selected';
        const dim = c.emphasis === 'dimmed';
        const accent = sel ? MAP_COLORS.selected : MAP_COLORS.existing;
        const el = document.createElement('button');
        el.type = 'button';
        el.className = 'ep-callout';
        el.setAttribute('aria-label', `${c.code}. ${c.subtitle}${sel ? '. Selected' : ''}`);
        el.setAttribute('aria-pressed', String(sel));
        el.innerHTML = `<span style="display:flex;align-items:center;gap:6px;background:rgba(12,17,15,${dim ? '.6' : '.9'});border:1px solid ${dim ? '#3b4540' : accent};color:${dim ? '#9aa79f' : '#eaffdf'};border-radius:8px;padding:${sel ? '5px 9px' : '4px 8px'};font:500 11px/1.25 Inter,system-ui,sans-serif;white-space:nowrap;box-shadow:0 4px 14px rgba(0,0,0,.4)"><span style="width:7px;height:7px;border-radius:99px;background:${dim ? '#6b766f' : accent};box-shadow:0 0 0 3px ${dim ? 'transparent' : 'rgba(124,240,74,.25)'}"></span><span><strong style="font-weight:600">${escapeHtml(c.code)}</strong><br/><span style="color:${dim ? '#7d8a82' : '#a9c79c'}">${escapeHtml(c.subtitle)}</span></span></span>`;
        el.style.cssText = `background:none;border:0;padding:0;cursor:pointer;opacity:${dim ? 0.75 : 1};z-index:${sel ? 3 : 1}`;
        el.addEventListener('click', (ev) => {
          ev.stopPropagation();
          latest.current.onFactoryClick(c.id);
        });
        return new maplibregl.Marker({ element: el, anchor: 'bottom', offset: [0, -6] }).setLngLat(c.anchor).addTo(map);
      });
  }, [props.factoryMarkers, props.hideMarkerIds]);

  // Wrapper keeps absolute sizing: maplibre sets position:relative on its own container.
  return (
    <div className="absolute inset-0">
      <div ref={container} className="h-full w-full" role="application" aria-label="Interactive map of enterprise factories" tabIndex={0} />
      {/* Bottom-right navigation: zoom. 2D/3D, rotate and north live in the 3D view toolbar. */}
      <div className="solar-map-nav" role="toolbar" aria-label="Map navigation">
        <div className="solar-map-zoom">
          <button type="button" aria-label="Zoom out" title="Zoom out" onClick={() => mapRef.current?.zoomOut()}><Minus size={17} /></button>
          <button type="button" aria-label="Zoom in" title="Zoom in" onClick={() => mapRef.current?.zoomIn()}><Plus size={17} /></button>
        </div>
      </div>
    </div>
  );
}

function escapeHtml(s: string): string {
  return s.replace(/[&<>"']/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[ch] as string);
}

/** Lon/lat boxes of each site's illustrative yard (no generated vegetation there). */
function yardBoxes(sites: SiteSpec[]): [number, number, number, number][] {
  return sites.flatMap((s) => {
    const r = s.dressing?.yard.rect ?? [-6, -6, s.width + 6, s.depth + 6];
    const [a, b] = fromLocalMetres([[r[0], -r[1]], [r[2], -r[3]]], s.origin);
    return [[Math.min(a[0], b[0]), Math.min(a[1], b[1]), Math.max(a[0], b[0]), Math.max(a[1], b[1])] as [number, number, number, number]];
  });
}
