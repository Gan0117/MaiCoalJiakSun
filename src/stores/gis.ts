/**
 * GIS UI state (FR-004/005/009). Layer toggles never clear the selection.
 */
import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';
import type { LonLat } from '@/domain/geometry/polygon';
import { DEFAULT_FILTER, type FactoryFilter } from '@/domain/enterprise/factories';
import { registerReset, safeStorage, STORAGE_PREFIX } from './reset';

export type LayerId =
  | 'existing-buildings'
  | 'development-plots'
  | 'proposed-developments'
  | 'zones'
  | 'solar-resource'
  | 'land-use'
  | 'flood'
  | 'regional-aggregate'
  | 'osm-buildings';

export const DEFAULT_LAYERS: Record<LayerId, boolean> = {
  'existing-buildings': true,
  'development-plots': true,
  'proposed-developments': true,
  zones: false,
  'solar-resource': false,
  'land-use': false,
  flood: false,
  'regional-aggregate': false,
  'osm-buildings': true,
};

/** Basemap presentation; independent from analytical layers. */
export type MapStyleId = '3d' | 'dark-roads' | 'light' | 'satellite';

export interface SiteDesignOptions {
  models: boolean;
  solarAccess: boolean;
  panels: boolean;
  dimensions: boolean;
  /** Hi3D trees/palms on OSM vegetation and illustrative site dressing (cars, trucks, planting). */
  scenery: boolean;
}

export const DEFAULT_SITE_DESIGN: SiteDesignOptions = { models: true, solarAccess: false, panels: true, dimensions: true, scenery: true };

export interface MapCamera {
  center: LonLat;
  zoom: number;
  pitch: number;
  bearing: number;
}

export interface DrawnSite {
  id: string;
  ring: LonLat[];
  areaM2: number;
  label: string;
}

interface GisState {
  layers: Record<LayerId, boolean>;
  selectedFeatureId: string | null;
  multiSelectIds: string[];
  multiSelectMode: boolean;
  drawnSites: DrawnSite[];
  view3d: boolean;
  mapStyle: MapStyleId;
  /** Factory emphasised on the enterprise map (null = all factories). */
  selectedFactoryId: string | null;
  factoryFilter: FactoryFilter;
  /** Last camera, restored when returning from the Studio. */
  camera: MapCamera | null;
  /** 3D environment: models and roof design overlays. */
  siteDesign: SiteDesignOptions;
  setSiteDesign: (o: Partial<SiteDesignOptions>) => void;
  setMapStyle: (s: MapStyleId) => void;
  selectFactory: (id: string | null, featureId?: string | null) => void;
  setFactoryFilter: (f: Partial<FactoryFilter>) => void;
  resetFactoryFilter: () => void;
  setCamera: (c: MapCamera) => void;
  toggleLayer: (id: LayerId) => void;
  select: (id: string | null) => void;
  toggleMulti: (id: string) => void;
  setMultiSelectMode: (v: boolean) => void;
  clearSelection: () => void;
  addDrawnSite: (s: DrawnSite) => void;
  removeDrawnSite: (id: string) => void;
  setView3d: (v: boolean) => void;
}

const initial = {
  layers: DEFAULT_LAYERS,
  selectedFeatureId: null,
  multiSelectIds: [],
  multiSelectMode: false,
  drawnSites: [],
  view3d: true,
  mapStyle: '3d' as MapStyleId,
  selectedFactoryId: null,
  factoryFilter: DEFAULT_FILTER,
  camera: null,
  siteDesign: DEFAULT_SITE_DESIGN,
};

export const useGis = create<GisState>()(
  persist(
    (set) => ({
      ...initial,
      toggleLayer: (id) => set((s) => ({ layers: { ...s.layers, [id]: !s.layers[id] } })),
      select: (selectedFeatureId) => set({ selectedFeatureId }),
      toggleMulti: (id) =>
        set((s) => ({
          multiSelectIds: s.multiSelectIds.includes(id) ? s.multiSelectIds.filter((x) => x !== id) : [...s.multiSelectIds, id],
        })),
      setMultiSelectMode: (multiSelectMode) => set({ multiSelectMode, multiSelectIds: [] }),
      clearSelection: () => set({ selectedFeatureId: null, selectedFactoryId: null, multiSelectIds: [] }),
      addDrawnSite: (site) => set((s) => ({ drawnSites: [...s.drawnSites, site], selectedFeatureId: site.id })),
      removeDrawnSite: (id) =>
        set((s) => ({ drawnSites: s.drawnSites.filter((d) => d.id !== id), selectedFeatureId: s.selectedFeatureId === id ? null : s.selectedFeatureId })),
      setView3d: (view3d) => set({ view3d }),
      // Style is presentation only: it never touches layers, selection or filters.
      setMapStyle: (mapStyle) => set({ mapStyle, view3d: mapStyle === '3d' }),
      selectFactory: (selectedFactoryId, featureId) =>
        set((s) => ({ selectedFactoryId, selectedFeatureId: selectedFactoryId ? (featureId ?? s.selectedFeatureId) : null })),
      setFactoryFilter: (f) => set((s) => ({ factoryFilter: { ...s.factoryFilter, ...f } })),
      resetFactoryFilter: () => set({ factoryFilter: DEFAULT_FILTER }),
      setSiteDesign: (o) => set((s) => ({ siteDesign: { ...s.siteDesign, ...o } })),
      setCamera: (camera) => set({ camera }),
    }),
    {
      name: `${STORAGE_PREFIX}p01:gis`,
      storage: createJSONStorage(() => safeStorage),
      partialize: (s) => ({
        layers: s.layers,
        view3d: s.view3d,
        drawnSites: s.drawnSites,
        mapStyle: s.mapStyle,
        selectedFactoryId: s.selectedFactoryId,
        selectedFeatureId: s.selectedFeatureId,
        factoryFilter: s.factoryFilter,
        camera: s.camera,
        siteDesign: s.siteDesign,
      }),
      // Fill missing options from defaults while preserving the user's saved layer choices.
      merge: (persisted, current) => {
        const p = (persisted ?? {}) as Partial<GisState>;
        return { ...current, ...p, siteDesign: { ...DEFAULT_SITE_DESIGN, ...(p.siteDesign ?? {}) } };
      },
    },
  ),
);

registerReset('p01:gis', () => useGis.setState({ ...initial }));
