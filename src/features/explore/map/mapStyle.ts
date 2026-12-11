/**
 * Basemap options offered by the map source picker, their open, keyless
 * sources, and the colours of the map layers. Basemap presentation is
 * separate from the analytical layers: switching style never changes
 * layers, selection or filters.
 */
import type { MapStyleId } from '@/stores/gis';

/** CARTO Positron vector style: light, quiet reference map. */
export const LIGHT_STYLE_URL = 'https://basemaps.cartocdn.com/gl/positron-gl-style/style.json';
/**
 * Aerial imagery for the Satellite view: Esri World Imagery raster tiles,
 * credited in the map views menu. Requested up to zoom 18, which covers Johor everywhere, and stretched beyond (some places have no zoom-19 tiles and get a placeholder).
 */
export const SATELLITE_TILES = 'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}';
export const SATELLITE_MAX_ZOOM = 18;
export const SATELLITE_CREDIT = 'Imagery © Esri, Maxar, Earthstar Geographics';

/** OpenFreeMap (OpenMapTiles schema) for OSM building footprints and heights. */
export const OSM_BUILDINGS_TILEJSON = 'https://tiles.openfreemap.org/planet';

export interface BasemapOption {
  id: MapStyleId;
  label: string;
  description: string;
  /** Reason the option cannot be used, if any. */
  unavailable?: string;
  /** Detailed 3D environment (factory models and roof design). */
  threeD: boolean;
  /** Offers the 2D top view and the tilted 3D view with building blocks. */
  tilt: boolean;
}

export const BASEMAPS: BasemapOption[] = [
  { id: '3d', label: '3D environment', description: 'Daylight pitched view: OSM buildings and landcover, factory 3D models and roof design', threeD: true, tilt: true },
  { id: 'light', label: 'Site Editor', description: 'Define and check factory sites: boundaries, buildings, heights and sun shadows', threeD: false, tilt: true },
  { id: 'satellite', label: 'Satellite', description: 'Aerial imagery with roads and place names; factory sites drawn on top', threeD: false, tilt: true },
];

export function basemap(id: MapStyleId): BasemapOption {
  const b = BASEMAPS.find((x) => x.id === id);
  return b && !b.unavailable ? b : BASEMAPS[0];
}

/** Layer palette for the light map: teal for the enterprise, amber for plans. */
export const MAP_COLORS = {
  existing: '#45977e',
  selected: '#1f5c49',
  plot: '#b5762a',
  plotTint: '#f7efe2',
  plannedRoof: '#f3e8d3',
  plannedRoofSelected: '#ecd6ad',
  proposed: '#45977e',
  zone: '#7f77dd',
  solar: '#ef9f27',
  drawn: '#303033',
  dimmed: '#9aa39e',
  roof: '#eeede9',
  roofTower: '#d5dbe0',
  shadow: '#b9beb4',
  shadowPlanned: '#d3d7cf',
};

/** Tilt of the 3D view, degrees. */
export const TILT_PITCH = 55;
export const STYLE_TIMEOUT_MS = 12000;
