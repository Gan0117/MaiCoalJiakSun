/**
 * Factory map UI state. Basemap style, analytical layers, filters and
 * selection are independent: changing one never resets the others.
 */
import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';
import type { LonLat } from '@/domain/geometry/polygon';
import { DEFAULT_FILTER, type FactoryFilter } from '@/domain/enterprise/factories';
import { migrateUserSite, withBuildingHeight, type UserSite } from '@/domain/sites/userSite';
import { registerReset, safeStorage, STORAGE_PREFIX } from './reset';

export type LayerId = 'existing-buildings' | 'development-plots' | 'proposed-developments' | 'zones' | 'solar-resource' | 'land-use' | 'flood' | 'regional-aggregate' | 'osm-buildings';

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
/** 'dark-roads' is only used by the Studio's site view; the factory map offers the other three. */
export type MapStyleId = '3d' | 'dark-roads' | 'light' | 'satellite';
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
  view3d: boolean;
  mapStyle: MapStyleId;
  /** Factory emphasised on the map (null = all factories). */
  selectedFactoryId: string | null;
  factoryFilter: FactoryFilter;
  /** Last camera, restored when returning to the map. */
  camera: MapCamera | null;
  siteDesign: SiteDesignOptions;
  /** Factories the user defined in the Site Editor. */
  userSites: UserSite[];
  /** Scenario heights for demo buildings changed in the Site Editor, by map feature ID (metres). */
  heightOverrides: Record<string, number>;
  addUserSite: (s: UserSite) => void;
  removeUserSite: (id: string) => void;
  /** Replace a saved site with an edited version (same ID). */
  updateUserSite: (s: UserSite) => void;
  /** Change a user site's building height; saved on the record. */
  setUserSiteHeight: (id: string, heightM: number) => void;
  setHeight: (featureId: string, heightM: number | null) => void;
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
  multiSelectIds: [] as string[],
  multiSelectMode: false,
  drawnSites: [] as DrawnSite[],
  view3d: true,
  mapStyle: '3d' as MapStyleId,
  selectedFactoryId: null,
  factoryFilter: DEFAULT_FILTER,
  camera: null,
  siteDesign: DEFAULT_SITE_DESIGN,
  userSites: [] as UserSite[],
  heightOverrides: {} as Record<string, number>,
};

export const useGis = create<GisState>()(
  persist(
    (set) => ({
      ...initial,
      addUserSite: (site) => set((s) => ({ userSites: [...s.userSites, site], selectedFactoryId: site.id })),
      updateUserSite: (site) => set((s) => ({ userSites: s.userSites.map((x) => (x.id === site.id ? site : x)), selectedFactoryId: site.id })),
      removeUserSite: (id) =>
        set((s) => ({
          userSites: s.userSites.filter((x) => x.id !== id),
          heightOverrides: Object.fromEntries(Object.entries(s.heightOverrides).filter(([k]) => !k.startsWith(`${id}-`))),
          selectedFactoryId: s.selectedFactoryId === id ? null : s.selectedFactoryId,
          selectedFeatureId: s.selectedFeatureId?.startsWith(`${id}-`) ? null : s.selectedFeatureId,
        })),
      setUserSiteHeight: (id, heightM) => set((s) => ({ userSites: s.userSites.map((x) => (x.id === id ? withBuildingHeight(x, heightM) : x)) })),
      setHeight: (featureId, heightM) =>
        set((s) => {
          const next = { ...s.heightOverrides };
          if (heightM == null) delete next[featureId];
          else next[featureId] = heightM;
          return { heightOverrides: next };
        }),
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
      setView3d: (view3d) => set({ view3d }),
      setMapStyle: (mapStyle) => set({ mapStyle, view3d: mapStyle === '3d' }),
      selectFactory: (selectedFactoryId, featureId) =>
        set((s) => ({ selectedFactoryId, selectedFeatureId: selectedFactoryId ? (featureId ?? s.selectedFeatureId) : null })),
      setFactoryFilter: (f) => set((s) => ({ factoryFilter: { ...s.factoryFilter, ...f } })),
      resetFactoryFilter: () => set({ factoryFilter: DEFAULT_FILTER }),
      setSiteDesign: (o) => set((s) => ({ siteDesign: { ...s.siteDesign, ...o } })),
      setCamera: (camera) => set({ camera }),
    }),
    {
      name: `${STORAGE_PREFIX}gis`,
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
        userSites: s.userSites,
        heightOverrides: s.heightOverrides,
      }),
      // Fill options added later from defaults while keeping the user's saved choices.
      merge: (persisted, current) => {
        const p = (persisted ?? {}) as Partial<GisState>;
        // Styles that no longer exist (the dark road map) fall back to the Site Editor.
        const mapStyle = p.mapStyle && !MAP_STYLES.includes(p.mapStyle) ? 'light' : (p.mapStyle ?? current.mapStyle);
        // User sites are versioned records: upgrade older shapes, drop unreadable ones.
        const userSites = Array.isArray(p.userSites) ? p.userSites.map(migrateUserSite).filter((x): x is UserSite => x !== null) : current.userSites;
        return { ...current, ...p, mapStyle, userSites, layers: { ...DEFAULT_LAYERS, ...(p.layers ?? {}) }, siteDesign: { ...DEFAULT_SITE_DESIGN, ...(p.siteDesign ?? {}) } };
      },
    },
  ),
);

registerReset('gis', () => useGis.setState({ ...initial }));
