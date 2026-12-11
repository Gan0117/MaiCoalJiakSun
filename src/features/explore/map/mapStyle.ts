/**
 * Basemap options offered by the map source picker, and the layer palette
 * used by the legend swatches. Basemap presentation is separate from the
 * analytical layers: switching style never changes layers, selection or
 * filters. The map canvases themselves are built separately.
 */
import type { MapStyleId } from '@/stores/gis';

/**
 * Satellite imagery needs a licensed, configured source. None ships with the
 * prototype, so the option is shown as unavailable unless a style URL is
 * provided via VITE_SATELLITE_STYLE_URL (with its own attribution).
 */
const SATELLITE_CONFIGURED = Boolean(import.meta.env.VITE_SATELLITE_STYLE_URL);

export interface BasemapOption {
  id: MapStyleId;
  label: string;
  description: string;
  /** Reason the option cannot be used, if any. */
  unavailable?: string;
  /** Pitched 3D environment rather than a flat map. */
  threeD: boolean;
}

export const BASEMAPS: BasemapOption[] = [
  { id: '3d', label: '3D environment', description: 'Daylight pitched view: OSM buildings and landcover, factory 3D models and roof design', threeD: true },
  { id: 'dark-roads', label: 'Dark road network', description: 'Roads and boundaries emphasised, buildings hidden', threeD: false },
  { id: 'light', label: 'Clean light map', description: 'Flat, light reference map', threeD: false },
  {
    id: 'satellite',
    label: 'Satellite',
    description: 'Aerial imagery',
    threeD: false,
    unavailable: SATELLITE_CONFIGURED ? undefined : 'No licensed satellite imagery source is configured for this prototype.',
  },
];

export function basemap(id: MapStyleId): BasemapOption {
  const b = BASEMAPS.find((x) => x.id === id);
  return b && !b.unavailable ? b : BASEMAPS[0];
}

/** Map layer palette: lime for selected/primary, distinct colours per layer. */
export const MAP_COLORS = {
  existing: '#7cf04a',
  plot: '#f5b544',
  proposed: '#5aa9ff',
  zone: '#b48cff',
  solar: '#ffd166',
  drawn: '#ffffff',
  selected: '#d9ff3f',
  dimmed: '#56625c',
};
