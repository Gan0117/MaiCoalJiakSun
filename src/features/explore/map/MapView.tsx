/**
 * Light factory map (MapLibre). Top view or tilted 3D view with OSM
 * buildings as plain blocks, the enterprise's factories in teal, planned
 * buildings as see-through massing, and ground shadows for the chosen
 * Malaysia date and time. Building walls are lit from the same sun.
 *
 * OSM buildings that overlap an enterprise footprint are hidden, so every
 * place is drawn once. Calls onUnavailable when the style or WebGL fails.
 */
import { useEffect, useRef } from 'react';
import maplibregl, { type GeoJSONSource, type Map as MLMap } from 'maplibre-gl';
import 'maplibre-gl/dist/maplibre-gl.css';
import type { FeatureCollection, Polygon } from 'geojson';
import { centroid, distanceM, openRing, type LonLat } from '@/domain/geometry/polygon';
import type { DrawnSite, LayerId, MapCamera } from '@/stores/gis';
import type { MapFeature } from '../data/mapFeatures';
import { LIGHT_STYLE_URL, MAP_COLORS, OSM_BUILDINGS_TILEJSON, SATELLITE_MAX_ZOOM, SATELLITE_TILES, STYLE_TIMEOUT_MS, TILT_PITCH } from './mapStyle';
import { addBuildingTextures, TEXTURES } from './buildingTextures';
import { shadowCollection, shadowStrength, MIN_SUN_ALTITUDE_DEG, type ShadowCaster } from './shadows';
import { sunPosition, type SunPosition } from './sun';

/** Camera commands from the on-map view controls. */
export type CameraCommand = { kind: 'top' | 'tilt' | 'north' } | { kind: 'rotate'; deg: number } | { kind: 'orbit'; on: boolean };

export interface FlyTarget {
  center?: LonLat;
  zoom?: number;
  bounds?: [LonLat, LonLat];
  /** Frame one factory: fill the free map area between the panels, keep the current tilt. */
  focus?: boolean;
  nonce: number;
}

/** A factory label on the map. */
export interface FactoryMarker {
  id: string;
  code: string;
  anchor: LonLat;
  planned: boolean;
  emphasis: 'selected' | 'normal' | 'dimmed' | 'hidden';
}

/** Emphasis per map feature: 2 focused, 1 normal, 0 subdued, -1 filtered out. */
export type FeatureEmphasis = Record<string, 2 | 1 | 0 | -1>;

export interface MapViewProps {
  initialCamera: MapCamera | null;
  defaultCenter: LonLat;
  defaultZoom: number;
  features: MapFeature[];
  drawnSites: DrawnSite[];
  layers: Record<LayerId, boolean>;
  emphasis: FeatureEmphasis;
  selectedIds: string[];
  markers: FactoryMarker[];
  sunAt: Date;
  /** Draw sun shadows (on by default); building lighting still follows the sun. */
  shadows?: boolean;
  /**
   * Aerial imagery under the overlays instead of the drawn basemap. Roads and
   * place names stay on top; OSM blocks and computed shadows are hidden, since
   * the photo already shows real roofs and its own shadows.
   */
  imagery?: boolean;
  fly: FlyTarget | null;
  camera: (CameraCommand & { nonce: number }) | null;
  draft: LonLat[];
  measure: LonLat[];
  pointerMode: 'select' | 'draw' | 'measure';
  onFeatureClick: (id: string | null) => void;
  onMapClick: (p: LonLat) => void;
  onMapDoubleClick: () => void;
  onCamera: (c: MapCamera) => void;
  onPitchChange: (tilted: boolean) => void;
  onMarkerClick: (factoryId: string) => void;
  onUnavailable: () => void;
}

const CLICKABLE = ['co-extrude', 'co-roofs', 'co-ghost', 'co-ghost-roofs', 'co-plot-fill', 'co-drawn-fill'];
const SHADOW_MIN_ZOOM = 13;
const MAX_OSM_CASTERS = 1500;
const FALLBACK_HEIGHT_M = 6;
/** From this height OSM buildings get a glass curtain wall. */
const GLASS_TOWER_M = 45;
/** Thickness of the plain roof cap drawn over textured walls. */
const ROOF_CAP_M = 0.8;
/** Building parts the tiles flag as not for 3D (they duplicate an outline). */
const OSM_BASE_FILTER: maplibregl.ExpressionSpecification = ['!=', ['get', 'hide_3d'], true];

type Casters = { osm: ShadowCaster[]; own: ShadowCaster[]; plan: ShadowCaster[] };

function emptyFC(): FeatureCollection {
  return { type: 'FeatureCollection', features: [] };
}

