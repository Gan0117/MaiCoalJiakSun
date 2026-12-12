/**
 * Screen point → roof point, registered by whichever view is showing (3D scene
 * or Roof Plan), so a panel dragged in from the tray lands where it is dropped.
 */
export type RoofPicker = (clientX: number, clientY: number) => { x: number; z: number } | null;

const pickers = new Set<{ el: () => Element | null; pick: RoofPicker }>();

export function registerRoofPicker(el: () => Element | null, pick: RoofPicker): () => void {
  const entry = { el, pick };
  pickers.add(entry);
  return () => { pickers.delete(entry); };
}

/** Roof point under a screen point, from the view the point is over. */
export function pickRoof(clientX: number, clientY: number): { x: number; z: number } | null {
  for (const { el, pick } of pickers) {
    const r = el()?.getBoundingClientRect();
    if (r && clientX >= r.left && clientX <= r.right && clientY >= r.top && clientY <= r.bottom) return pick(clientX, clientY);
  }
  return null;
}

/** MIME type for a module dragged from the panel tray. */
export const PANEL_DRAG_TYPE = 'application/x-pv-module';
