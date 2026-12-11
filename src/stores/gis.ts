/**
 * Factory map UI state. Basemap style, analytical layers, filters and
 * selection are independent: changing one never resets the others.
 */
import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';
import type { LonLat } from '@/domain/geometry/polygon';
import { DEFAULT_FILTER, type FactoryFilter } from '@/domain/enterprise/factories';

export type LayerId = 'existing-buildings' | 'development-plots' | 'proposed-developments' | 'zones' | 'solar-resource' | 'land-use' | 'flood' | 'osm-buildings';

export const DEFAULT_LAYERS: Record<LayerId, boolean> = {
  'existing-buildings': true,
  'development-plots': true,
  'proposed-developments': true,
  zones: false,
  'solar-resource': false,
  'land-use': false,
  flood: false,
  'osm-buildings': true,
};

/** Basemap presentation; independent from analytical layers. */
export type MapStyleId = '3d' | 'light' | 'satellite';
const MAP_STYLES: MapStyleId[] = ['3d', 'light', 'satellite'];

/** 3D environment overlays; read by the 3D map. */
export interface SiteDesignOptions {
  models: boolean;
  solarAccess: boolean;
  panels: boolean;
  dimensions: boolean;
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
  mapStyle: MapStyleId;
  /** Factory emphasised on the map (null = all factories). */
  selectedFactoryId: string | null;
  factoryFilter: FactoryFilter;
  /** Last camera, restored when returning to the map. */
  camera: MapCamera | null;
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
}

export const useGis = create<GisState>()(
  persist(
    (set) => ({
      layers: DEFAULT_LAYERS,
      selectedFeatureId: null,
      multiSelectIds: [],
      multiSelectMode: false,
      drawnSites: [],
      mapStyle: '3d',
      selectedFactoryId: null,
      factoryFilter: DEFAULT_FILTER,
      camera: null,
      siteDesign: DEFAULT_SITE_DESIGN,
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
      // Style is presentation only: it never touches layers, selection or filters.
      setMapStyle: (mapStyle) => set({ mapStyle }),
      selectFactory: (selectedFactoryId, featureId) =>
        set((s) => ({ selectedFactoryId, selectedFeatureId: selectedFactoryId ? (featureId ?? s.selectedFeatureId) : null })),
      setFactoryFilter: (f) => set((s) => ({ factoryFilter: { ...s.factoryFilter, ...f } })),
      resetFactoryFilter: () => set({ factoryFilter: DEFAULT_FILTER }),
      setSiteDesign: (o) => set((s) => ({ siteDesign: { ...s.siteDesign, ...o } })),
      setCamera: (camera) => set({ camera }),
    }),
    {
      name: 'maicoaljiaksun:gis',
      storage: createJSONStorage(() => localStorage),
      partialize: (s) => ({
        layers: s.layers,
        drawnSites: s.drawnSites,
        mapStyle: s.mapStyle,
        selectedFactoryId: s.selectedFactoryId,
        selectedFeatureId: s.selectedFeatureId,
        factoryFilter: s.factoryFilter,
        camera: s.camera,
        siteDesign: s.siteDesign,
      }),
      // Fill options added later from defaults while keeping the user's saved choices.
      merge: (persisted, current) => {
        const p = (persisted ?? {}) as Partial<GisState>;
        // Styles that no longer exist (the dark road map) fall back to the light map.
        const mapStyle = p.mapStyle && !MAP_STYLES.includes(p.mapStyle) ? 'light' : (p.mapStyle ?? current.mapStyle);
        return { ...current, ...p, mapStyle, layers: { ...DEFAULT_LAYERS, ...(p.layers ?? {}) }, siteDesign: { ...DEFAULT_SITE_DESIGN, ...(p.siteDesign ?? {}) } };
      },
    },
  ),
);
