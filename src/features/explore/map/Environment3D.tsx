/**
 * 3D environment for the factory map: the daylight pitched view with OSM
 * buildings, Hi3D factory models and roof designs (main's GIS MapView).
 *
 * The page keeps owning selection and camera requests: every new `fly` from
 * the page is answered here, framing the selected factory's roof when its 3D
 * model is known, otherwise the requested bounds or point.
 */
import { lazy, Suspense, useEffect, useMemo, useRef, useState } from 'react';
import { useShallow } from 'zustand/react/shallow';
import { fromLocalMetres, type LonLat } from '@/domain/geometry/polygon';
import { factoryBounds, STATE_LABEL, type Factory } from '@/domain/enterprise/factories';
import { useAsync } from '@/hooks/useAsync';
import { services } from '@/services';
import { useGis } from '@/stores/gis';
import { useSession } from '@/stores/session';
import type { CameraCommand, FactoryMarker, FeatureEmphasis, FlyTarget as GisFlyTarget } from '@/features/gis/MapView';
import { useSiteDesign, type SiteDesign } from '@/features/gis/useSiteDesign';
import type { FlyTarget } from './MapView';

const GisMapView = lazy(() => import('@/features/gis/MapView'));

// Stable values: MapView re-sends all map data whenever these props change, so
// a new [] or callback on every render would redraw the whole map each time.
const NO_RING: LonLat[] = [];
const NO_IDS: string[] = [];
const ignore = () => undefined;

interface Props {
  factories: Factory[];
  /** Factories left after the list filter. */
  matching: Factory[];
  selectedFactoryId: string | null;
  /** Latest camera request from the page. */
  fly: FlyTarget | null;
  camera: (CameraCommand & { nonce: number }) | null;
  /** Width the left panel covers, so a framed roof lands in the free area. */
  leftInset: number;
  onFactoryClick: (id: string) => void;
  onFeatureClick: (id: string | null) => void;
  onOrbitChange: (on: boolean) => void;
  onUnavailable: () => void;
}

