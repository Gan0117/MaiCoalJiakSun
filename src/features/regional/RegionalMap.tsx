import { InfoTip } from '@/components/ui/InfoTip';
import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Link, useLocation } from 'react-router-dom';
import { ArrowRight } from 'lucide-react';
import maplibregl from 'maplibre-gl';
import 'maplibre-gl/dist/maplibre-gl.css';
import { LIGHT_STYLE_URL, SATELLITE_CREDIT, SATELLITE_MAX_ZOOM, SATELLITE_TILES, STYLE_TIMEOUT_MS } from '../explore/map/mapStyle';
import { services } from '@/services';
import { useSession } from '@/stores/session';
import { usePrivacy } from '../privacy/privacyStore';
import type { RegionalFilter } from './aggregate';
import { getDemoRegionalAggregate } from './demoRegionalService';
import { barriers, type Barrier } from './intervention';
import { regionalCopy } from './regionalCopy';

const zones = ['ZONE-SEDENAK', 'ZONE-KULAI'] as const;
type Pins = Partial<Record<typeof zones[number], HTMLElement>>;

function useZoneMap(satellite: boolean, offline: boolean) {
  const container = useRef<HTMLDivElement>(null);
  const [pins, setPins] = useState<Pins>({});
  const [status, setStatus] = useState('loading');
  useEffect(() => {
    const host = container.current;
    setPins({});
    if (!host || offline) { setStatus('offline'); return; }
    setStatus('loading');
    let disposed = false;
    let map: maplibregl.Map | undefined;
    let observer: ResizeObserver | undefined;
    const fail = () => { if (!disposed) setStatus('offline'); };
    const timeout = window.setTimeout(fail, STYLE_TIMEOUT_MS);
    // Only use shared zone anchors. Marker values come from the consent service.
    services.getMapFeatures({ role: 'REGIONAL' }).then(features => {
      if (disposed) return;
      const bounds = new maplibregl.LngLatBounds();
      const points = zones.map(id => {
        const zone = features.find(f => f.layer === 'zones' && f.id === id + '-CONTEXT');
        if (!zone) throw new Error('Missing zone');
        const point = new maplibregl.LngLat(zone.anchor[0], zone.anchor[1]);
        bounds.extend(point);
        return { id, point };
      });
      const view = new maplibregl.Map({
        container: host, bounds, fitBoundsOptions: { padding: Math.min(100, host.clientWidth / 4), maxZoom: 11 },
        style: satellite ? {
          version: 8,
          sources: { imagery: { type: 'raster', tiles: [SATELLITE_TILES], tileSize: 256, maxzoom: SATELLITE_MAX_ZOOM, attribution: SATELLITE_CREDIT } },
          layers: [{ id: 'imagery', type: 'raster', source: 'imagery' }],
        } : LIGHT_STYLE_URL,
        scrollZoom: false,
      });
      map = view;
      view.addControl(new maplibregl.NavigationControl({ showCompass: false }));
      const targets: Pins = {};
      for (const { id, point } of points) {
        const element = document.createElement('div');
        new maplibregl.Marker({ element }).setLngLat(point).addTo(view);
        targets[id] = element;
      }
      setPins(targets);
      view.once('load', () => {
        window.clearTimeout(timeout);
        if (!disposed) setStatus('ready');
      });
      observer = new ResizeObserver(() => view.resize());
      observer.observe(host);
    }).catch(fail);
    return () => {
      disposed = true;
      window.clearTimeout(timeout);
      observer?.disconnect();
      map?.remove();
    };
  }, [satellite, offline]);
  return { container, status, pins };
}

export function RegionalMap({ filter, setFilter }: { filter: RegionalFilter; setFilter: (next: RegionalFilter) => void }) {
  const lang = useSession(s => s.lang);
  const ms = lang === 'ms';
  const t = regionalCopy[lang];
  const receipt = usePrivacy(s => s.receipt);
  const [layer, change] = useState<Barrier>('FINANCE');
  const [satellite, setSatellite] = useState(false);
  const offline = useSession(s => s.forceOfflineMap);
  const { container, status, pins } = useZoneMap(satellite, offline);
  const { search } = useLocation();
  const selection = getDemoRegionalAggregate(filter, receipt);
  const data = selection.status === 'available' ? selection.barriers : null;
  const labels = zones.map(id => {
    const scope = getDemoRegionalAggregate({ ...filter, zoneId: id }, receipt);
    const stats = scope.status === 'available' ? scope.barriers : null;
    return { id, label: stats ? stats.counts[layer] + ' / ' + stats.denominator : t.hidden };
  });
  return <div className="regional-charts rp-geo">
    <section className="regional-card">
      <h2 className="flex items-center gap-1.5">{ms ? 'Zon' : 'Zones'}<InfoTip>{ms ? 'Pilih zon. Angka menunjukkan bilangan perniagaan terjejas daripada jumlah pelapor. Lokasi zon anggaran sahaja.' : 'Select a zone. Each label shows businesses affected out of those reporting. Pins mark approximate zones; business locations stay private.'}</InfoTip></h2>
      <div className="rp-picker">
        <select aria-label={t.barriers} value={layer} onChange={e => change(e.target.value as Barrier)}>
          {barriers.map(key => <option key={key} value={key}>{t.barrierLabels[key]}</option>)}
        </select>
        <button disabled={offline} onClick={() => setSatellite(!satellite)}>
          {satellite ? (ms ? 'Jalan' : 'Streets') : (ms ? 'Satelit' : 'Satellite')}
        </button>
      </div>
      <div className="rp-map" hidden={status === 'offline'} ref={container}/>
      {status !== 'ready' && <p role="status">{status === 'loading' ? (ms ? 'Memuatkan peta…' : 'Loading map…') :
        (ms ? 'Peta tidak tersedia. Pilih zon di bawah.' : 'Map unavailable. Choose a zone below.')}</p>}
      {labels.map(({ id, label }) => {
        const button = <button className="rp-pin" aria-pressed={filter.zoneId === id}
          onClick={() => setFilter({ ...filter, zoneId: id })}>{t.zones[id]}<strong>{label}</strong></button>;
        const pin = pins[id];
        return status === 'ready' && pin ? createPortal(button, pin, id) : <span key={id}>{button}</span>;
      })}
    </section>
    <section className="regional-card">
      <h2 className="flex items-center gap-1.5">{t.zones[filter.zoneId]}<InfoTip>{t.barriersHint}</InfoTip></h2>
      {data && <ul className="regional-chart">{barriers.map(key => <li key={key} className="regional-chart-row">
        <span>{t.barrierLabels[key]}</span><strong>{data.counts[key]} / {data.denominator}</strong>
        <div className="regional-track"><span style={{width: 100 * data.counts[key] / data.denominator + '%'}}/></div>
      </li>)}</ul>}
      <div className="rp-row">
        <Link className="regional-button regional-button-primary" to={'/regional/interventions' + search}>{ms ? 'Uji bantuan' : 'Test support in this area'}<ArrowRight size={16}/></Link>
      </div>
    </section>
  </div>;
}
