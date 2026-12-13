/**
 * Enterprise factory map. Highlights every factory of the enterprise, filters
 * and searches them, and opens a selected factory's summary and Studio.
 *
 * Basemap style, analytical layers, filters and selection are independent:
 * changing one never resets the others. The light Map basemap is live: top
 * or tilted view, building blocks and ground shadows for a Malaysia date and
 * time. The 3D environment shows the Hi3D factory models and roof designs;
 * the offline schematic map is not built yet and shows an empty canvas.
 */
import { lazy, Suspense, useEffect, useMemo, useRef, useState } from 'react';
import { useShallow } from 'zustand/react/shallow';
import { useNavigate } from 'react-router-dom';
import {
  Box,
  Building,
  ChevronDown,
  Compass,
  Eraser,
  Expand,
  Factory as FactoryIcon,
  LocateFixed,
  MousePointerClick,
  Orbit,
  PanelLeftClose,
  PanelLeftOpen,
  PencilLine,
  RotateCcw,
  RotateCw,
  Ruler,
  Scan,
  Search,
  Square,
  WifiOff,
  Plus,
  X,
} from 'lucide-react';
import { distanceM, openRing, ringAreaM2, validatePolygon, type LonLat } from '@/domain/geometry/polygon';
import { summarisePortfolio } from '@/domain/portfolio/summary';
import { FACTORIES, factoryBounds, factoryForFeature, filterFactories, isFilterActive, SOLAR_LABEL, STATE_LABEL, type Factory } from '@/domain/enterprise/factories';
import { useGis, type DrawnSite, type LayerId } from '@/stores/gis';
import { Page } from '@/components/layout/Page';
import { Button } from '@/components/ui/Button';
import { Dialog } from '@/components/ui/Dialog';
import { SegmentedControl, TextInput } from '@/components/ui/Field';
import { cn } from '@/components/ui/cn';
import { useT } from '@/i18n';
import { useSession } from '@/stores/session';
import { TOUR_STEPS } from '@/components/layout/GuidedTour';
import { MAP_DEFAULTS, MAP_FEATURES, type MapFeature } from './data/mapFeatures';
import { siteDesignFor } from './data/siteDesign';
import { BasemapControl } from './map/BasemapControl';
import { MapCanvasPlaceholder } from './map/MapCanvasPlaceholder';
import { Environment3D } from './map/Environment3D';
import { basemap, MAP_COLORS } from './map/mapStyle';
import type { CameraCommand, FactoryMarker, FeatureEmphasis, FlyTarget } from './map/MapView';

const MapView = lazy(() => import('./map/MapView').then((m) => ({ default: m.MapView })));
import { SunControl } from './map/SunControl';
import { daylightMinutes, instantFromMyt, mytNow, sunPosition, type MytTime } from './map/sun';
import { FactorySummary } from './panels/FactorySummary';
import { SitePanel } from './panels/SitePanel';
import { AddFactoryPanel, type AddFactoryDraft } from './panels/AddFactoryPanel';
import { createUserSite, ringInside, type UserSite } from '@/domain/sites/userSite';
import { siteFigures } from '@/domain/sites/siteFigures';
import { userFactory, userSiteFeatures } from './data/userSites';

/** Factory the Site Editor opens on. */
const SITE_EDITOR_ENTRY_FACTORY = 'FAC-02';
/** Factory the 3D environment opens on; the map itself always opens in 3D. */
const ENVIRONMENT_ENTRY_FACTORY = 'FAC-01';

/** Analytical layers backed by the synthetic, labelled map features. */
export const LAYER_META: { id: LayerId; label: string; color: string; note?: string; disabled?: boolean }[] = [
  { id: 'existing-buildings', label: 'Existing buildings', color: MAP_COLORS.existing },
  { id: 'development-plots', label: 'Development plots', color: MAP_COLORS.plot },
  { id: 'proposed-developments', label: 'Proposed developments', color: MAP_COLORS.proposed },
  { id: 'zones', label: 'Industrial zones (schematic)', color: MAP_COLORS.zone },
  { id: 'solar-resource', label: 'Solar potential', color: MAP_COLORS.solar, note: 'Demo / assumed' },
  { id: 'osm-buildings', label: 'OSM building context', color: '#5b6b62', note: 'Buildings and their shadows' },
  { id: 'land-use', label: 'Land use', color: '#8aa', note: 'No authorised source', disabled: true },
  { id: 'flood', label: 'Flood risk', color: '#5af', note: 'No authorised source', disabled: true },
];

/** Datasets requested for the map that have no authorised source yet. Never shown with invented values. */
const UNAVAILABLE_DATASETS: { label: string; reason: string }[] = [
  { label: 'Population', reason: 'No authorised population dataset loaded' },
  { label: 'Energy demand', reason: 'Needs assessed evidence per factory; not mapped' },
];

const SITE_DESIGN_TOGGLES = [
  ['models', 'Hi3D models'],
  ['solarAccess', 'Solar access'],
  ['panels', 'Panels'],
  ['dimensions', 'Dimensions'],
  ['scenery', '3D scenery'],
] as const;

/** Zoom level from which the 3D environment shows factory models and roof designs. */
const SITE_MIN_ZOOM = 16;

