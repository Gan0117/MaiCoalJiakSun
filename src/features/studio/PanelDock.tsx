/**
 * On-canvas panel tools, so a first-time user edits the roof where they look:
 * a dock (bottom-right) with the panel groups to add, a selection bar
 * (bottom-centre) when panels are picked, and a short first-use guide.
 */
import { useEffect, useMemo, useState } from 'react';
import { useShallow } from 'zustand/react/shallow';
import { Check, ChevronDown, CircleHelp, MousePointerClick, Plus, RectangleHorizontal, RectangleVertical, RotateCw, Save, Sparkles, Trash2, X } from 'lucide-react';
import type { SceneModel } from '@/features/gis/buildingModel';
import { useFormat } from '@/i18n';
import { capacityKwp, panelGaps, panelSize, sameLayout } from './layout';
import { checkLayout, panelAccess, SHADED_BELOW } from './placement';
import { PANEL_DRAG_TYPE } from './pick';
import { useSession } from '@/stores/session';
import { useDesigns } from './designs';
import { useStudio } from './studioStore';

/** Ready-made mounting tables. A 500 W module is about 1.1 × 2.0 m; what reads as "one big panel" on a real roof is several modules on one frame. */
export const PANEL_GROUPS = [
  { name: 'Single', cols: 1, rows: 1, note: 'One module, for filling gaps' },
  { name: 'Row of 4', cols: 4, rows: 1, note: 'Four modules side by side on one rail' },
  { name: 'Table 5×2', cols: 5, rows: 2, note: 'Ten modules on one frame, two rows' },
  { name: 'Table 10×2', cols: 10, rows: 2, note: 'Twenty modules on one frame: a typical string' },
] as const;

const GUIDE_KEY = 'enerpath-studio-guide-seen';

