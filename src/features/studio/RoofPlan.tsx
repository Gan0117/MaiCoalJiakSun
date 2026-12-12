/**
 * SVG Roof Plan (top-down, metres). Same store and the same GEOM-A geometry
 * as the 3D view, so the two can never disagree. Works without WebGL
 * (FR-065) and supports keyboard moves (NFR-005).
 */
import { useMemo, useRef, useState, type KeyboardEvent, type PointerEvent } from 'react';
import type { SceneModel } from '@/features/gis/buildingModel';
import { arrayBounds, checkLayout, dragTo, moved, panelCell, SNAP_M, type ArrayLayout } from './layout';
import { useStudio } from './studioStore';

const PAD = 4;

export default function RoofPlan({ model: m, hideProposed = false }: { model: SceneModel; hideProposed?: boolean }) {
  const layout = useStudio((s) => s.layout);
  const preview = useStudio((s) => s.dragPreview);
  const selected = useStudio((s) => s.selected);
  const select = useStudio((s) => s.select);
  const conditional = useStudio((s) => s.tenure !== 'RECORDED');
  const setDragPreview = useStudio((s) => s.setDragPreview);
  const commitLayout = useStudio((s) => s.commitLayout);
  const svgRef = useRef<SVGSVGElement>(null);
  const drag = useRef<{ x: number; z: number; base: ArrayLayout } | null>(null);
  const [focused, setFocused] = useState(false);
  const shown = preview ?? layout;
  const check = useMemo(() => (shown ? checkLayout(m, shown) : null), [m, shown]);
  const [rx0, rz0, rx1, rz1] = m.roofRect;

  const toMetres = (e: PointerEvent) => {
    const svg = svgRef.current;
    const ctm = svg?.getScreenCTM();
    if (!svg || !ctm) return null;
    const p = svg.createSVGPoint();
    p.x = e.clientX;
    p.y = e.clientY;
    const q = p.matrixTransform(ctm.inverse());
    return { x: q.x, z: q.y };
  };

  const onDown = (e: PointerEvent<SVGGElement>) => {
    if (!layout) return;
    select('array');
    const p = toMetres(e);
    if (!p) return;
    drag.current = { ...p, base: layout };
    e.currentTarget.setPointerCapture(e.pointerId);
  };
  const onMove = (e: PointerEvent<SVGGElement>) => {
    if (!drag.current) return;
    const p = toMetres(e);
    if (!p) return;
    setDragPreview(dragTo(m, drag.current.base, p.x - drag.current.x, p.z - drag.current.z));
  };
  const onUp = () => {
    const next = useStudio.getState().dragPreview;
    const active = drag.current;
    drag.current = null;
    if (!active) {
      if (next) setDragPreview(null); // never leave a stale ghost on screen
      return;
    }
    if (next) commitLayout(next);
  };
  const onKey = (e: KeyboardEvent<SVGGElement>) => {
    if (!layout) return;
    const d: Record<string, [number, number]> = { ArrowLeft: [-SNAP_M, 0], ArrowRight: [SNAP_M, 0], ArrowUp: [0, -SNAP_M], ArrowDown: [0, SNAP_M] };
    const v = d[e.key];
    if (!v) return;
    e.preventDefault();
    commitLayout(moved(layout, v[0], v[1]));
  };

  const b = shown ? arrayBounds(m, shown) : null;
  const ghost = !!preview;

  return (
    <svg
      ref={svgRef}
      viewBox={`${-PAD} ${-PAD} ${m.width + PAD * 2} ${m.depth + PAD * 2 + 10}`}
      className="h-full w-full select-none touch-none bg-[#f4f6f3]"
      role="img"
      aria-label={`Roof plan, ${m.width} by ${m.depth} metres, usable roof ${rx1 - rx0} by ${rz1 - rz0} metres${layout ? `, ${layout.panelCount} panels` : ''}`}
      onPointerDown={(e) => e.target === e.currentTarget && select(null)}
    >
      <defs>
        <pattern id="seam" width="2" height="2" patternUnits="userSpaceOnUse">
          <rect width="2" height="2" fill="#dde1e5" />
          <line x1="0" y1="0" x2="0" y2="2" stroke="#c6ccd2" strokeWidth="0.06" />
        </pattern>
        <pattern id="hatch" width="1" height="1" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
          <line x1="0" y1="0" x2="0" y2="1" stroke="#e5484d" strokeWidth="0.12" />
        </pattern>
      </defs>
      {/* building + parapet */}
      <rect x={0} y={0} width={m.width} height={m.depth} fill="url(#seam)" stroke="#1f4fbf" strokeWidth={0.35} />
      {/* usable zone */}
      <rect x={rx0} y={rz0} width={rx1 - rx0} height={rz1 - rz0} fill="#34d399" fillOpacity={0.16} stroke="#059669" strokeWidth={0.18} strokeDasharray="0.8 0.5" />
      <text x={rx0 + 0.4} y={rz0 - 0.5} fontSize={1.3} fill="#047857">
        Usable roof {rx1 - rx0} × {rz1 - rz0} m
      </text>
      {/* obstacles */}
      {m.obstacles.map(([x0, z0, x1, z1], i) => (
        <g key={i}>
          <rect x={x0} y={z0} width={x1 - x0} height={z1 - z0} fill="url(#hatch)" stroke="#e5484d" strokeWidth={0.18} />
          <text x={x0} y={z1 + 1.6} fontSize={1.2} fill="#b42318">
            Rooftop plant
          </text>
        </g>
      ))}
      {/* array */}
      {!hideProposed && shown && shown.panelCount > 0 && (
        <g
          role="button"
          tabIndex={0}
          aria-label={`PV array, ${shown.panelCount} panels. Arrow keys move by ${SNAP_M} metres.`}
          className="cursor-grab outline-none active:cursor-grabbing"
          onPointerDown={onDown}
          onPointerMove={onMove}
          onPointerUp={onUp}
          onPointerCancel={onUp}
          onLostPointerCapture={onUp}
          onKeyDown={onKey}
          onFocus={() => (setFocused(true), select('array'))}
          onBlur={() => setFocused(false)}
        >
          {Array.from({ length: shown.panelCount }, (_, i) => {
            const [x0, z0, x1, z1] = panelCell(m, shown, i);
            const bad = check?.invalidPanels.has(i);
            const gx = (x1 - x0 - m.panelW) / 2;
            const gz = (z1 - z0 - m.panelL) / 2;
            return (
              <rect
                key={i}
                x={x0 + gx}
                y={z0 + gz}
                width={m.panelW}
                height={m.panelL}
                fill={bad ? '#e5484d' : ghost ? '#2fbf71' : conditional ? '#c98a12' : selected === 'array' ? '#1b6fd8' : '#1d3d6e'}
                fillOpacity={ghost ? 0.75 : 1}
              />
            );
          })}
          {b && (
            <rect x={b[0]} y={b[1]} width={b[2] - b[0]} height={b[3] - b[1]} fill="transparent" stroke={selected === 'array' || focused ? '#0b5cad' : 'transparent'} strokeWidth={0.25} strokeDasharray="1 0.5" />
          )}
        </g>
      )}
      {/* dimensions + north arrow */}
      <g fontSize={1.4} fill="#475467">
        <text x={m.width / 2} y={m.depth + 2.6} textAnchor="middle">
          {m.width} m
        </text>
        <text x={-1.6} y={m.depth / 2} textAnchor="middle" transform={`rotate(-90 ${-1.6} ${m.depth / 2})`}>
          {m.depth} m
        </text>
        <text x={m.width - 1} y={-1.2} textAnchor="end">
          N ↑
        </text>
        <text x={0} y={m.depth + 6}>
          {b ? `Array origin (${b[0].toFixed(1)}, ${b[1].toFixed(1)}) m · snap ${SNAP_M} m` : 'Original factory: no proposed panels'}
        </text>
        <text x={0} y={m.depth + 8.5} fill="#98a2b3" fontSize={1.1}>
          Front office annex (south, outside the 64 × 50 m canonical footprint) is not shown.
        </text>
      </g>
    </svg>
  );
}