export default function FactoryMapPage() {
  const t = useT();
  const navigate = useNavigate();
  const gis = useGis(useShallow((s) => ({
    userSites: s.userSites,
    heightOverrides: s.heightOverrides,
    factoryFilter: s.factoryFilter,
    selectedFactoryId: s.selectedFactoryId,
    selectedFeatureId: s.selectedFeatureId,
    drawnSites: s.drawnSites,
    mapStyle: s.mapStyle,
    multiSelectMode: s.multiSelectMode,
    multiSelectIds: s.multiSelectIds,
    layers: s.layers,
    siteDesign: s.siteDesign,
    selectFactory: s.selectFactory,
    setMapStyle: s.setMapStyle,
    clearSelection: s.clearSelection,
    toggleMulti: s.toggleMulti,
    select: s.select,
    setMultiSelectMode: s.setMultiSelectMode,
    updateUserSite: s.updateUserSite,
    addUserSite: s.addUserSite,
    setUserSiteHeight: s.setUserSiteHeight,
    setHeight: s.setHeight,
    setCamera: s.setCamera,
    setFactoryFilter: s.setFactoryFilter,
    resetFactoryFilter: s.resetFactoryFilter,
    toggleLayer: s.toggleLayer,
    setSiteDesign: s.setSiteDesign,
    removeDrawnSite: s.removeDrawnSite,
    removeUserSite: s.removeUserSite,
  })));
  const initialCameraRef = useRef(useGis.getState().camera);
  // Enterprise factories: the demo records plus those the user added in the Site Editor.
  const factories = useMemo(() => [...FACTORIES, ...gis.userSites.map(userFactory)], [gis.userSites]);
  // Adding a factory: the details and finished boundary; corners in progress live in `draft`.
  const [adding, setAdding] = useState<AddFactoryDraft | null>(null);
  const [showShadows, setShowShadows] = useState(true);
  const [addError, setAddError] = useState<string | null>(null);
  const [removeId, setRemoveId] = useState<string | null>(null);
  /** Map features with user sites added, Site Editor height changes applied, and the boundary being drawn. */
  const all = useMemo(() => {
    const list: MapFeature[] = [...MAP_FEATURES, ...gis.userSites.flatMap(userSiteFeatures)].map((f) =>
      f.id in gis.heightOverrides ? { ...f, heightM: gis.heightOverrides[f.id] } : f,
    );
    if (adding?.boundary) {
      list.push({
        id: 'DRAFT-SITE',
        layer: 'development-plots',
        name: 'New site boundary',
        geometryStatus: 'ESTIMATED',
        ring: adding.boundary,
        anchor: adding.boundary[0],
        areaM2: Math.round(ringAreaM2(adding.boundary)),
        heightM: null,
        sourceLabel: 'Being drawn',
        planningStatus: 'Draft',
        props: {},
      });
    }
    return list;
  }, [gis.userSites, gis.heightOverrides, adding?.boundary]);

  const [forceOffline, setForceOffline] = useState(false);
  const offline = forceOffline;
  const [draft, setDraft] = useState<LonLat[]>([]);
  const [measuring, setMeasuring] = useState(false);
  const [measure, setMeasure] = useState<LonLat[]>([]);
  const [createFrom, setCreateFrom] = useState<DrawnSite | null>(null);
  const [panelOpen, setPanelOpen] = useState(true);
  const [mapTab, setMapTab] = useState<'factories' | 'layers'>('factories');
  const tourActive = useSession((s) => s.tourActive);
  const showPanel = panelOpen || tourActive;
  // Guided tour on a phone: the factory summary at the bottom would leave no
  // room for the tour card, so hide it on the steps that are not about it.
  const tourStep = useSession((s) => s.tourStep);
  const [phone, setPhone] = useState(() => typeof window !== 'undefined' && window.innerWidth < 768);
  useEffect(() => {
    const onResize = () => setPhone(window.innerWidth < 768);
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);
  const tourHidesSummary = tourActive && phone && ![TOUR_STEPS[tourStep]?.target ?? []].flat().includes('[data-tour="open-studio"]');

  const byId = useMemo(() => new Map(all.map((x) => [x.id, x])), [all]);
  const filter = gis.factoryFilter;
  const matching = useMemo(() => filterFactories(factories, filter), [factories, filter]);
  const selectedFactory = factories.find((x) => x.id === gis.selectedFactoryId) ?? null;
  const selected = gis.selectedFeatureId ? (byId.get(gis.selectedFeatureId) ?? null) : null;
  const selectedDrawn = gis.selectedFeatureId ? (gis.drawnSites.find((d) => d.id === gis.selectedFeatureId) ?? null) : null;
  const selectedDesign = siteDesignFor(selectedFactory?.id);
  const style = basemap(gis.mapStyle);
  const threeD = style.threeD && !offline;
  // Site Editor and Satellite share one live map; Satellite swaps the drawn basemap for imagery.
  const liveMap = (style.id === 'light' || style.id === 'satellite') && !offline;
  const satellite = style.id === 'satellite';

  // Camera: fly targets, view commands, and whether the live map is tilted.
  const [fly, setFly] = useState<FlyTarget | null>(null);
  const [camera, setCamera] = useState<(CameraCommand & { nonce: number }) | null>(null);
  const [tilted, setTilted] = useState(() => (initialCameraRef.current?.pitch ?? 0) > 5);
  const [orbiting, setOrbiting] = useState(false);
  const command = (c: CameraCommand) => {
    if (c.kind !== 'orbit') setOrbiting(false);
    if (c.kind === 'top') setTilted(false);
    if (c.kind === 'tilt') setTilted(true);
    setCamera({ ...c, nonce: Date.now() });
  };

  // Sun time for shadows, in Malaysia time: now while the sun is up, else 10:00
  // the same day, so the map never opens on a shadowless night.
  const [sunTime, setSunTime] = useState<MytTime>(() => {
    const now = mytNow();
    return sunPosition(instantFromMyt(now), MAP_DEFAULTS.center).altitudeDeg >= 8 ? now : { ...now, minutes: 10 * 60 };
  });
  const [playing, setPlaying] = useState(false);
  const sunAt = useMemo(() => instantFromMyt(sunTime), [sunTime]);
  const sunPlace = selectedFactory?.anchor ?? MAP_DEFAULTS.center;
  const sun = sunPosition(sunAt, sunPlace);
  const daylight = useMemo(() => daylightMinutes(sunTime.date, sunPlace), [sunTime.date, sunPlace]);

  /** "All factories": clear the focus and fit every matching factory. */
  const fitAll = () => {
    gis.selectFactory(null);
    const b = factoryBounds(matching);
    if (b) setFly({ bounds: b, nonce: Date.now() });
  };

  /** Select a factory and frame its buildings and plot so they fill the free map area. */
  const focusFactory = (fac: Factory, featureId?: string | null, features?: MapFeature[]) => {
    gis.selectFactory(fac.id, featureId ?? fac.featureIds[0] ?? null);
    const lookup = (id: string) => features?.find((x) => x.id === id) ?? byId.get(id);
    const pts = fac.featureIds.flatMap((id) => lookup(id)?.ring ?? []);
    if (!pts.length) return setFly({ center: fac.anchor, zoom: 18, nonce: Date.now() });
    const lons = pts.map((p) => p[0]);
    const lats = pts.map((p) => p[1]);
    setFly({ bounds: [[Math.min(...lons), Math.min(...lats)], [Math.max(...lons), Math.max(...lats)]], focus: true, nonce: Date.now() });
  };

  // The factory map always opens on the 3D environment.
  useEffect(() => {
    gis.setMapStyle('3d');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Entering the 3D environment frames Factory 01's roof.
  useEffect(() => {
    if (!threeD) return;
    const entry = factories.find((f) => f.id === ENVIRONMENT_ENTRY_FACTORY);
    if (entry) focusFactory(entry);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [threeD]);

  // Entering the Site Editor (or Satellite) opens on Factory 02, the planned site to define and check.
  // Switching between those two keeps the current view.
  useEffect(() => {
    if (!liveMap) return;
    const entry = factories.find((f) => f.id === SITE_EDITOR_ENTRY_FACTORY);
    if (entry) focusFactory(entry);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [liveMap]);

  /** Map click on a feature (or empty map when id is null). */
  const onFeatureClick = (id: string | null) => {
    if (!id) return gis.multiSelectMode ? undefined : gis.clearSelection();
    if (gis.multiSelectMode) return gis.toggleMulti(id);
    const fac = factoryForFeature(factories, id);
    if (fac) return focusFactory(fac, id);
    gis.selectFactory(null);
    gis.select(id);
  };

  // What the map highlights: the focused factory, other factories, filtered-out ones.
  const emphasis = useMemo<FeatureEmphasis>(() => {
    const out: FeatureEmphasis = {};
    for (const fac of factories) {
      const shown = matching.some((m) => m.id === fac.id);
      const level = !shown ? -1 : !selectedFactory ? 1 : fac.id === selectedFactory.id ? 2 : 0;
      for (const id of fac.featureIds) out[id] = level;
    }
    if (!selectedFactory && gis.selectedFeatureId) out[gis.selectedFeatureId] = 2;
    return out;
  }, [factories, matching, selectedFactory, gis.selectedFeatureId]);
  const selectedIds = useMemo(
    () => (gis.multiSelectMode ? gis.multiSelectIds : selectedFactory ? selectedFactory.featureIds.slice(0, 1) : gis.selectedFeatureId ? [gis.selectedFeatureId] : []),
    [gis.multiSelectMode, gis.multiSelectIds, selectedFactory, gis.selectedFeatureId],
  );
  const markers = useMemo<FactoryMarker[]>(
    () =>
      factories.map((fac) => ({
        id: fac.id,
        code: fac.code,
        anchor: fac.anchor,
        planned: fac.state === 'PLANNED',
        emphasis: !matching.some((m) => m.id === fac.id) ? 'hidden' : !selectedFactory ? 'normal' : fac.id === selectedFactory.id ? 'selected' : 'dimmed',
      })),
    [factories, matching, selectedFactory],
  );

  const multi = useMemo(() => {
    const picks = gis.multiSelectIds.map((id) => byId.get(id) ?? gis.drawnSites.find((x) => x.id === id)).filter(Boolean) as (MapFeature | DrawnSite)[];
    return summarisePortfolio(
      picks.map((p) => ('layer' in p ? { siteId: p.siteId ?? p.id, areaM2: p.areaM2, annualDemandKwh: null } : { siteId: p.id, areaM2: p.areaM2, annualDemandKwh: null })),
    );
  }, [gis.multiSelectIds, byId, gis.drawnSites]);

  const rightPanel = !!(adding || selectedFactory || selected || selectedDrawn || gis.multiSelectMode);

  /** Start adding a factory: switch to the Site Editor and open the add flow. */
  const startAdding = () => {
    const n = Math.max(FACTORIES.length, ...gis.userSites.map((x) => Number(x.code.replace(/\D/g, '')) || 0)) + 1;
    setMeasuring(false);
    setMeasure([]);
    setDraft([]);
    setAddError(null);
    gis.clearSelection();
    if (gis.multiSelectMode) gis.setMultiSelectMode(false);
    if (gis.mapStyle === '3d') gis.setMapStyle('light');
    setAdding({ step: 'details', code: `Factory ${String(n).padStart(2, '0')}`, name: '', type: 'PLANNED', boundary: null, heightM: 12 });
  };
  /** Edit a saved site: the same three steps, starting from its saved shapes. */
  const startEditing = (site: UserSite) => {
    setMeasuring(false);
    setMeasure([]);
    setDraft([]);
    setAddError(null);
    if (gis.mapStyle === '3d') gis.setMapStyle('light');
    setAdding({
      step: 'details',
      code: site.code,
      name: site.name,
      type: site.type,
      boundary: null,
      heightM: site.building?.heightM ?? 12,
      edit: { id: site.id, createdAt: site.createdAt, boundary: openRing(site.boundary.ring), building: site.building ? openRing(site.building.footprint) : null },
    });
  };
  const cancelAdding = () => {
    setAdding(null);
    setDraft([]);
    setAddError(null);
  };
  const finishBoundary = () => {
    if (!adding) return;
    const v = validatePolygon(draft);
    if (!v.valid) return setAddError(v.message);
    setAdding({ ...adding, step: 'building', boundary: [...draft, draft[0]] });
    setDraft(adding.edit?.building ?? []);
    setAddError(null);
  };
  const saveAdding = (withBuilding: boolean) => {
    if (!adding?.boundary) return;
    let building: LonLat[] | null = null;
    if (withBuilding) {
      const v = validatePolygon(draft);
      if (!v.valid) return setAddError(v.message);
      building = [...draft, draft[0]];
      if (!ringInside(building, adding.boundary)) return setAddError('The building must sit inside the site boundary.');
      if (!(adding.heightM >= 3 && adding.heightM <= 200)) return setAddError('Enter a building height between 3 and 200 m.');
    }
    const site = createUserSite({
      id: adding.edit?.id ?? `USR-${Date.now().toString(36).toUpperCase()}`,
      createdAt: adding.edit?.createdAt,
      code: adding.code,
      name: adding.name,
      type: adding.type,
      boundary: adding.boundary,
      building,
      heightM: adding.heightM,
    });
    if (adding.edit) gis.updateUserSite(site);
    else gis.addUserSite(site);
    cancelAdding();
    focusFactory(userFactory(site), null, userSiteFeatures(site));
  };

  /** Building of the selected factory whose height the Site Editor shadow check may change. */
  const heightFeature = (() => {
    if (!selectedFactory || !liveMap || satellite) return null;
    if (selectedFactory.state !== 'PLANNED' && selectedFactory.provenance !== 'USER_DRAFT') return null;
    const f = selectedFactory.featureIds.map((id) => byId.get(id)).find((x) => x && (x.layer === 'existing-buildings' || x.layer === 'proposed-developments'));
    return f && f.heightM != null ? f : null;
  })();
  /** Land, footprint and coverage for planned or user-defined factories (capacity shown only without a roof layout). */
  // Only the Site Editor adds size figures and editing; the 3D environment and Satellite
  // share the same summary panel.
  const siteEditor = style.id === 'light' && !offline;
  const selectedSiteFigures = (() => {
    if (!selectedFactory || !siteEditor) return null;
    if (selectedFactory.state !== 'PLANNED' && selectedFactory.provenance !== 'USER_DRAFT') return null;
    const fs = selectedFactory.featureIds.map((id) => byId.get(id)).filter((x): x is NonNullable<typeof x> => !!x);
    const plot = fs.find((x) => x.layer === 'development-plots');
    const bldg = fs.find((x) => x.layer === 'existing-buildings' || x.layer === 'proposed-developments');
    return siteFigures(plot?.areaM2 ?? null, bldg?.areaM2 ?? null, bldg?.heightM ?? null);
  })();
  const selectedUserSite = selectedFactory ? gis.userSites.find((x) => x.id === selectedFactory.id) ?? null : null;

  /** Height control: user sites save to their record; demo buildings change as a scenario only. */
  const heightCheck = (() => {
    if (!heightFeature || !selectedFactory) return null;
    const site = gis.userSites.find((x) => x.id === selectedFactory.id);
    if (site?.building) {
      const value = site.building.heightM;
      return { value, base: value, onChange: (m: number) => gis.setUserSiteHeight(site.id, m), onReset: () => undefined };
    }
    const id = heightFeature.id;
    return {
      value: heightFeature.heightM ?? 0,
      base: MAP_FEATURES.find((x) => x.id === id)?.heightM ?? 0,
      onChange: (m: number) => gis.setHeight(id, m),
      onReset: () => gis.setHeight(id, null),
    };
  })();
  const toggleMeasuring = () => {
    setMeasure([]);
    setMeasuring((v) => !v);
  };
  const measuredM = measure.reduce((sum, p, i) => (i ? sum + distanceM(measure[i - 1], p) : 0), 0);
  const toggleFullscreen = () => {
    const el = document.querySelector('[data-map-root]');
    if (document.fullscreenElement) void document.exitFullscreen?.();
    else void (el as HTMLElement | null)?.requestFullscreen?.();
  };

  return (
    <Page title={t('nav.factoryMap')} layout="full">
      <div className="solar-map flex h-full min-h-0 w-full flex-col overflow-hidden bg-map" data-map-root>
        <div className="solar-map-canvas relative min-h-0 flex-1">
          {/* Map canvas */}
          {liveMap ? (
            <Suspense fallback={<div className="absolute inset-0 bg-map" aria-hidden="true" />}>
              <MapView
                initialCamera={initialCameraRef.current}
                defaultCenter={MAP_DEFAULTS.center}
                defaultZoom={MAP_DEFAULTS.zoom}
                features={all}
                drawnSites={gis.drawnSites}
                layers={gis.layers}
                emphasis={emphasis}
                selectedIds={selectedIds}
                markers={markers}
                sunAt={sunAt}
                shadows={showShadows}
                imagery={satellite}
                fly={fly}
                camera={camera}
                draft={draft}
                measure={measure}
                pointerMode={adding && adding.step !== 'details' ? 'draw' : measuring ? 'measure' : 'select'}
                onFeatureClick={onFeatureClick}
                onMapClick={(p) => (adding ? setDraft((r) => [...r, p]) : setMeasure((r) => [...r, p]))}
                onMapDoubleClick={() => (adding?.step === 'boundary' ? finishBoundary() : adding?.step === 'building' ? saveAdding(true) : undefined)}
                onCamera={gis.setCamera}
                onPitchChange={setTilted}
                onMarkerClick={(id) => {
                  const fac = factories.find((f) => f.id === id);
                  if (fac) focusFactory(fac);
                }}
                onUnavailable={() => setForceOffline(true)}
              />
            </Suspense>
          ) : threeD ? (
            <Environment3D
              factories={factories}
              matching={matching}
              selectedFactoryId={gis.selectedFactoryId}
              fly={fly}
              camera={camera}
              leftInset={showPanel ? 320 : 0}
              onFactoryClick={(id) => {
                const fac = factories.find((f) => f.id === id);
                if (fac) focusFactory(fac);
              }}
              onFeatureClick={onFeatureClick}
              onOrbitChange={setOrbiting}
              onUnavailable={() => setForceOffline(true)}
            />
          ) : (
            <MapCanvasPlaceholder basemap={style} offline={offline} />
          )}

          {/* Left panel: enterprise factories, map layers */}
          {!showPanel && (
            <button
              type="button"
              aria-label="Show map panel"
              onClick={() => setPanelOpen(true)}
              className="absolute left-3 top-3 z-10 flex h-9 items-center gap-2 rounded-md border border-border bg-surface px-3 text-[13px] text-ink shadow-pop"
            >
              <PanelLeftOpen size={16} /> Factories
            </button>
          )}
          <aside
            aria-label="Map panel"
            className={cn(
              'solar-map-panel absolute z-10 flex max-w-[calc(100%-24px)] flex-col overflow-hidden bg-surface max-md:bottom-[45%]',
              !showPanel && 'hidden',
            )}
          >
            <div className="solar-panel-heading border-b border-border">
              <div className="solar-panel-emblem">
                <Building size={23} strokeWidth={1.3} />
              </div>
              <button
                type="button"
                aria-label="Hide map panel"
                onClick={() => setPanelOpen(false)}
                className="grid h-7 w-7 shrink-0 place-items-center rounded-md text-muted hover:bg-surface-sunken"
              >
                <PanelLeftClose size={16} />
              </button>
              <div className="solar-panel-tabs" role="tablist" aria-label="Map panel sections">
                <button type="button" role="tab" data-tour="tab-factories" aria-selected={mapTab === 'factories'} onClick={() => setMapTab('factories')}>
                  Factories
                </button>
                <button type="button" role="tab" data-tour="tab-layers" aria-selected={mapTab === 'layers'} onClick={() => setMapTab('layers')}>
                  Map layers
                </button>
              </div>
              <div className={cn('p-3', mapTab !== 'factories' && 'hidden')}>
                <label className="relative block">
                  <span className="sr-only">Search factories</span>
                  <Search size={15} className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-subtle" />
                  <input
                    type="search"
                    value={filter.query}
                    onChange={(e) => gis.setFactoryFilter({ query: e.target.value })}
                    placeholder="Search factories"
                    className="h-9 w-full rounded-md border border-border bg-surface pl-8 pr-3 text-[13px] outline-none focus:border-accent-strong"
                  />
                </label>
                <details className="solar-filters mt-2">
                  <summary>Filter factories</summary>
                  <div className="mt-2 flex flex-col gap-1.5">
                    <SegmentedControl
                      label="Factory status"
                      size="sm"
                      value={filter.state}
                      options={[
                        { value: 'ALL', label: 'All' },
                        { value: 'EXISTING', label: 'Existing' },
                        { value: 'PLANNED', label: 'Planned' },
                      ]}
                      onChange={(v) => gis.setFactoryFilter({ state: v })}
                    />
                    <SegmentedControl
                      label="Solar status"
                      size="sm"
                      value={filter.solar}
                      options={[
                        { value: 'ALL', label: 'Any solar' },
                        { value: 'INSTALLED', label: 'Installed' },
                        { value: 'NOT_INSTALLED', label: 'Not installed' },
                      ]}
                      onChange={(v) => gis.setFactoryFilter({ solar: v })}
                    />
                  </div>
                </details>
              </div>
            </div>

            <div className="min-h-0 flex-1 overflow-y-auto">
              <section aria-label="Factories" data-tour="factory-list" className={cn('border-b border-border p-2', mapTab !== 'factories' && 'hidden')}>
                <div className="flex items-center justify-between px-1.5 pb-1.5">
                  <span className="text-[12px] text-muted" role="status" aria-live="polite">
                    {matching.length} of {factories.length} factories
                  </span>
                  <button
                    type="button"
                    onClick={fitAll}
                    disabled={!matching.length}
                    aria-pressed={!selectedFactory}
                    className={cn(
                      'inline-flex h-7 items-center gap-1 rounded-md px-2 text-[12px] font-medium disabled:opacity-40',
                      !selectedFactory ? 'bg-accent-soft text-accent-strong' : 'text-ink hover:bg-surface-sunken',
                    )}
                  >
                    <Scan size={13} /> All factories
                  </button>
                </div>
                {matching.length === 0 ? (
                  <div className="rounded-lg bg-surface-sunken px-3 py-4 text-center text-[12.5px] text-muted">
                    <p className="font-medium text-ink">No factories match these filters.</p>
                    <button type="button" className="mt-1.5 font-medium text-accent-strong underline" onClick={gis.resetFactoryFilter}>
                      Clear filters
                    </button>
                  </div>
                ) : (
                  <ul className="space-y-1">
                    {matching.map((fac) => {
                      const on = fac.id === selectedFactory?.id;
                      return (
                        <li key={fac.id}>
                          <button
                            type="button"
                            aria-pressed={on}
                            onClick={() => focusFactory(fac)}
                            className={cn('flex w-full items-start gap-2.5 px-2 text-left', on ? 'bg-accent-soft' : 'hover:bg-surface-sunken', selectedFactory && !on && 'opacity-70')}
                          >
                            <FactoryIcon size={15} className={cn('mt-0.5 shrink-0', on ? 'text-accent-strong' : 'text-subtle')} />
                            <span className="min-w-0 flex-1">
                              <span className="block truncate text-[13px] text-ink">
                                {fac.code}
                                {fac.provenance === 'USER_DRAFT' && fac.name !== fac.code && <span className="text-muted"> · {fac.name}</span>}
                              </span>
                              <span className="block truncate text-[11.5px] text-muted">
                                {STATE_LABEL[fac.state]} · {SOLAR_LABEL[fac.solar]}
                                {fac.provenance === 'SYNTHETIC_DEMO' ? ' · demo record' : fac.provenance === 'USER_DRAFT' ? ' · added by you' : ''}
                              </span>
                            </span>
                          </button>
                        </li>
                      );
                    })}
                  </ul>
                )}
                <button
                  type="button"
                  onClick={startAdding}
                  disabled={offline}
                  className="mt-1.5 flex h-8 w-full items-center justify-center gap-1.5 rounded-md border border-dashed border-border text-[12.5px] font-medium text-accent-strong hover:border-accent hover:bg-accent-soft disabled:opacity-40"
                >
                  <Plus size={14} /> Add factory
                </button>
                {isFilterActive(filter) && matching.length > 0 && (
                  <button type="button" className="mt-1 px-1.5 text-[12px] font-medium text-accent-strong underline" onClick={gis.resetFactoryFilter}>
                    Clear filters
                  </button>
                )}
              </section>

              {/* Analytical layers (independent from style) */}
              <section aria-label="Map layers" data-tour="layers" className={cn('solar-layers', mapTab !== 'layers' && 'hidden')}>
                <ul className="px-2 py-1.5">
                  {LAYER_META.filter((l) => !l.disabled).map((l) => (
                    <li key={l.id}>
                      <label className="flex cursor-pointer items-start gap-2.5 rounded-lg px-1.5 py-1.5 text-[13px] hover:bg-surface-sunken">
                        <input type="checkbox" className="mt-0.5 h-4 w-4 shrink-0 accent-[#2c7a14]" checked={gis.layers[l.id]} onChange={() => gis.toggleLayer(l.id)} />
                        <span className="mt-[3px] h-3 w-3 shrink-0 rounded-[3px] border border-black/10" style={{ background: l.color }} />
                        <span className="min-w-0 flex-1 leading-snug text-ink">
                          {l.label}
                          {l.note && <span className="block text-[11px] text-subtle">{l.note}</span>}
                        </span>
                      </label>
                    </li>
                  ))}
                </ul>

                {/* Datasets without an authorised source: one quiet row instead of greyed-out checkboxes. */}
                <details className="group mx-3 border-t border-border py-1.5">
                  <summary className="flex cursor-pointer list-none items-center justify-between py-1 text-[12px] text-muted [&::-webkit-details-marker]:hidden">
                    Not available ({LAYER_META.filter((l) => l.disabled).length + UNAVAILABLE_DATASETS.length})
                    <ChevronDown size={14} className="text-subtle transition-transform group-open:rotate-180" aria-hidden="true" />
                  </summary>
                  <ul className="space-y-1 pb-1 text-[12px]">
                    {[...LAYER_META.filter((l) => l.disabled).map((l) => ({ label: l.label, reason: l.note ?? 'Unavailable' })), ...UNAVAILABLE_DATASETS].map((u) => (
                      <li key={u.label} className="flex justify-between gap-2">
                        <span className="text-ink">{u.label}</span>
                        <span className="text-right text-subtle">{u.reason}</span>
                      </li>
                    ))}
                  </ul>
                </details>

                {threeD && (
                  <fieldset className="mx-3 border-t border-border py-2">
                    <legend className="sr-only">3D site design</legend>
                    <p className="mb-1 text-[11px] font-semibold uppercase tracking-wide text-subtle">3D site design</p>
                    <div className="space-y-0.5">
                      {SITE_DESIGN_TOGGLES.map(([key, label]) => (
                        <label key={key} className="-mx-1.5 flex cursor-pointer items-center gap-2.5 rounded-lg px-1.5 py-1 text-[13px] text-ink hover:bg-surface-sunken">
                          <input type="checkbox" className="h-4 w-4 accent-[#2c7a14]" checked={gis.siteDesign[key]} onChange={(e) => gis.setSiteDesign({ [key]: e.target.checked })} />
                          {label}
                        </label>
                      ))}
                    </div>
                    <p className="mt-1 text-[11px] leading-snug text-subtle">Visible from zoom {SITE_MIN_ZOOM}.</p>
                  </fieldset>
                )}

                <div className="flex items-center justify-between gap-2 border-t border-border px-3 py-2 text-[11px] text-subtle">
                  <span>Dashed outlines = simulated geometry</span>
                  {!offline && (
                    <button type="button" className="shrink-0 font-medium text-muted underline hover:text-ink" onClick={() => setForceOffline(true)}>
                      Offline map
                    </button>
                  )}
                </div>
              </section>
            </div>
          </aside>

          {/* Toolbar */}
          <div className="solar-map-toolbar" role="toolbar" aria-label="Map tools">
            <ToolButton label="Toggle map panel" active={showPanel} onClick={() => setPanelOpen((v) => !v)} icon={<PanelLeftOpen size={16} />} />
            <span className="solar-toolbar-divider" />
            <ToolButton
              label="Fit to selected factory"
              disabled={!selectedFactory && !selected}
              onClick={() => selectedFactory && focusFactory(selectedFactory)}
              icon={<LocateFixed size={16} />}
            />
            <ToolButton label="All factories" onClick={fitAll} icon={<Scan size={16} />} />
            {/* The pencil is the Add factory flow: draw the site, then the building. */}
            <ToolButton label={adding ? 'Cancel adding factory' : 'Add factory: draw its site'} active={!!adding} onClick={adding ? cancelAdding : startAdding} icon={<PencilLine size={16} />} />
            <ToolButton label="Clear selection" onClick={() => gis.clearSelection()} icon={<Eraser size={16} />} />
            <ToolButton label="Fullscreen" onClick={toggleFullscreen} icon={<Expand size={16} />} />
          </div>

          {/* Measure helper */}
          {measuring && (
            <div className="absolute left-1/2 top-16 z-10 w-[min(360px,calc(100%-24px))] -translate-x-1/2 rounded-xl bg-surface p-3 text-[13px] shadow-pop" role="status">
              <div className="flex items-center gap-2 font-medium text-ink">
                <Ruler size={15} className="text-accent-strong" /> Click points on the map to measure
              </div>
              <div className="mt-1 text-lg font-semibold text-ink">
                {measuredM >= 1000 ? `${(Math.round(measuredM / 10) / 100).toLocaleString()} km` : `${Math.round(measuredM).toLocaleString()} m`}
              </div>
              <div className="mt-2 flex gap-2">
                <Button size="sm" variant="ghost" disabled={!measure.length} onClick={() => setMeasure((r) => r.slice(0, -1))}>
                  Undo point
                </Button>
                <Button size="sm" variant="ghost" disabled={!measure.length} onClick={() => setMeasure([])}>
                  Clear
                </Button>
                <Button size="sm" variant="secondary" className="ml-auto" onClick={toggleMeasuring}>
                  Done
                </Button>
              </div>
            </div>
          )}

          {/* Right panel */}
          {rightPanel && !tourHidesSummary && (
            <div className="solar-map-inspector absolute bottom-0 right-0 top-0 z-10 max-w-[calc(100%-24px)] max-md:inset-x-3 max-md:bottom-28 max-md:top-auto max-md:h-[40%] max-md:w-auto">
              {adding ? (
                <AddFactoryPanel
                  draft={adding}
                  points={draft}
                  error={addError}
                  onChange={(patch) => setAdding({ ...adding, ...patch })}
                  onNext={() => {
                    setAddError(null);
                    setAdding({ ...adding, step: 'boundary' });
                    if (adding.edit) setDraft(adding.edit.boundary);
                  }}
                  onUndo={() => setDraft((r) => r.slice(0, -1))}
                  onFinishBoundary={finishBoundary}
                  onSave={saveAdding}
                  onBack={() => {
                    setDraft([]);
                    setAddError(null);
                    // Back to the boundary keeps its corners so they can be adjusted, not redrawn.
                    if (adding.step === 'building' && adding.boundary) setDraft(openRing(adding.boundary));
                    setAdding(adding.step === 'building' ? { ...adding, step: 'boundary', boundary: null } : { ...adding, step: 'details' });
                  }}
                  onCancel={cancelAdding}
                />
              ) : gis.multiSelectMode ? (
                <section aria-label="Portfolio selection" className="rounded-[var(--radius-card)] bg-surface p-4 shadow-pop">
                  <div className="flex items-center gap-2">
                    <MousePointerClick size={16} className="text-accent-strong" />
                    <h2 className="text-sm font-semibold text-ink">Portfolio selection</h2>
                  </div>
                  <p className="mt-1 text-xs text-muted">Click buildings, plots or drawn sites to compare. Duplicate sites are counted once.</p>
                  <dl className="mt-3 grid grid-cols-2 gap-2 text-[13px]">
                    <div className="rounded-lg bg-surface-sunken p-2.5">
                      <dt className="text-xs text-subtle">Unique sites</dt>
                      <dd className="text-lg font-semibold text-ink">{multi.uniqueSiteCount}</dd>
                    </div>
                    <div className="rounded-lg bg-surface-sunken p-2.5">
                      <dt className="text-xs text-subtle">Total area</dt>
                      <dd className="text-lg font-semibold text-ink">
                        {multi.totalAreaM2 == null ? (multi.uniqueSiteCount ? 'Unknown' : '—') : `${multi.totalAreaM2.toLocaleString()} m²`}
                      </dd>
                    </div>
                  </dl>
                  {multi.unknownAreaCount > 0 && <p className="mt-2 text-xs text-warning">{multi.unknownAreaCount} site(s) have unknown area — total not computed.</p>}
                  <p className="mt-2 text-[11px] text-subtle">Annual demand is not shown here: it requires assessment evidence per site.</p>
                  <Button className="mt-3 w-full" size="sm" variant="secondary" icon={<X size={14} />} onClick={() => gis.setMultiSelectMode(false)}>
                    Exit multi-select
                  </Button>
                </section>
              ) : selectedFactory ? (
                <FactorySummary
                  factory={selectedFactory}
                  onClose={() => gis.clearSelection()}
                  design={selectedDesign}
                  onZoomRoof={selectedDesign && (threeD || liveMap) ? () => focusFactory(selectedFactory) : undefined}
                  height={heightCheck}
                  site={selectedSiteFigures}
                  onEditSite={selectedUserSite && siteEditor ? () => startEditing(selectedUserSite) : undefined}
                  onRemove={selectedFactory.provenance === 'USER_DRAFT' ? () => setRemoveId(selectedFactory.id) : undefined}
                />
              ) : (
                <SitePanel feature={selected} drawn={selectedDrawn} onClose={() => gis.select(null)} onCreateFromDrawn={setCreateFrom} onRemoveDrawn={gis.removeDrawnSite} />
              )}
            </div>
          )}

          <div className="solar-map-bottom-controls">
            <BasemapControl
              current={style}
              offline={offline}
              multiSelect={gis.multiSelectMode}
              measuring={measuring}
              onChange={(id) => gis.setMapStyle(id)}
              onLayers={() => {
                setPanelOpen(true);
                setMapTab('layers');
              }}
              onMultiSelect={() => gis.setMultiSelectMode(!gis.multiSelectMode)}
              onMeasure={toggleMeasuring}
            />
            {style.tilt && !offline && (
              <div role="toolbar" aria-label="3D view" className="flex items-center gap-0.5 bg-surface shadow-pop">
                <ViewButton live={liveMap} label="2D top view" icon={<Square size={15} />} text="2D" active={liveMap && !tilted} onClick={() => command({ kind: 'top' })} />
                <ViewButton live={liveMap} label="3D tilted view" icon={<Box size={15} />} text="3D" active={liveMap && tilted} onClick={() => command({ kind: 'tilt' })} />
                <span className="mx-0.5 h-5 w-px bg-border" aria-hidden />
                <ViewButton live={liveMap} label="Rotate left 45°" icon={<RotateCcw size={15} />} onClick={() => command({ kind: 'rotate', deg: -45 })} />
                <ViewButton live={liveMap} label="Rotate right 45°" icon={<RotateCw size={15} />} onClick={() => command({ kind: 'rotate', deg: 45 })} />
                <ViewButton
                  live={liveMap}
                  label={orbiting ? 'Stop orbiting' : 'Orbit around the view'}
                  icon={<Orbit size={15} />}
                  text="Orbit"
                  active={orbiting}
                  onClick={() => {
                    setOrbiting(!orbiting);
                    if (!orbiting) setTilted(true);
                    setCamera({ kind: 'orbit', on: !orbiting, nonce: Date.now() });
                  }}
                />
                <ViewButton live={liveMap} label="Face north" icon={<Compass size={15} />} onClick={() => command({ kind: 'north' })} />
              </div>
            )}
            {liveMap && !satellite && (
              <SunControl
                time={sunTime}
                daylight={daylight}
                sunAltitudeDeg={sun.altitudeDeg}
                sunAzimuthDeg={sun.azimuthDeg}
                shadows={showShadows}
                onShadows={setShowShadows}
                playing={playing}
                onTime={setSunTime}
                onPlaying={setPlaying}
                onNow={() => {
                  setPlaying(false);
                  setSunTime(mytNow());
                }}
              />
            )}
          </div>

          {/* Offline map status */}
          <div className="solar-map-status absolute z-10 flex flex-wrap items-center gap-2">
            {offline && (
              <div role="status" className="flex items-center gap-2 rounded-md bg-surface px-3 py-1.5 text-xs text-ink shadow-pop">
                <WifiOff size={14} className="shrink-0 text-warning" />
                <span className="hidden md:inline">Offline schematic map — not a cadastral map</span>
                <span className="md:hidden">Offline schematic map</span>
                <button type="button" className="shrink-0 font-medium text-accent-strong underline" onClick={() => setForceOffline(false)}>
                  Use live map
                </button>
              </div>
            )}
          </div>
        </div>

        {/* Confirm removing a factory the user added */}
        <Dialog
          open={!!removeId}
          onClose={() => setRemoveId(null)}
          title={`Remove ${factories.find((f) => f.id === removeId)?.code ?? 'factory'}?`}
          description="Its boundary, building and height are deleted from this browser. This cannot be undone."
          footer={
            <>
              <Button variant="ghost" onClick={() => setRemoveId(null)}>
                Keep
              </Button>
              <Button
                variant="primary"
                onClick={() => {
                  if (removeId) gis.removeUserSite(removeId);
                  setRemoveId(null);
                }}
              >
                Remove
              </Button>
            </>
          }
        />

        {/* Create-from-drawn dialog */}
        <CreateProjectDialog
          site={createFrom}
          onClose={() => setCreateFrom(null)}
          onCreate={() => {
            setCreateFrom(null);
            navigate('/app/assessment');
          }}
        />
      </div>
    </Page>
  );
}

/** Camera control. Live on the Map; the 3D environment wires it up when it is built. */
function ViewButton({ label, icon, text, live, active, onClick }: { label: string; icon: React.ReactNode; text?: string; live: boolean; active?: boolean; onClick: () => void }) {
  return (
    <button
      type="button"
      aria-label={label}
      title={live ? label : `${label} (available with the 3D environment)`}
      aria-pressed={live && active !== undefined ? active : undefined}
      disabled={!live}
      onClick={onClick}
      className={cn(
        'inline-flex h-8 items-center gap-1 rounded px-2 text-[12px] font-medium disabled:cursor-not-allowed',
        active ? 'bg-[#efefef] text-ink' : 'text-muted hover:bg-[#efefef] hover:text-ink disabled:hover:bg-transparent disabled:hover:text-muted',
      )}
    >
      {icon}
      {text && <span>{text}</span>}
    </button>
  );
}

function ToolButton({ label, icon, onClick, active, disabled }: { label: string; icon: React.ReactNode; onClick: () => void; active?: boolean; disabled?: boolean }) {
  return (
    <button
      type="button"
      title={label}
      aria-label={label}
      aria-pressed={active}
      disabled={disabled}
      onClick={onClick}
      className={cn('grid h-9 w-9 place-items-center rounded-sm text-ink transition-colors disabled:opacity-40', active ? 'bg-accent text-accent-ink' : 'hover:bg-surface-sunken')}
    >
      {icon}
    </button>
  );
}

function CreateProjectDialog({ site, onClose, onCreate }: { site: DrawnSite | null; onClose: () => void; onCreate: (name: string, mode: 'EXISTING' | 'FUTURE') => void }) {
  const [name, setName] = useState('');
  const [mode, setMode] = useState<'EXISTING' | 'FUTURE'>('FUTURE');
  return (
    <Dialog
      open={!!site}
      onClose={onClose}
      title="Add drawn site to your enterprise"
      description={site ? `${site.label} · ${site.areaM2.toLocaleString()} m² (planar estimate)` : undefined}
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button variant="primary" icon={<Box size={15} />} onClick={() => onCreate(name, mode)}>
            Add and start assessment
          </Button>
        </>
      }
    >
      <div className="space-y-3">
        <TextInput label="Site name" value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. Kulai warehouse rooftop" />
        <SegmentedControl
          label="Factory state"
          value={mode}
          options={[
            { value: 'EXISTING', label: 'Existing building' },
            { value: 'FUTURE', label: 'Planned development' },
          ]}
          onChange={setMode}
        />
        <p className="text-xs text-muted">No data is invented: the new site starts with every field unknown.</p>
      </div>
    </Dialog>
  );
}