export function PanelDock({ model, projectId, freeSpots, capex, specYield }: { model: SceneModel; projectId: string; freeSpots: number; capex: number | null; specYield: number | null }) {
  const f = useFormat();
  const st = useStudio(useShallow((s) => ({
    layout: s.layout,
    latitude: s.latitude,
    moduleW: s.moduleW,
    placeRot: s.placeRot,
    selection: s.selection,
    placeMode: s.placeMode,
    placeGroup: s.placeGroup,
    gridSnap: s.gridSnap,
    rotateSelected: s.rotateSelected,
    removeSelected: s.removeSelected,
    setSelection: s.setSelection,
    setPlaceMode: s.setPlaceMode,
    setPlaceGroup: s.setPlaceGroup,
    setPlaceRot: s.setPlaceRot,
    setGridSnap: s.setGridSnap,
    fillBest: s.fillBest,
  })));
  const designs = useDesigns((s) => s.designs);
  // Phones start folded so the roof stays visible; one tap opens the tools.
  const [open, setOpen] = useState(() => typeof window === 'undefined' || window.innerWidth >= 640);
  const [guide, setGuide] = useState(() => { try { return localStorage.getItem(GUIDE_KEY) !== '1'; } catch { return true; } });
  const [saved, setSaved] = useState<string | null>(null);
  // The guided tour explains these tools itself: never show both guides at once,
  // and don't repeat the first-use popup after the tour has walked through them.
  const tourActive = useSession((s) => s.tourActive);
  useEffect(() => {
    if (!tourActive) return;
    setGuide(false);
    try { localStorage.setItem(GUIDE_KEY, '1'); } catch { /* private mode */ }
  }, [tourActive]);
  useEffect(() => { if (!saved) return; const t = setTimeout(() => setSaved(null), 2600); return () => clearTimeout(t); }, [saved]);
  const layout = st.layout;
  const mine = useMemo(() => designs.filter((d) => d.projectId === projectId), [designs, projectId]);
  const onRoof = useMemo(() => (layout ? mine.find((d) => sameLayout(d.layout, layout)) : undefined), [mine, layout]);
  if (!layout) return null;

  const closeGuide = () => { setGuide(false); try { localStorage.setItem(GUIDE_KEY, '1'); } catch { /* private mode */ } };
  const saveDesign = () => {
    if (onRoof) { setSaved(`Already saved as "${onRoof.name}"`); return; }
    const c = checkLayout(model, layout, st.latitude);
    const d = useDesigns.getState().save({ projectId, name: `Design ${mine.length + 1}`, layout, kwp: capacityKwp(layout.panels.length, st.moduleW), meanAccess: c.meanAccess });
    setSaved(`Saved as "${d.name}" · see My designs on the left`);
  };
  const [mw, ml] = panelSize(model, st.placeRot);
  const [gx, gz] = panelGaps(model);

  return (
    <>
      {guide && !tourActive && (
        <div className="solar-guide" role="dialog" aria-label="How to design the roof">
          <div className="solar-guide-head">
            <b>Design your solar roof</b>
            <button type="button" aria-label="Close guide" onClick={closeGuide}><X size={15} /></button>
          </div>
          <ol>
            <li><span>1</span><div><b>Pick panels</b> in <i>Add solar panels</i> at the bottom-right: one module or a whole table.</div></li>
            <li><span>2</span><div><b>Click or tap the roof</b> to put them down, or drag the card onto the roof.
              <div className="solar-legend"><i data-tone="ok" /> good <i data-tone="warn" /> shaded <i data-tone="bad" /> not allowed</div></div></li>
            <li><span>3</span><div><b>Click panels</b> to select, drag to move. Double-click selects a whole table.</div></li>
            <li><span>4</span><div><b>Save design</b> to keep this layout, then try another and compare.</div></li>
          </ol>
          <button type="button" className="solar-guide-ok" onClick={closeGuide}>Got it</button>
        </div>
      )}

      <div className="solar-dock-stack">
      {/* Selection: what you can do with the picked panels */}
      {st.selection.length > 0 && !st.placeMode && (
        <div className="solar-float-sel" role="toolbar" aria-label="Selected panels" data-tour="studio-selection">
          <SelectionDetails model={model} capex={capex} specYield={specYield} />
          <div className="solar-float-sel-btns">
          <button type="button" onClick={() => st.rotateSelected()} title="Rotate (R)"><RotateCw size={15} /> Rotate</button>
          <button type="button" onClick={() => st.removeSelected()} title="Remove (Delete)" data-tone="bad"><Trash2 size={15} /> Remove</button>
          <button type="button" onClick={() => st.setSelection([])} title="Done (Esc)"><Check size={15} /> Done</button>
          </div>
        </div>
      )}

      {open ? (
        <div className="solar-dock" aria-label="Add solar panels" data-tour="studio-dock">
          <div className="solar-dock-head">
            <b>{st.placeMode ? 'Now click the roof' : 'Add solar panels'}</b>
            <button type="button" aria-label="Show the guide" title="How it works" onClick={() => setGuide(true)}><CircleHelp size={15} /></button>
            <button type="button" aria-label="Hide panel tools" title="Hide" onClick={() => { setOpen(false); st.setPlaceMode(false); }}><ChevronDown size={16} /></button>
          </div>
          <div className="solar-dock-tiles">
            {PANEL_GROUPS.map((g) => {
              const active = st.placeMode && st.placeGroup.cols === g.cols && st.placeGroup.rows === g.rows;
              const w = g.cols * mw + (g.cols - 1) * gx, d = g.rows * ml + (g.rows - 1) * gz;
              return (
                <button
                  key={g.name}
                  type="button"
                  className="solar-dock-tile"
                  data-active={active || undefined}
                  aria-pressed={active}
                  draggable
                  onDragStart={(e) => { st.setPlaceGroup({ cols: g.cols, rows: g.rows }); e.dataTransfer.setData(PANEL_DRAG_TYPE, `${g.cols}x${g.rows}`); e.dataTransfer.effectAllowed = 'copy'; }}
                  onClick={() => { if (active) st.setPlaceMode(false); else { st.setPlaceGroup({ cols: g.cols, rows: g.rows }); st.setPlaceMode(true); } }}
                  title={`${g.note} · ${w.toFixed(1)} × ${d.toFixed(1)} m. Click, then click the roof, or drag onto the roof.`}
                >
                  <span className="solar-group-preview" style={{ gridTemplateColumns: `repeat(${g.cols}, 1fr)` }} data-rot={st.placeRot} aria-hidden="true">
                    {Array.from({ length: g.cols * g.rows }, (_, i) => <i key={i} />)}
                  </span>
                  <b>{g.name}</b>
                  <span>{f.number(capacityKwp(g.cols * g.rows, st.moduleW), 1)} kW</span>
                </button>
              );
            })}
          </div>
          <div className="solar-dock-row">
            <div className="solar-seg" role="group" aria-label="Module orientation">
              <button type="button" aria-pressed={st.placeRot === 0} onClick={() => st.setPlaceRot(0)} title="Portrait"><RectangleVertical size={13} aria-hidden="true" /> Portrait</button>
              <button type="button" aria-pressed={st.placeRot === 90} onClick={() => st.setPlaceRot(90)} title="Landscape"><RectangleHorizontal size={13} aria-hidden="true" /> Landscape</button>
            </div>
            <label className="solar-switch" title="Line panels up with the installer grid: rails and row spacing">
              <input type="checkbox" checked={st.gridSnap} onChange={(e) => st.setGridSnap(e.target.checked)} />
              <span aria-hidden="true" /> Snap
            </label>
          </div>
          <div className="solar-dock-actions">
            <button type="button" onClick={() => st.fillBest()} disabled={freeSpots === 0} title="Fill every free, unshaded spot on the grid, keeping walkways">
              <Sparkles size={14} /> {freeSpots ? 'Auto-fill sunny roof' : 'Roof is full'}
            </button>
            <button type="button" data-primary onClick={saveDesign} title="Keep this layout to come back to"><Save size={14} /> Save design</button>
          </div>
          {saved && <p className="solar-dock-note" role="status"><Check size={13} /> {saved}</p>}
          {!saved && st.placeMode && <p className="solar-dock-note"><MousePointerClick size={13} /> Click again on the card or press Esc to stop.</p>}
        </div>
      ) : (
        <button type="button" className="solar-dock-pill" data-tour="studio-dock-pill" onClick={() => setOpen(true)}><Plus size={15} /> Add panels</button>
      )}
      </div>
    </>
  );
}

