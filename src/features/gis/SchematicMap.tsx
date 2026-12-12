/**
 * Offline schematic map (FR-008, canonical "two-marker schematic map").
 * Pure SVG, no network. Clearly labelled schematic — not a cadastral map.
 * Supports selection, fit-to-site and polygon drawing like the live map.
 */
import { useMemo, useRef, type MouseEvent } from 'react';
import type { LonLat } from '@/domain/geometry/polygon';
import type { MapFeature } from '@/services/contracts/ServiceAdapter';
import type { DrawnSite, LayerId } from '@/stores/gis';
import type { FactoryMarker, FeatureEmphasis } from './MapView';
import { MAP_COLORS } from './mapStyle';

const COLOR: Record<string, string> = {
  'existing-buildings': MAP_COLORS.existing,
  'development-plots': MAP_COLORS.plot,
  'proposed-developments': MAP_COLORS.proposed,
  zones: MAP_COLORS.zone,
  'solar-resource': MAP_COLORS.solar,
  'regional-aggregate': MAP_COLORS.regional,
};

const FULL: [number, number, number, number] = [103.36, 1.57, 103.7, 1.74];

export function SchematicMap({
  features,
  drawnSites,
  layers,
  selectedId,
  multiIds,
  emphasis = {},
  factoryMarkers = [],
  focus,
  drawing,
  draftRing,
  onFeatureClick,
  onFactoryClick,
  onMapClick,
  onMapDoubleClick,
}: {
  features: MapFeature[];
  drawnSites: DrawnSite[];
  layers: Record<LayerId, boolean>;
  selectedId: string | null;
  multiIds: string[];
  emphasis?: FeatureEmphasis;
  factoryMarkers?: FactoryMarker[];
  focus: LonLat | null;
  drawing: boolean;
  draftRing: LonLat[];
  onFeatureClick: (id: string | null) => void;
  onFactoryClick?: (id: string) => void;
  onMapClick: (p: LonLat) => void;
  onMapDoubleClick: () => void;
}) {
  const svg = useRef<SVGSVGElement>(null);
  const bbox = useMemo<[number, number, number, number]>(() => {
    if (!focus) return FULL;
    const d = 0.0035;
    return [focus[0] - d * 1.6, focus[1] - d, focus[0] + d * 1.6, focus[1] + d];
  }, [focus]);
  const W = 1000;
  const H = 560;
  const x = (lon: number) => ((lon - bbox[0]) / (bbox[2] - bbox[0])) * W;
  const y = (lat: number) => H - ((lat - bbox[1]) / (bbox[3] - bbox[1])) * H;
  const path = (ring: LonLat[]) => ring.map(([lo, la], i) => `${i ? 'L' : 'M'}${x(lo).toFixed(1)},${y(la).toFixed(1)}`).join(' ') + 'Z';
  const sel = new Set([selectedId, ...multiIds].filter(Boolean));

  const toLonLat = (e: MouseEvent): LonLat => {
    const r = svg.current!.getBoundingClientRect();
    const px = ((e.clientX - r.left) / r.width) * W;
    const py = ((e.clientY - r.top) / r.height) * H;
    return [bbox[0] + (px / W) * (bbox[2] - bbox[0]), bbox[1] + ((H - py) / H) * (bbox[3] - bbox[1])];
  };

  const visible = features.filter((f) => layers[f.layer as LayerId] !== false);

  return (
    <svg
      ref={svg}
      viewBox={`0 0 ${W} ${H}`}
      preserveAspectRatio="xMidYMid slice"
      className="absolute inset-0 h-full w-full bg-map"
      role="application"
      aria-label="Offline schematic map of demo sites"
      onClick={(e) => (drawing ? onMapClick(toLonLat(e)) : onFeatureClick(null))}
      onDoubleClick={() => drawing && onMapDoubleClick()}
      style={{ cursor: drawing ? 'crosshair' : 'default' }}
    >
      <defs>
        <pattern id="grid" width="40" height="40" patternUnits="userSpaceOnUse">
          <path d="M40 0H0V40" fill="none" stroke="#1b2420" strokeWidth="1" />
        </pattern>
      </defs>
      <rect width={W} height={H} fill="url(#grid)" />
      {/* Schematic river / highway hints — illustrative only */}
      <path d={`M0,${H * 0.72} C${W * 0.3},${H * 0.6} ${W * 0.55},${H * 0.85} ${W},${H * 0.7}`} stroke="#16302a" strokeWidth="10" fill="none" />
      <path d={`M${W * 0.05},${H * 0.15} L${W * 0.95},${H * 0.55}`} stroke="#2a332e" strokeWidth="3" strokeDasharray="10 6" fill="none" />
      {visible.map((f) => (
        <path
          key={f.id}
          d={path(f.ring)}
          fill={(emphasis[f.id] ?? 1) <= 0 ? MAP_COLORS.dimmed : (COLOR[f.layer] ?? '#888')}
          fillOpacity={(emphasis[f.id] ?? 1) < 0 ? 0.04 : (emphasis[f.id] ?? 1) === 0 ? 0.1 : f.layer === 'zones' ? 0.06 : f.layer === 'solar-resource' ? 0.12 : 0.28}
          stroke={sel.has(f.id) ? MAP_COLORS.selected : (emphasis[f.id] ?? 1) <= 0 ? MAP_COLORS.dimmed : COLOR[f.layer]}
          strokeWidth={sel.has(f.id) ? 3 : 1.4}
          strokeDasharray={f.geometryStatus === 'SIMULATED' ? '6 4' : undefined}
          onClick={(e) => {
            if (drawing) return;
            e.stopPropagation();
            onFeatureClick(f.id);
          }}
          style={{ cursor: drawing ? 'crosshair' : 'pointer' }}
        >
          <title>{`${f.name} — ${f.geometryStatus.toLowerCase()} geometry`}</title>
        </path>
      ))}
      {drawnSites.map((d) => (
        <path key={d.id} d={path(d.ring)} fill="#ffffff" fillOpacity={0.12} stroke={sel.has(d.id) ? MAP_COLORS.selected : '#fff'} strokeDasharray="2 3" strokeWidth={2} onClick={(e) => { e.stopPropagation(); onFeatureClick(d.id); }} />
      ))}
      {draftRing.length > 0 && (
        <>
          <polyline points={draftRing.map(([lo, la]) => `${x(lo)},${y(la)}`).join(' ')} fill="none" stroke="#fff" strokeWidth={2} strokeDasharray="3 3" />
          {draftRing.map(([lo, la], i) => (
            <circle key={i} cx={x(lo)} cy={y(la)} r={5} fill={MAP_COLORS.selected} stroke="#0c110f" />
          ))}
        </>
      )}
      {factoryMarkers
        .filter((m) => m.emphasis !== 'hidden')
        .map((m) => {
          const dim = m.emphasis === 'dimmed';
          const sel = m.emphasis === 'selected';
          const accent = sel ? MAP_COLORS.selected : dim ? MAP_COLORS.dimmed : MAP_COLORS.existing;
          return (
            <g
              key={m.id}
              role="button"
              aria-label={`${m.code}. ${m.subtitle}`}
              transform={`translate(${x(m.anchor[0])},${y(m.anchor[1])})`}
              opacity={dim ? 0.6 : 1}
              onClick={(e) => {
                e.stopPropagation();
                onFactoryClick?.(m.id);
              }}
              style={{ cursor: 'pointer' }}
            >
              <circle r={sel ? 8 : 7} fill={accent} stroke="#0c110f" strokeWidth={2} />
              <rect x={12} y={-24} rx={6} width={Math.max(150, m.subtitle.length * 6)} height={34} fill="rgba(12,17,15,.9)" stroke={accent} />
              <text x={20} y={-9} fill="#eaffdf" fontSize={12} fontWeight={600}>
                {m.code}
              </text>
              <text x={20} y={5} fill="#a9c79c" fontSize={10.5}>
                {m.subtitle}
              </text>
            </g>
          );
        })}
      <text x={16} y={H - 14} fill="#87938b" fontSize={11}>
        SCHEMATIC — not to scale, not a cadastral map. Factory markers are approximate or schematic demo locations.
      </text>
    </svg>
  );
}
