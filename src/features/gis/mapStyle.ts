/**
 * GIS basemaps (spec §5.1). Open, keyless sources only (NFR-030): CARTO
 * vector styles + OpenFreeMap (OpenMapTiles) buildings for 3D context.
 * Attribution is preserved (NFR-031).
 *
 * Basemap presentation is separate from analytical layers: switching style
 * never changes layers, selection, filters or scenario state.
 */
import type { MapStyleId } from '@/stores/gis';

export const DARK_STYLE_URL = 'https://basemaps.cartocdn.com/gl/dark-matter-gl-style/style.json';
export const LIGHT_STYLE_URL = 'https://basemaps.cartocdn.com/gl/positron-gl-style/style.json';
/** Kept for existing imports. */
export const BASEMAP_STYLE_URL = DARK_STYLE_URL;
export const OSM_BUILDINGS_TILEJSON = 'https://tiles.openfreemap.org/planet';
export const BASEMAP_ATTRIBUTION =
  '© <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">OpenStreetMap</a> contributors · © <a href="https://carto.com/attributions" target="_blank" rel="noreferrer">CARTO</a> · <a href="https://openfreemap.org" target="_blank" rel="noreferrer">OpenFreeMap</a>';

/**
 * Satellite imagery needs a licensed, configured source. None ships with
 * the prototype, so the option is shown as unavailable unless a style URL
 * is provided via VITE_SATELLITE_STYLE_URL (with its own attribution).
 */
const SATELLITE_STYLE_URL: string | undefined = import.meta.env.VITE_SATELLITE_STYLE_URL || undefined;

export interface BasemapOption {
  id: MapStyleId;
  label: string;
  description: string;
  url: string | null;
  /** Reason the option cannot be used, if any. */
  unavailable?: string;
  /** Show 3D extrusions and pitch. */
  threeD: boolean;
}

export const BASEMAPS: BasemapOption[] = [
  { id: '3d', label: '3D environment', description: 'Daylight pitched view: OSM buildings and landcover, factory 3D models and roof design', url: LIGHT_STYLE_URL, threeD: true },
  { id: 'dark-roads', label: 'Dark road network', description: 'Roads and boundaries emphasised, buildings hidden', url: DARK_STYLE_URL, threeD: false },
  { id: 'light', label: 'Clean light map', description: 'Flat, light reference map', url: LIGHT_STYLE_URL, threeD: false },
  {
    id: 'satellite',
    label: 'Satellite',
    description: 'Aerial imagery',
    url: SATELLITE_STYLE_URL ?? null,
    threeD: false,
    unavailable: SATELLITE_STYLE_URL ? undefined : 'No licensed satellite imagery source is configured for this prototype.',
  },
];

export function basemap(id: MapStyleId): BasemapOption {
  const b = BASEMAPS.find((x) => x.id === id);
  return b && !b.unavailable ? b : BASEMAPS[0];
}

/** Map layer palette — lime for selected/primary, distinct dashes for SIMULATED. */
export const MAP_COLORS = {
  existing: '#7cf04a',
  plot: '#f5b544',
  proposed: '#5aa9ff',
  zone: '#b48cff',
  solar: '#ffd166',
  regional: '#ff7a59',
  drawn: '#ffffff',
  selected: '#d9ff3f',
  osmBuilding: '#2a332e',
  osmBuildingDay: '#d9dcdf',
  dimmed: '#56625c',
};

export const STYLE_TIMEOUT_MS = 9000;