/** Technical and financial details of the selected modules (FR-050): ID, position, sun access, cost and yield. */
function SelectionDetails({ model, capex, specYield }: { model: SceneModel; capex: number | null; specYield: number | null }) {
  const f = useFormat();
  const st = useStudio(useShallow((s) => ({
    layout: s.layout,
    selection: s.selection,
    moduleW: s.moduleW,
    latitude: s.latitude,
  })));
  const picked = (st.layout?.panels ?? []).filter((p) => st.selection.includes(p.id));
  if (!picked.length) return null;
  const kwp = capacityKwp(picked.length, st.moduleW);
  const access = picked.reduce((a, p) => a + panelAccess(model, p, st.latitude), 0) / picked.length;
  const one = picked.length === 1 ? picked[0] : null;
  const [x0, z0] = model.roofRect;
  return (
    <div className="solar-float-sel-text">
      <b>{one ? `${one.id} · ${st.moduleW} W module` : `${picked.length} modules selected · ${f.number(kwp, 1)} kWp`}</b>
      <dl className="solar-sel-facts">
        {one && <><dt>Position</dt><dd>{(one.x - x0).toFixed(1)} m from west, {(one.z - z0).toFixed(1)} m from north edge · {one.rot === 0 ? 'portrait' : 'landscape'}</dd></>}
        <dt>Sun access</dt><dd data-tone={access < SHADED_BELOW ? 'warn' : 'ok'}>{Math.round(access * 100)}%{access < SHADED_BELOW ? ' · partly shaded' : ''}</dd>
        <dt>Cost</dt><dd>{capex ? f.rm(kwp * capex, 0) : 'Unknown'}</dd>
        <dt>Yield, year 1</dt><dd>{specYield ? `≈ ${f.kwh(kwp * specYield * access)}` : 'Unknown'}</dd>
      </dl>
      <span>Drag on the roof to move · arrow keys nudge</span>
    </div>
  );
}
