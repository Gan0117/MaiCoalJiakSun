/**
 * SVG Roof Plan (top-down, metres). Same store and the same GEOM-A geometry
 * as the 3D view, so the two can never disagree. Works without WebGL
 * (FR-065). Panels are separate modules: click to select (Shift adds),
 * drag to move, and in place mode click the roof to add one.
 */
import { memo, useEffect, useMemo, useRef, type PointerEvent } from 'react';
import type { SceneModel } from '@/features/gis/buildingModel';
import { panelRect } from './layout';
import { accessGrid, checkLayout, HEAVY_SHADE_BELOW, SHADED_BELOW } from './placement';
import { registerRoofPicker } from './pick';
import { useStudio } from './studioStore';

const PAD = 4;

const RoofPlan = memo(function RoofPlan({ model: m, hideProposed = false, showSun = false }: { model: SceneModel; hideProposed?: boolean; showSun?: boolean }) {
  const layout = useStudio((s) => s.layout);
  const preview = useStudio((s) => s.dragPreview);
  const selection = useStudio((s) => s.selection);
  const placeMode = useStudio((s) => s.placeMode);
  const ghost = useStudio((s) => s.ghost);
  const lat = useStudio((s) => s.latitude);
  const conditional = useStudio((s) => s.tenure !== 'RECORDED');
  const svgRef = useRef<SVGSVGElement>(null);
  const drag = useRef<{ x: number; z: number; ids: string[]; moved: boolean } | null>(null);
  const shown = preview ?? layout;
  const check = useMemo(() => (shown ? checkLayout(m, shown, lat) : null), [m, shown, lat]);
  const sun = useMemo(() => (showSun ? accessGrid(m, lat) : null), [showSun, m, lat]);
  const sunDataUrl = useMemo(() => {
    if (!sun || typeof document === 'undefined') return null;
    const canvas = document.createElement('canvas');
    canvas.width = sun.cols;
    canvas.height = sun.rows;
    const ctx = canvas.getContext('2d');
    if (!ctx) return null;
    for (let k = 0; k < sun.values.length; k++) {
      const v = sun.values[k];
      if (v >= 0.97) continue;
      ctx.fillStyle = v < HEAVY_SHADE_BELOW ? '#e5484d' : v < SHADED_BELOW ? '#f08a3c' : '#f2c94c';
      ctx.fillRect(k % sun.cols, Math.floor(k / sun.cols), 1, 1);
    }
    return canvas.toDataURL();
  }, [sun]);
  const selected = useMemo(() => new Set(selection), [selection]);
  const [rx0, rz0, rx1, rz1] = m.roofRect;

  const toMetres = (clientX: number, clientY: number) => {
    const svg = svgRef.current;
    const ctm = svg?.getScreenCTM();
    if (!svg || !ctm) return null;
    const p = svg.createSVGPoint();
    p.x = clientX;
    p.y = clientY;
    const q = p.matrixTransform(ctm.inverse());
    return { x: q.x, z: q.y };
  };
  useEffect(() => registerRoofPicker(() => svgRef.current, toMetres), []);

  const onPanelDown = (e: PointerEvent<SVGRectElement>, id: string) => {
    if (placeMode) return;
    e.stopPropagation();
    const st = useStudio.getState();
    if (e.shiftKey || e.ctrlKey || e.metaKey) { st.toggleSelected(id); return; }
    if (!st.selection.includes(id)) st.setSelection([id]);
    const p = toMetres(e.clientX, e.clientY);
    if (!p) return;
    drag.current = { ...p, ids: useStudio.getState().selection, moved: false };
    svgRef.current?.setPointerCapture(e.pointerId);
  };
  const onMove = (e: PointerEvent<SVGSVGElement>) => {
    const p = toMetres(e.clientX, e.clientY);
    if (!p) return;
    if (placeMode) { useStudio.getState().hoverPlace(p.x, p.z); return; }
    const d = drag.current;
    if (!d) return;
    if (Math.hypot(p.x - d.x, p.z - d.z) > 0.3) d.moved = true;
    if (d.moved) useStudio.getState().previewMove(d.ids, p.x - d.x, p.z - d.z);
  };
  const onUp = () => {
    const d = drag.current;
    drag.current = null;
    const st = useStudio.getState();
    if (d?.moved && st.dragPreview) st.commitPreview();
    else if (st.dragPreview) st.setDragPreview(null); // never leave a stale ghost on screen
  };
  const onBackgroundDown = (e: PointerEvent<SVGSVGElement>) => {
    const st = useStudio.getState();
    if (placeMode) {
      const p = toMetres(e.clientX, e.clientY);
      if (p) st.placePanel(p.x, p.z);
      return;
    }
    if (e.target === e.currentTarget || (e.target as Element).getAttribute('data-roof') !== null) st.setSelection([]);
  };

  const fillFor = (i: number) => {
    const st = check?.status[i];
    if (st?.blocking) return '#e5484d';
    if (shown && selected.has(shown.panels[i].id)) return '#1b6fd8';
    if (st?.advice.includes('HEAVY_SHADE')) return '#f08a3c';
    if (st?.advice.includes('SHADED')) return '#e0a63a';
    return conditional ? '#c98a12' : '#1d3d6e';
  };

  return (
    <svg
      ref={svgRef}
      viewBox={`${-PAD} ${-PAD} ${m.width + PAD * 2} ${m.depth + PAD * 2 + 10}`}
      className="h-full w-full select-none touch-none bg-[#f4f6f3]"
      role="img"
      aria-label={`Roof plan, ${m.width} by ${m.depth} metres, usable roof ${rx1 - rx0} by ${rz1 - rz0} metres${layout ? `, ${layout.panels.length} panels` : ''}`}
      style={{ cursor: placeMode ? 'crosshair' : undefined }}
      onPointerDown={onBackgroundDown}
      onPointerMove={onMove}
      onPointerUp={onUp}
      onPointerCancel={onUp}
      onPointerLeave={() => placeMode && useStudio.getState().hoverPlace(null)}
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
      <rect data-roof x={0} y={0} width={m.width} height={m.depth} fill="url(#seam)" stroke="#1f4fbf" strokeWidth={0.35} />
      {/* usable zone */}
      <rect data-roof x={rx0} y={rz0} width={rx1 - rx0} height={rz1 - rz0} fill="#34d399" fillOpacity={0.16} stroke="#059669" strokeWidth={0.18} strokeDasharray="0.8 0.5" />
      {/* sun access: cells the parapet or plant shade rendered as one raster overlay */}
      {sun && sunDataUrl && (
        <image
          pointerEvents="none"
          href={sunDataUrl}
          x={sun.x0}
          y={sun.z0}
          width={sun.cols * sun.cellM}
          height={sun.rows * sun.cellM}
          preserveAspectRatio="none"
          opacity={0.45}
          style={{ imageRendering: 'pixelated' }}
        />
      )}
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
      {/* panels: separate modules */}
      {!hideProposed && shown && shown.panels.length > 0 && (
        <g aria-label={`${shown.panels.length} panels`}>
          {shown.panels.map((p, i) => {
            const [x0, z0, x1, z1] = panelRect(m, p);
            return (
              <rect
                key={p.id}
                x={x0}
                y={z0}
                width={x1 - x0}
                height={z1 - z0}
                fill={fillFor(i)}
                fillOpacity={preview ? 0.8 : 1}
                stroke={selected.has(p.id) ? '#0b3f8a' : '#c9ced4'}
                strokeWidth={selected.has(p.id) ? 0.14 : 0.06}
                className={placeMode ? undefined : 'cursor-grab active:cursor-grabbing'}
                onPointerDown={(e) => onPanelDown(e, p.id)}
                onDoubleClick={() => useStudio.getState().selectBlockOf(p.id)}
              />
            );
          })}
        </g>
      )}
      {/* walkway advice: blocks too large to reach */}
      {!hideProposed && check?.oversizeBlocks.map(([x0, z0, x1, z1], k) => (
        <rect key={k} x={x0 - 0.3} y={z0 - 0.3} width={x1 - x0 + 0.6} height={z1 - z0 + 0.6} fill="none" stroke="#d97706" strokeWidth={0.2} strokeDasharray="1 0.6" pointerEvents="none" />
      ))}
      {/* panel about to be placed */}
      {ghost?.cells.map((c, i) => {
        const [x0, z0, x1, z1] = panelRect(m, { x: c.x, z: c.z, rot: ghost.rot });
        const tone = c.blocked ? '#e5484d' : c.access < SHADED_BELOW ? '#f0a020' : '#2fbf71';
        return <rect key={i} x={x0} y={z0} width={x1 - x0} height={z1 - z0} fill={tone} fillOpacity={0.65} stroke={tone} strokeWidth={0.12} pointerEvents="none" />;
      })}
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
          {shown ? `${shown.panels.length} modules · click to select, double-click for the whole table, Shift to add, drag to move` : 'Original factory: no proposed panels'}
        </text>
        <text x={0} y={m.depth + 8.5} fill="#98a2b3" fontSize={1.1}>
          Front office annex (south, outside the 64 × 50 m canonical footprint) is not shown.
        </text>
      </g>
    </svg>
  );
});

export default RoofPlan;