function featureCollection(features: MapFeature[], drawn: DrawnSite[], emphasis: FeatureEmphasis): FeatureCollection {
  return {
    type: 'FeatureCollection',
    features: [
      ...features.map((f) => ({
        type: 'Feature' as const,
        id: f.id,
        properties: { id: f.id, layer: f.layer, height: f.heightM ?? 0, emph: emphasis[f.id] ?? 1, own: f.id in emphasis ? 1 : 0, area: f.areaM2 ?? Number.MAX_SAFE_INTEGER },
        geometry: { type: 'Polygon' as const, coordinates: [f.ring] },
      })),
      // Measurements on a site plan: two edge lengths for every plot and for each of the
      // enterprise's buildings (existing or planned), the building height under the
      // factory name, and the plot area below that.
      ...features
        .filter((f) => f.layer === 'development-plots' || ((f.layer === 'proposed-developments' || f.layer === 'existing-buildings') && f.id in emphasis))
        .flatMap((f) => {
          const ring = openRing(f.ring);
          const plot = f.layer === 'development-plots';
          const edges = ring.slice(0, 2).map((a, i) => {
            const b = ring[(i + 1) % ring.length];
            return {
              type: 'Feature' as const,
              properties: { id: f.id, layer: 'dim', kind: plot ? 'plot' : 'building', text: `${distanceM(a, b).toFixed(1)} m`, emph: emphasis[f.id] ?? 1 },
              geometry: { type: 'Point' as const, coordinates: [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2] },
            };
          });
          if (!plot) {
            if (!f.heightM) return edges;
            return [
              ...edges,
              {
                type: 'Feature' as const,
                properties: { id: f.id, layer: 'dim', kind: 'height', text: `Height ${Number(f.heightM.toFixed(1))} m`, emph: emphasis[f.id] ?? 1 },
                geometry: { type: 'Point' as const, coordinates: centroid(ring) },
              },
            ];
          }
          if (!f.areaM2) return edges;
          return [
            ...edges,
            {
              type: 'Feature' as const,
              properties: { id: f.id, layer: 'dim', kind: 'area', text: `Plot ${f.areaM2.toLocaleString('en-MY')} m²`, emph: emphasis[f.id] ?? 1 },
              geometry: { type: 'Point' as const, coordinates: centroid(ring) },
            },
          ];
        }),
      // Survey markers at the corners of development plots.
      ...features
        .filter((f) => f.layer === 'development-plots')
        .flatMap((f) =>
          f.ring.slice(0, -1).map((c) => ({
            type: 'Feature' as const,
            properties: { id: f.id, layer: 'plot-corner', emph: emphasis[f.id] ?? 1 },
            geometry: { type: 'Point' as const, coordinates: c },
          })),
        ),
      ...drawn.map((d) => ({
        type: 'Feature' as const,
        id: d.id,
        properties: { id: d.id, layer: 'drawn', height: 0, emph: emphasis[d.id] ?? 1, own: 0, area: d.areaM2 },
        geometry: { type: 'Polygon' as const, coordinates: [d.ring] },
      })),
    ],
  };
}

function pointInRing([x, y]: LonLat, ring: LonLat[]): boolean {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [xi, yi] = ring[i];
    const [xj, yj] = ring[j];
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}

function ringCentroid(ring: LonLat[]): LonLat {
  let x = 0;
  let y = 0;
  for (const p of ring) {
    x += p[0];
    y += p[1];
  }
  return [x / ring.length, y / ring.length];
}

/** Ground colour shadows fade towards when the sun is low. */
const SHADOW_GROUND = '#f2f2ef';

/** Linear blend of two #rrggbb colours (t = 0 gives a, 1 gives b). */
function mixHex(a: string, b: string, t: number): string {
  const ca = [1, 3, 5].map((i) => parseInt(a.slice(i, i + 2), 16));
  const cb = [1, 3, 5].map((i) => parseInt(b.slice(i, i + 2), 16));
  return `#${ca.map((v, i) => Math.round(v + (cb[i] - v) * t).toString(16).padStart(2, '0')).join('')}`;
}

/** Closest the camera goes when framing one factory. */
const FOCUS_MAX_ZOOM = 19.3;

/** Map padding that keeps a framed site clear of the floating panels and bottom controls. */
function overlayPadding(container: HTMLElement) {
  const box = container.getBoundingClientRect();
  const gap = 28;
  const visible = (el: Element | null) => {
    const r = el?.getBoundingClientRect();
    return r && r.width > 0 && r.height > 0 ? r : null;
  };
  const left = visible(container.closest('.solar-map-canvas')?.querySelector('.solar-map-panel') ?? null);
  const right = visible(container.closest('.solar-map')?.querySelector('.solar-map-inspector') ?? null);
  return {
    top: 70,
    bottom: 110,
    left: Math.max(gap, left ? left.right - box.left + gap : gap),
    right: Math.max(gap, right ? box.right - right.left + gap : gap),
  };
}

/** Share of the free map area a chosen factory fills, so its surroundings stay in view. */
const FOCUS_SITE_SHARE = 0.8;

/** Shrinks the free area left by `padding` to `share` of its size, keeping it centred. */
function withMargin(padding: ReturnType<typeof overlayPadding>, container: HTMLElement, share: number) {
  const { width, height } = container.getBoundingClientRect();
  const dx = (Math.max(0, width - padding.left - padding.right) * (1 - share)) / 2;
  const dy = (Math.max(0, height - padding.top - padding.bottom) * (1 - share)) / 2;
  return { top: padding.top + dy, bottom: padding.bottom + dy, left: padding.left + dx, right: padding.right + dx };
}