export function Environment3D({ factories, matching, selectedFactoryId, fly, camera, leftInset, onFactoryClick, onFeatureClick, onOrbitChange, onUnavailable }: Props) {
  const gis = useGis(useShallow((s) => ({
    drawnSites: s.drawnSites,
    layers: s.layers,
    selectedFeatureId: s.selectedFeatureId,
    multiSelectIds: s.multiSelectIds,
    siteDesign: s.siteDesign,
  })));
  const role = useSession((s) => s.role);
  const features = useAsync((_s) => services.getMapFeatures({ role }), [role]);
  const defaults = useAsync((_s) => services.getMapDefaults(), []);
  const all = useMemo(() => features.data ?? [], [features.data]);
  const matchingIds = useMemo(() => new Set(matching.map((f) => f.id)), [matching]);
  const selected = factories.find((f) => f.id === selectedFactoryId) ?? null;

  const siteDesigns = useSiteDesign(factories, all, selectedFactoryId);
  const visibleSites = useMemo(() => siteDesigns.filter((x) => matchingIds.has(x.factoryId)), [siteDesigns, matchingIds]);
  const siteSpecs = useMemo(() => visibleSites.map((x) => x.spec), [visibleSites]);
  const modelFeatureIds = useMemo(() => visibleSites.filter((x) => x.spec.modelUrl).map((x) => x.featureId), [visibleSites]);
  const [zoom, setZoom] = useState(0);
  const closeUp = zoom >= 17 && gis.siteDesign.models;
  const hideMarkerIds = useMemo(
    () => (closeUp ? visibleSites.filter((x) => x.spec.modelUrl).map((x) => x.factoryId) : NO_IDS),
    [closeUp, visibleSites],
  );

  // Camera may not leave the enterprise's factories plus ~6.5 km of context.
  const maxBounds = useMemo<[LonLat, LonLat] | null>(() => {
    const b = factoryBounds(factories);
    if (!b) return null;
    const pad = 0.06;
    return [[b[0][0] - pad, b[0][1] - pad], [b[1][0] + pad, b[1][1] + pad]];
  }, [factories]);

  const emphasis = useMemo<FeatureEmphasis>(() => {
    const out: FeatureEmphasis = {};
    for (const fac of factories) {
      for (const fid of fac.featureIds) out[fid] = !matchingIds.has(fac.id) ? -1 : selected ? (fac.id === selected.id ? 2 : 0) : 1;
    }
    return out;
  }, [factories, matchingIds, selected]);

  const markers = useMemo<FactoryMarker[]>(
    () =>
      factories.map((fac) => ({
        id: fac.id,
        code: fac.code,
        subtitle: `${STATE_LABEL[fac.state]} · ${fac.solar === 'INSTALLED' ? 'solar installed' : 'no solar'}${fac.provenance === 'SYNTHETIC_DEMO' ? ' · demo record' : ''}`,
        anchor: fac.anchor,
        emphasis: !matchingIds.has(fac.id) ? 'hidden' : selected ? (fac.id === selected.id ? 'selected' : 'dimmed') : 'normal',
      })),
    [factories, matchingIds, selected],
  );

  const box = useRef<HTMLDivElement>(null);
  const [flyTo, setFlyTo] = useState<GisFlyTarget | null>(null);

  /** Frame a factory's roof at an oblique angle, inside the gap between the side panels. */
  const roofTarget = (site: SiteDesign): GisFlyTarget => {
    const centre = fromLocalMetres([[site.spec.width / 2, -site.spec.depth / 2]], site.spec.origin)[0];
    const mapW = box.current?.clientWidth ?? window.innerWidth;
    let left = leftInset;
    let right = 60;
    if (mapW - left - right < 320) left = right = 0;
    const avail = Math.max(240, mapW - left - right);
    const diag = Math.hypot(site.spec.width, site.spec.depth) * 1.25;
    const mpp = diag / (avail * 0.85);
    const zoomFit = Math.log2((156543.03 * Math.cos((centre[1] * Math.PI) / 180)) / mpp);
    const z = Math.min(18.6, Math.max(16.5, zoomFit));
    return { center: centre, zoom: z, pitch: 58, bearing: -28, padding: { top: 60, bottom: 60, left, right }, nonce: Date.now() };
  };

  // Answer each camera request once, as soon as the roof models it needs have loaded.
  const answered = useRef<number | null>(null);
  useEffect(() => {
    if (!fly || answered.current === fly.nonce) return;
    if (selected) {
      const site = siteDesigns.find((x) => x.factoryId === selected.id);
      if (!site && features.status === 'loading') return; // wait for the factory's model
      answered.current = fly.nonce;
      setFlyTo(site ? roofTarget(site) : { center: selected.anchor, zoom: 16, pitch: 55, bearing: -20, nonce: Date.now() });
      return;
    }
    answered.current = fly.nonce;
    if (fly.bounds) setFlyTo({ center: fly.bounds[0], zoom: 11, bounds: fly.bounds, pitch: 45, bearing: -15, nonce: Date.now() });
    else if (fly.center) setFlyTo({ center: fly.center, zoom: fly.zoom ?? 16, pitch: 55, bearing: -20, nonce: Date.now() });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [fly, selected, siteDesigns, features.status]);

  const d = defaults.data;
  if (!d) return <div className="absolute inset-0 bg-map" aria-hidden="true" />;

  return (
    <div ref={box} className="absolute inset-0">
      <Suspense fallback={<div className="absolute inset-0 bg-map" aria-hidden="true" />}>
        <GisMapView
          center={d.center}
          zoom={d.zoom}
          initialCamera={null}
          mapStyle="3d"
          features={all}
          drawnSites={gis.drawnSites}
          layers={gis.layers}
          selectedId={gis.selectedFeatureId}
          multiIds={gis.multiSelectIds}
          emphasis={emphasis}
          drawing={false}
          draftRing={NO_RING}
          flyTo={flyTo}
          factoryMarkers={markers}
          onFeatureClick={onFeatureClick}
          onFactoryClick={onFactoryClick}
          onMapClick={ignore}
          onMapDoubleClick={ignore}
          onCamera={ignore}
          onUnavailable={onUnavailable}
          sites={siteSpecs}
          siteOptions={gis.siteDesign}
          modelFeatureIds={modelFeatureIds}
          onZoom={setZoom}
          hideMarkerIds={hideMarkerIds}
          cameraCommand={camera}
          maxBounds={maxBounds}
          onOrbitChange={onOrbitChange}
        />
      </Suspense>
    </div>
  );
}