export function MapView(props: MapViewProps) {
  const container = useRef<HTMLDivElement>(null);
  const mapRef = useRef<MLMap | null>(null);
  const latest = useRef(props);
  latest.current = props;
  const casters = useRef<Casters>({ osm: [], own: [], plan: [] });
  /** Basemap area layers hidden under satellite imagery, and road lines dimmed over it. */
  const basemapAreas = useRef<string[]>([]);
  const roadLayers = useRef<string[]>([]);
  const hiddenOsm = useRef<(string | number)[]>([]);
  const markerRefs = useRef(new Map<string, { marker: maplibregl.Marker; el: HTMLButtonElement }>());
  const orbit = useRef<number | null>(null);
  const ready = useRef(false);

  // Create the map once.
  useEffect(() => {
    if (!container.current) return;
    let map: MLMap;
    const cam = props.initialCamera;
    try {
      map = new maplibregl.Map({
        container: container.current,
        style: LIGHT_STYLE_URL,
        center: cam?.center ?? props.defaultCenter,
        zoom: cam?.zoom ?? props.defaultZoom,
        pitch: cam?.pitch ?? 0,
        bearing: cam?.bearing ?? 0,
        maxPitch: 70,
        // Data credits are shown in the map source menu instead of on the canvas.
        attributionControl: false,
        canvasContextAttributes: { antialias: true },
      });
    } catch {
      props.onUnavailable();
      return;
    }
    mapRef.current = map;
    const timeout = window.setTimeout(() => {
      if (!ready.current) latest.current.onUnavailable();
    }, STYLE_TIMEOUT_MS);
    map.on('error', (e) => {
      if (!ready.current && /style|Failed to fetch|NetworkError/i.test(String(e.error?.message ?? ''))) latest.current.onUnavailable();
    });

    map.on('load', () => {
      ready.current = true;
      window.clearTimeout(timeout);
      addLayers(map);
      syncAll(map);
      collectCasters(map);
      updateShadows(map);
    });
    map.on('idle', () => {
      if (!ready.current) return;
      const before = casters.current.osm.length;
      collectCasters(map);
      if (casters.current.osm.length !== before) updateShadows(map);
    });
    map.on('moveend', () => {
      const c = map.getCenter();
      latest.current.onCamera({ center: [c.lng, c.lat], zoom: map.getZoom(), pitch: map.getPitch(), bearing: map.getBearing() });
    });
    map.on('pitchend', () => latest.current.onPitchChange(map.getPitch() > 5));
    map.on('click', (e) => {
      const p = latest.current;
      if (p.pointerMode !== 'select') {
        p.onMapClick([e.lngLat.lng, e.lngLat.lat]);
        return;
      }
      const hits = map.queryRenderedFeatures(e.point, { layers: CLICKABLE.filter((l) => map.getLayer(l)) });
      const ids = hits
        .map((h) => ({ id: String(h.properties?.id), area: Number(h.properties?.area) }))
        .filter((h) => (p.emphasis[h.id] ?? 1) >= 0)
        .sort((a, b) => a.area - b.area);
      p.onFeatureClick(ids[0]?.id ?? null);
    });
    map.on('dblclick', (e) => {
      if (latest.current.pointerMode === 'draw') {
        e.preventDefault();
        latest.current.onMapDoubleClick();
      }
    });
    map.on('mousemove', (e) => {
      if (latest.current.pointerMode !== 'select') {
        map.getCanvas().style.cursor = 'crosshair';
        return;
      }
      const hits = map.queryRenderedFeatures(e.point, { layers: CLICKABLE.filter((l) => map.getLayer(l)) });
      map.getCanvas().style.cursor = hits.length ? 'pointer' : '';
    });

    const markers = markerRefs.current;
    return () => {
      window.clearTimeout(timeout);
      if (orbit.current) cancelAnimationFrame(orbit.current);
      markers.forEach((m) => m.marker.remove());
      markers.clear();
      map.remove();
      mapRef.current = null;
      ready.current = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  function addLayers(map: MLMap) {
    addBuildingTextures(map);
    const style = map.getStyle();
    const layers = style.layers ?? [];
    // The basemap's own flat buildings are replaced by the extruded OSM blocks below.
    for (const l of layers) if ('source-layer' in l && l['source-layer'] === 'building') map.setLayoutProperty(l.id, 'visibility', 'none');
    const firstRoad = layers.find((l) => /road|tunnel|bridge|highway|transportation/i.test(l.id))?.id;
    // Overlays go above every road and area layer, under the labels that close the style.
    // (Some labels, such as waterway names, sit low in the stack and must not be used.)
    let lastShape = -1;
    layers.forEach((l, i) => {
      if (l.type !== 'symbol') lastShape = i;
    });
    const firstSymbol = layers[lastShape + 1]?.id;

    // Satellite imagery sits under everything; drawn basemap areas are hidden while it shows.
    map.addSource('imagery', { type: 'raster', tiles: [SATELLITE_TILES], tileSize: 256, maxzoom: SATELLITE_MAX_ZOOM });
    map.addLayer({ id: 'imagery', type: 'raster', source: 'imagery', layout: { visibility: 'none' }, paint: { 'raster-fade-duration': 150 } }, layers[1]?.id);
    basemapAreas.current = layers.filter((l, i) => i > 0 && l.type !== 'symbol' && !/road|tunnel|bridge|highway|transportation|boundary/i.test(l.id) && l.layout?.visibility !== 'none' && !('source-layer' in l && l['source-layer'] === 'building')).map((l) => l.id);
    roadLayers.current = layers.filter((l) => l.type === 'line' && /road|tunnel|bridge|highway|transportation/i.test(l.id)).map((l) => l.id);

    map.addSource('osm3d', { type: 'vector', url: OSM_BUILDINGS_TILEJSON });
    map.addSource('co', { type: 'geojson', data: emptyFC(), promoteId: 'id' });
    map.addSource('sun-shadows', { type: 'geojson', data: emptyFC() });
    map.addSource('sun-shadows-plan', { type: 'geojson', data: emptyFC() });
    map.addSource('draft', { type: 'geojson', data: emptyFC() });

    // Shadows sit on the ground, under roads, so streets stay readable.
    // Each shadow is drawn opaque, so overlapping shadows never darken twice; its colour
    // is blended towards the ground as the sun drops. A blurred outline softens the edge.
    for (const [id, edge] of [
      ['sun-shadows-plan', 'sun-shadows-plan-edge'],
      ['sun-shadows', 'sun-shadows-edge'],
    ] as const) {
      map.addLayer({ id: edge, type: 'line', source: id, minzoom: SHADOW_MIN_ZOOM, paint: { 'line-color': MAP_COLORS.shadow, 'line-width': 5, 'line-blur': 5, 'line-opacity': 0.7 } }, firstRoad);
      map.addLayer({ id, type: 'fill', source: id, minzoom: SHADOW_MIN_ZOOM, paint: { 'fill-color': MAP_COLORS.shadow, 'fill-antialias': false } }, firstRoad);
    }

    map.addLayer({ id: 'co-zone-fill', type: 'fill', source: 'co', filter: ['in', ['get', 'layer'], ['literal', ['zones', 'solar-resource']]], paint: { 'fill-color': ['match', ['get', 'layer'], 'zones', MAP_COLORS.zone, MAP_COLORS.solar], 'fill-opacity': 0.06 } }, firstSymbol);
    map.addLayer({ id: 'co-zone-line', type: 'line', source: 'co', filter: ['in', ['get', 'layer'], ['literal', ['zones', 'solar-resource']]], paint: { 'line-color': ['match', ['get', 'layer'], 'zones', MAP_COLORS.zone, MAP_COLORS.solar], 'line-width': 1, 'line-dasharray': [3, 2] } }, firstSymbol);
    // Development plots read like a site plan: fine hatch, solid boundary, survey corner markers.
    const plot: maplibregl.FilterSpecification = ['==', ['get', 'layer'], 'development-plots'];
    const plotOpacity: maplibregl.ExpressionSpecification = ['case', ['<', ['get', 'emph'], 0], 0, ['==', ['get', 'emph'], 0], 0.45, 1];
    map.addLayer({ id: 'co-plot-tint', type: 'fill', source: 'co', filter: plot, paint: { 'fill-color': MAP_COLORS.plotTint, 'fill-opacity': ['case', ['<', ['get', 'emph'], 0], 0, ['==', ['get', 'emph'], 2], 0.9, 0.6] } }, firstSymbol);
    map.addLayer({ id: 'co-plot-fill', type: 'fill', source: 'co', filter: plot, paint: { 'fill-pattern': TEXTURES.hatch, 'fill-opacity': plotOpacity } }, firstSymbol);
    map.addLayer({ id: 'co-plot-line', type: 'line', source: 'co', filter: plot, layout: { 'line-join': 'miter' }, paint: { 'line-color': MAP_COLORS.plot, 'line-width': ['case', ['==', ['get', 'emph'], 2], 2, 1.25], 'line-opacity': plotOpacity } }, firstSymbol);
    map.addLayer({ id: 'co-plot-corners', type: 'circle', source: 'co', filter: ['==', ['get', 'layer'], 'plot-corner'], paint: { 'circle-radius': 3.5, 'circle-color': '#ffffff', 'circle-stroke-color': MAP_COLORS.plot, 'circle-stroke-width': 1.5, 'circle-opacity': plotOpacity, 'circle-stroke-opacity': plotOpacity, 'circle-pitch-alignment': 'map' } }, firstSymbol);
    map.addLayer({ id: 'co-halo', type: 'line', source: 'co', filter: ['==', ['get', 'id'], ''], paint: { 'line-color': MAP_COLORS.existing, 'line-width': 9, 'line-opacity': 0.35, 'line-blur': 1 } }, firstSymbol);

    // Buildings are drawn twice: textured walls (windows, floors, cladding),
    // then a thin plain cap over the top so roofs stay clean and readable.
    // (Textures are registered at the start of addLayers.)
    const osmHeight: maplibregl.ExpressionSpecification = ['coalesce', ['get', 'render_height'], FALLBACK_HEIGHT_M];
    map.addLayer(
      {
        id: 'osm-buildings',
        type: 'fill-extrusion',
        source: 'osm3d',
        'source-layer': 'building',
        minzoom: SHADOW_MIN_ZOOM,
        filter: OSM_BASE_FILTER,
        paint: {
          'fill-extrusion-pattern': ['case', ['>=', osmHeight, GLASS_TOWER_M], TEXTURES.glass, TEXTURES.facade],
          'fill-extrusion-height': osmHeight,
          'fill-extrusion-base': ['coalesce', ['get', 'render_min_height'], 0],
          'fill-extrusion-vertical-gradient': true,
        },
      },
      firstSymbol,
    );
    map.addLayer(
      {
        id: 'osm-roofs',
        type: 'fill-extrusion',
        source: 'osm3d',
        'source-layer': 'building',
        minzoom: SHADOW_MIN_ZOOM,
        filter: OSM_BASE_FILTER,
        paint: {
          'fill-extrusion-color': ['case', ['>=', osmHeight, GLASS_TOWER_M], MAP_COLORS.roofTower, MAP_COLORS.roof],
          'fill-extrusion-height': osmHeight,
          'fill-extrusion-base': ['max', ['-', osmHeight, ROOF_CAP_M], ['coalesce', ['get', 'render_min_height'], 0]],
          'fill-extrusion-vertical-gradient': false,
        },
      },
      firstSymbol,
    );
    const own: maplibregl.ExpressionSpecification = ['==', ['get', 'own'], 1];
    const factory: maplibregl.FilterSpecification = ['all', ['==', ['get', 'layer'], 'existing-buildings'], ['>=', ['get', 'emph'], 0]];
    map.addLayer(
      {
        id: 'co-extrude',
        type: 'fill-extrusion',
        source: 'co',
        filter: factory,
        paint: {
          'fill-extrusion-pattern': TEXTURES.cladding,
          'fill-extrusion-height': ['get', 'height'],
          'fill-extrusion-vertical-gradient': true,
        },
      },
      firstSymbol,
    );
    // The enterprise's roofs carry the highlight colour: teal, darker when focused.
    map.addLayer(
      {
        id: 'co-roofs',
        type: 'fill-extrusion',
        source: 'co',
        filter: factory,
        paint: {
          'fill-extrusion-color': ['match', ['get', 'emph'], 2, MAP_COLORS.selected, 0, '#9cc9b9', MAP_COLORS.existing],
          'fill-extrusion-height': ['+', ['get', 'height'], 0.6],
          'fill-extrusion-base': ['max', ['-', ['get', 'height'], ROOF_CAP_M], 0],
          'fill-extrusion-vertical-gradient': false,
        },
      },
      firstSymbol,
    );
    // Planned buildings look like a white architectural model, so they read as
    // designed, not built. The enterprise's own carries a warm roof; scenario
    // neighbours stay plain grey.
    const planned: maplibregl.FilterSpecification = ['all', ['==', ['get', 'layer'], 'proposed-developments'], ['>=', ['get', 'emph'], 0]];
    map.addLayer(
      {
        id: 'co-ghost',
        type: 'fill-extrusion',
        source: 'co',
        filter: planned,
        paint: {
          'fill-extrusion-pattern': TEXTURES.model,
          'fill-extrusion-height': ['get', 'height'],
          'fill-extrusion-opacity': 0.92,
          'fill-extrusion-vertical-gradient': true,
        },
      },
      firstSymbol,
    );
    map.addLayer(
      {
        id: 'co-ghost-roofs',
        type: 'fill-extrusion',
        source: 'co',
        filter: planned,
        paint: {
          'fill-extrusion-color': ['case', own, ['match', ['get', 'emph'], 2, MAP_COLORS.plannedRoofSelected, MAP_COLORS.plannedRoof], '#e6e6e2'],
          'fill-extrusion-height': ['+', ['get', 'height'], 0.4],
          'fill-extrusion-base': ['max', ['-', ['get', 'height'], ROOF_CAP_M], 0],
          'fill-extrusion-opacity': 0.92,
          'fill-extrusion-vertical-gradient': false,
        },
      },
      firstSymbol,
    );
    // Satellite: buildings as smooth solid massing on the photo. Plain painted walls (no
    // window textures) with soft top-down shading, a coloured roof slab, and a clean
    // ground edge, so the blocks read as one calm architectural model over the imagery.
    const photoBuilding: maplibregl.FilterSpecification = ['all', ['in', ['get', 'layer'], ['literal', ['existing-buildings', 'proposed-developments']]], ['>=', ['get', 'emph'], 0]];
    const isPlanned: maplibregl.ExpressionSpecification = ['==', ['get', 'layer'], 'proposed-developments'];
    const hidden = { visibility: 'none' as const };
    map.addLayer(
      {
        id: 'co-photo-walls',
        type: 'fill-extrusion',
        source: 'co',
        filter: photoBuilding,
        layout: hidden,
        paint: {
          'fill-extrusion-color': ['case', isPlanned, '#f6f3ec', ['==', ['get', 'emph'], 2], '#dfeae5', '#e8eeeb'],
          'fill-extrusion-height': ['get', 'height'],
          'fill-extrusion-vertical-gradient': true,
        },
      },
      firstSymbol,
    );
    map.addLayer(
      {
        id: 'co-photo-roofs',
        type: 'fill-extrusion',
        source: 'co',
        filter: photoBuilding,
        layout: hidden,
        paint: {
          'fill-extrusion-color': [
            'case',
            isPlanned,
            ['case', own, ['match', ['get', 'emph'], 2, MAP_COLORS.plannedRoofSelected, MAP_COLORS.plannedRoof], '#ecece8'],
            ['match', ['get', 'emph'], 2, MAP_COLORS.selected, 0, '#9cc9b9', MAP_COLORS.existing],
          ],
          'fill-extrusion-height': ['+', ['get', 'height'], 0.6],
          'fill-extrusion-base': ['max', ['-', ['get', 'height'], ROOF_CAP_M], 0],
          'fill-extrusion-vertical-gradient': false,
        },
      },
      firstSymbol,
    );
    // Ground edge: where the block meets the photo.
    map.addLayer({ id: 'co-photo-line', type: 'line', source: 'co', filter: photoBuilding, layout: { ...hidden, 'line-join': 'round', 'line-cap': 'round' }, paint: { 'line-color': '#ffffff', 'line-width': 1.5, 'line-opacity': 0.8 } }, 'co-photo-walls');
    map.addLayer({ id: 'co-outline', type: 'line', source: 'co', filter: ['==', ['get', 'id'], ''], paint: { 'line-color': MAP_COLORS.selected, 'line-width': 2 } }, firstSymbol);
    map.addLayer({ id: 'co-drawn-fill', type: 'fill', source: 'co', filter: ['==', ['get', 'layer'], 'drawn'], paint: { 'fill-color': MAP_COLORS.drawn, 'fill-opacity': 0.08 } }, firstSymbol);
    map.addLayer({ id: 'co-drawn-line', type: 'line', source: 'co', filter: ['==', ['get', 'layer'], 'drawn'], paint: { 'line-color': MAP_COLORS.drawn, 'line-width': 2, 'line-dasharray': [1, 1.5] } }, firstSymbol);
    // Dimension tags: dark pills with white text, as on a site plan.
    const labelLayer = layers.find((l): l is maplibregl.SymbolLayerSpecification => l.type === 'symbol' && Array.isArray(l.layout?.['text-font']));
    const font = (labelLayer?.layout?.['text-font'] as string[] | undefined) ?? ['Open Sans Regular'];
    map.addLayer({
      id: 'co-dims',
      type: 'symbol',
      source: 'co',
      // Only close enough in that the site is larger than its labels.
      minzoom: 16.8,
      filter: ['all', ['==', ['get', 'layer'], 'dim'], ['>=', ['get', 'emph'], 1]],
      layout: {
        'text-field': ['get', 'text'],
        'text-font': font,
        'text-size': ['match', ['get', 'kind'], 'area', 12, 11],
        'text-offset': ['match', ['get', 'kind'], 'area', ['literal', [0, 5.2]], 'height', ['literal', [0, 3]], ['literal', [0, 0]]],
        'icon-image': TEXTURES.pill,
        'icon-text-fit': 'both',
        'icon-text-fit-padding': [3, 7, 3, 7],
        'text-allow-overlap': true,
        'icon-allow-overlap': true,
      },
      paint: {
        'text-color': '#ffffff',
        'icon-opacity': ['match', ['get', 'kind'], 'plot', 0.9, 'area', 0.9, 0.82],
      },
    });
    map.addLayer({ id: 'draft-line', type: 'line', source: 'draft', filter: ['==', ['geometry-type'], 'LineString'], paint: { 'line-color': MAP_COLORS.drawn, 'line-width': 2, 'line-dasharray': [2, 1.5] } });
    map.addLayer({ id: 'draft-pts', type: 'circle', source: 'draft', filter: ['==', ['geometry-type'], 'Point'], paint: { 'circle-radius': 4, 'circle-color': '#ffffff', 'circle-stroke-color': MAP_COLORS.drawn, 'circle-stroke-width': 2 } });
  }

  /** Re-read OSM building footprints in view and mark those under enterprise footprints. */
  function collectCasters(map: MLMap) {
    const p = latest.current;
    const ownRings = p.features.filter((f) => f.siteId && (f.layer === 'existing-buildings' || f.layer === 'proposed-developments' || f.layer === 'development-plots')).map((f) => f.ring);
    casters.current.own = p.features.filter((f) => f.layer === 'existing-buildings' && (p.emphasis[f.id] ?? 1) >= 0 && f.heightM).map((f) => ({ ring: f.ring, heightM: f.heightM ?? 0 }));
    casters.current.plan = p.features.filter((f) => f.layer === 'proposed-developments' && (p.emphasis[f.id] ?? 1) >= 0 && f.heightM).map((f) => ({ ring: f.ring, heightM: f.heightM ?? 0 }));
    if (!map.getSource('osm3d') || map.getZoom() < SHADOW_MIN_ZOOM) {
      casters.current.osm = [];
      return;
    }
    const seen = new Set<string | number>();
    const hidden = new Set<string | number>();
    const osm: ShadowCaster[] = [];
    let features: ReturnType<MLMap["querySourceFeatures"]> = [];
    try {
      features = map.querySourceFeatures('osm3d', { sourceLayer: 'building' });
    } catch {
      features = [];
    }
    for (const f of features) {
      const key = f.id ?? JSON.stringify((f.geometry as Polygon).coordinates?.[0]?.[0]);
      if (seen.has(key)) continue;
      seen.add(key);
      const heightM = Number(f.properties?.render_height ?? FALLBACK_HEIGHT_M);
      const rings: LonLat[][] =
        f.geometry.type === 'Polygon' ? [f.geometry.coordinates[0] as LonLat[]] : f.geometry.type === 'MultiPolygon' ? f.geometry.coordinates.map((poly: number[][][]) => poly[0] as LonLat[]) : [];
      for (const ring of rings) {
        if (ownRings.some((own) => pointInRing(ringCentroid(ring), own))) {
          if (f.id != null) hidden.add(f.id);
          continue;
        }
        if (osm.length < MAX_OSM_CASTERS) osm.push({ ring, heightM });
      }
    }
    casters.current.osm = osm;
    const ids = [...hidden];
    if (ids.join() !== hiddenOsm.current.join()) {
      hiddenOsm.current = ids;
      syncOsmFilter(map);
    }
  }

  function syncOsmFilter(map: MLMap) {
    if (!map.getLayer('osm-buildings')) return;
    const filter: maplibregl.FilterSpecification = hiddenOsm.current.length ? ['all', OSM_BASE_FILTER, ['!', ['in', ['id'], ['literal', hiddenOsm.current]]]] : OSM_BASE_FILTER;
    for (const id of ['osm-buildings', 'osm-roofs']) map.setFilter(id, filter);
  }

  function updateShadows(map: MLMap) {
    const p = latest.current;
    const center = map.getCenter();
    const sun = sunPosition(p.sunAt, [center.lng, center.lat]);
    const showOsm = p.layers['osm-buildings'];
    const on = p.shadows !== false && p.imagery !== true;
    (map.getSource('sun-shadows') as GeoJSONSource | undefined)?.setData(shadowCollection(on ? [...(showOsm ? casters.current.osm : []), ...(p.layers['existing-buildings'] ? casters.current.own : [])] : [], sun));
    (map.getSource('sun-shadows-plan') as GeoJSONSource | undefined)?.setData(shadowCollection(on && p.layers['proposed-developments'] ? casters.current.plan : [], sun));
    // Fade with the sun: full colour from about 12° up, ground colour at the horizon.
    const k = shadowStrength(sun.altitudeDeg);
    const own = mixHex(SHADOW_GROUND, MAP_COLORS.shadow, k);
    const plan = mixHex(SHADOW_GROUND, MAP_COLORS.shadowPlanned, k);
    map.setPaintProperty('sun-shadows', 'fill-color', own);
    map.setPaintProperty('sun-shadows-edge', 'line-color', own);
    map.setPaintProperty('sun-shadows-plan', 'fill-color', plan);
    map.setPaintProperty('sun-shadows-plan-edge', 'line-color', plan);
    applyLight(map, sun);
  }

  function applyLight(map: MLMap, sun: SunPosition) {
    const up = sun.altitudeDeg >= MIN_SUN_ALTITUDE_DEG;
    const k = shadowStrength(sun.altitudeDeg);
    map.setLight({
      anchor: 'map',
      // Warm, soft light near sunrise and sunset; neutral and strong by day.
      color: up ? mixHex('#ffe8cc', '#fffaf2', k) : '#e4e9f0',
      // Strong enough that sunlit and shaded walls read clearly apart.
      intensity: up ? 0.35 + 0.2 * k : 0.3,
      position: [1.3, sun.azimuthDeg, Math.min(88, Math.max(10, 90 - sun.altitudeDeg))],
    });
  }

  function syncAll(map: MLMap) {
    const p = latest.current;
    (map.getSource('co') as GeoJSONSource | undefined)?.setData(featureCollection(p.features, p.drawnSites, p.emphasis));
    const vis = (on: boolean) => (on ? 'visible' : 'none');
    const photo = p.imagery === true;
    map.setLayoutProperty('imagery', 'visibility', vis(photo));
    for (const id of basemapAreas.current) map.setLayoutProperty(id, 'visibility', vis(!photo));
    // Roads stay as a faint guide over the photo.
    for (const id of roadLayers.current) map.setPaintProperty(id, 'line-opacity', photo ? 0.35 : 1);
    for (const id of ['osm-buildings', 'osm-roofs']) map.setLayoutProperty(id, 'visibility', vis(p.layers['osm-buildings'] && !photo));
    // Over the photo, buildings are smooth solid blocks; plots keep their edge without the hatch.
    const buildingsOn = p.layers['existing-buildings'] || p.layers['proposed-developments'];
    for (const id of ['co-photo-walls', 'co-photo-roofs', 'co-photo-line']) map.setLayoutProperty(id, 'visibility', vis(photo && buildingsOn));
    for (const id of ['co-extrude', 'co-roofs']) map.setLayoutProperty(id, 'visibility', vis(p.layers['existing-buildings'] && !photo));
    for (const id of ['co-ghost', 'co-ghost-roofs']) map.setLayoutProperty(id, 'visibility', vis(p.layers['proposed-developments'] && !photo));
    for (const id of ['co-plot-line', 'co-plot-corners', 'co-dims']) map.setLayoutProperty(id, 'visibility', vis(p.layers['development-plots']));
    for (const id of ['co-plot-tint', 'co-plot-fill']) map.setLayoutProperty(id, 'visibility', vis(p.layers['development-plots'] && !photo));
    const zoneLayers: string[] = [p.layers.zones && 'zones', p.layers['solar-resource'] && 'solar-resource'].filter(Boolean) as string[];
    for (const id of ['co-zone-fill', 'co-zone-line']) map.setFilter(id, ['in', ['get', 'layer'], ['literal', zoneLayers]]);
    map.setFilter('co-halo', ['in', ['get', 'id'], ['literal', p.selectedIds]]);
    map.setFilter('co-outline', ['in', ['get', 'id'], ['literal', p.selectedIds]]);
    syncMarkers(map);
  }

  function syncMarkers(map: MLMap) {
    const p = latest.current;
    const refs = markerRefs.current;
    const activeIds = new Set(p.markers.map((m) => m.id));
    for (const [id, ref] of refs) {
      if (!activeIds.has(id)) {
        ref.marker.remove();
        refs.delete(id);
      }
    }
    for (const m of p.markers) {
      let ref = refs.get(m.id);
      if (!ref) {
        const el = document.createElement('button');
        el.type = 'button';
        el.className = 'solar-factory-marker';
        el.addEventListener('click', (e) => {
          e.stopPropagation();
          latest.current.onMarkerClick(m.id);
        });
        ref = { el, marker: new maplibregl.Marker({ element: el, anchor: 'bottom', offset: [0, -6] }).setLngLat(m.anchor).addTo(map) };
        refs.set(m.id, ref);
      } else {
        ref.marker.setLngLat(m.anchor);
      }
      ref.el.textContent = m.planned ? `${m.code} · planned` : m.code;
      ref.el.dataset.emphasis = m.emphasis;
      ref.el.dataset.planned = m.planned ? 'true' : 'false';
      ref.el.setAttribute('aria-label', `Select ${m.code}`);
      ref.el.style.display = m.emphasis === 'hidden' ? 'none' : '';
    }
  }

  // Data, layers, selection and filters.
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !ready.current) return;
    syncAll(map);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [props.features, props.drawnSites, props.layers, props.emphasis, props.selectedIds, props.markers, props.imagery]);

  // Re-collect shadow casters only when building geometry or layer visibility changes (not on marker/selection clicks).
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !ready.current) return;
    collectCasters(map);
    updateShadows(map);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [props.features, props.drawnSites, props.layers, props.imagery]);

  const lastShadowUpdateRef = useRef(0);
  const shadowTimerRef = useRef<number | null>(null);

  // Clean up any pending trailing shadow timer on unmount.
  useEffect(() => {
    return () => {
      if (shadowTimerRef.current !== null) {
        window.clearTimeout(shadowTimerRef.current);
        shadowTimerRef.current = null;
      }
    };
  }, []);

  // Sun time: true leading + trailing 48ms throttle so continuous playback updates smoothly.
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !ready.current) return;
    const now = performance.now();
    const elapsed = now - lastShadowUpdateRef.current;
    if (elapsed >= 48) {
      if (shadowTimerRef.current !== null) {
        window.clearTimeout(shadowTimerRef.current);
        shadowTimerRef.current = null;
      }
      lastShadowUpdateRef.current = now;
      updateShadows(map);
    } else if (shadowTimerRef.current === null) {
      shadowTimerRef.current = window.setTimeout(() => {
        shadowTimerRef.current = null;
        const m = mapRef.current;
        if (!m || !ready.current) return;
        lastShadowUpdateRef.current = performance.now();
        updateShadows(m);
      }, 48 - elapsed);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [props.sunAt, props.shadows]);

  // Draft polygon and measuring line.
  useEffect(() => {
    const map = mapRef.current;
    const src = map?.getSource('draft') as GeoJSONSource | undefined;
    if (!src) return;
    const pts = props.pointerMode === 'measure' ? props.measure : props.draft;
    const line = props.pointerMode === 'draw' && pts.length > 2 ? [...pts, pts[0]] : pts;
    src.setData({
      type: 'FeatureCollection',
      features: [
        ...(line.length > 1 ? [{ type: 'Feature' as const, properties: {}, geometry: { type: 'LineString' as const, coordinates: line } }] : []),
        ...pts.map((c) => ({ type: 'Feature' as const, properties: {}, geometry: { type: 'Point' as const, coordinates: c } })),
      ],
    });
  }, [props.draft, props.measure, props.pointerMode]);

  // Fly to a factory or fit a set of factories.
  useEffect(() => {
    const map = mapRef.current;
    const f = props.fly;
    if (!map || !f) return;
    const padding = overlayPadding(map.getContainer());
    if (f.bounds && f.focus) map.fitBounds(f.bounds, { padding: withMargin(padding, map.getContainer(), FOCUS_SITE_SHARE), maxZoom: FOCUS_MAX_ZOOM, pitch: map.getPitch(), bearing: map.getBearing(), duration: 1400 });
    else if (f.bounds) map.fitBounds(f.bounds, { padding, maxZoom: 16, duration: 1200 });
    else if (f.center) map.flyTo({ center: f.center, zoom: f.zoom ?? 16.5, padding, duration: 1400 });
  }, [props.fly]);

  // View commands: top, tilt, rotate, orbit, north.
  useEffect(() => {
    const map = mapRef.current;
    const c = props.camera;
    if (!map || !c) return;
    if (c.kind !== 'orbit' && orbit.current) {
      cancelAnimationFrame(orbit.current);
      orbit.current = null;
    }
    if (c.kind === 'top') map.easeTo({ pitch: 0, duration: 700 });
    else if (c.kind === 'tilt') map.easeTo({ pitch: TILT_PITCH, duration: 700 });
    else if (c.kind === 'north') map.easeTo({ bearing: 0, duration: 700 });
    else if (c.kind === 'rotate') map.easeTo({ bearing: map.getBearing() + c.deg, duration: 700 });
    else if (c.kind === 'orbit') {
      if (orbit.current) cancelAnimationFrame(orbit.current);
      orbit.current = null;
      if (c.on) {
        if (map.getPitch() < 20) map.easeTo({ pitch: TILT_PITCH, duration: 600 });
        const step = () => {
          map.setBearing(map.getBearing() + 0.15);
          orbit.current = requestAnimationFrame(step);
        };
        orbit.current = requestAnimationFrame(step);
      }
    }
  }, [props.camera]);

  return (
    <div className="absolute inset-0">
      {/* Inline position: the map library's own stylesheet sets position: relative on this element. */}
      <div ref={container} style={{ position: 'absolute', inset: 0 }} aria-label="Factory map" role="region" />
    </div>
  );
}
