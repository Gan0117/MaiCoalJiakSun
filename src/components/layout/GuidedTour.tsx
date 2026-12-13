/**
 * Guided tour: a short walk for a first-time user, from the factory map to
 * designing solar panels in the Energy Studio. It follows the Studio handoff
 * order: pick a pathway, see the panels, add panels, select and move them,
 * check the layout, save designs, read the results.
 *
 * It highlights real controls, opens the tab each step talks about, never
 * places its card over the highlighted part, and never opens by itself:
 * start it from Help → Guided tour.
 */
import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { Compass, X } from 'lucide-react';
import { useT } from '@/i18n';
import { useProjects } from '@/stores/projects';
import { useSession } from '@/stores/session';
import { Button } from '../ui/Button';

interface TourStep {
  /** Exact pathname, no query string and no redirecting route. */
  route: string;
  /**
   * Element to highlight; omit for an intro step with nothing to point at.
   * A list is tried in order and the first visible one is used (e.g. the
   * panel tools, or their folded pill on phones).
   */
  target?: string | string[];
  /** Tab to open first, when the step talks about a tab's content. */
  tab?: string;
  /** Clicked once if the target is missing (e.g. pick a factory so its summary shows). */
  ifMissing?: string;
  /**
   * The Studio panel tools only exist once a rooftop pathway (Top 1 / Top 2)
   * is selected and the view is on After. Steps that need them offer to do it.
   */
  needs?: 'rooftop';
  /**
   * Where the card goes when the part fills the screen and it cannot sit
   * beside it: 'bottom' (default) for tall panels, keeping their title and
   * tabs visible; 'top' for the 3D view, whose controls are at the bottom.
   */
  cardWhenFull?: 'top' | 'bottom';
  /** Short section label, e.g. "Factory map". */
  stage: string;
  title: string;
  /** One short sentence. */
  body: string;
  /** Up to three short how-to lines. */
  tips?: string[];
}

const P = '/app/projects/PROJ-A';
const MAP = '/app/explore';
const STUDIO = `${P}/studio`;

/**
 * The map and Studio workspaces swap the accent to teal; the tour always uses
 * the brand green so it looks the same on every page.
 */
const BRAND_GREEN = {
  '--color-accent': '#7cf04a',
  '--color-accent-hover': '#6ade38',
  '--color-accent-ink': '#0a1906',
  '--color-accent-strong': '#2c7a14',
} as CSSProperties;

export const TOUR_STEPS: TourStep[] = [
  // ── Factory map ──────────────────────────────────────────────────────────
  {
    route: MAP,
    stage: 'Welcome',
    title: 'Welcome to MaiCoalJiakSun',
    body: 'This 2-minute tour walks from the factory map and 3D Energy Studio through Finance, Adoption, Monitoring and Reports. Use Next and Back, or close it any time.',
  },
  {
    route: MAP,
    target: '[data-tour="factory-list"]',
    tab: '[data-tour="tab-factories"]',
    stage: 'Factory map',
    title: 'Your factories',
    body: 'Click a factory to fly to it on the map.',
    tips: ['Type in the search box to find one quickly.'],
  },
  {
    route: MAP,
    target: '[data-tour="layers"]',
    tab: '[data-tour="tab-layers"]',
    stage: 'Factory map',
    title: 'Map layers',
    body: 'Tick a box to show it on the map, untick to hide it.',
  },
  {
    route: MAP,
    target: '[data-tour="map-source"]',
    tab: '[data-tour="tab-factories"]',
    stage: 'Factory map',
    title: 'Change the map',
    body: 'Choose 3D environment, Site Editor or Satellite.',
  },
  {
    route: MAP,
    target: '[data-tour="open-studio"]',
    ifMissing: '[data-tour="factory-list"] li button',
    stage: 'Factory map',
    title: 'Open the Studio',
    body: 'Click Open Studio to design solar panels for this factory. Next, we go there.',
  },
  // ── Energy Studio (handoff order) ────────────────────────────────────────
  {
    route: STUDIO,
    target: '[data-tour="studio-pathways"]',
    tab: '[data-tour="tab-system"]',
    stage: 'Energy Studio',
    title: '1. Pick a pathway',
    body: 'Click Top 1 or Top 2 to put solar panels on the roof.',
    tips: ['Each card shows the cost and payback.'],
  },
  {
    route: STUDIO,
    target: '[data-tour="studio-pathways"]',
    tab: '[data-tour="tab-site"]',
    stage: 'Energy Studio',
    title: 'Site tab',
    body: 'Facts about your building. Switch on Sun access to see the sunny parts of the roof.',
  },
  {
    route: STUDIO,
    target: '[data-tour="studio-view"]',
    tab: '[data-tour="tab-system"]',
    needs: 'rooftop',
    stage: 'Energy Studio',
    title: '2. Your panels on the roof',
    cardWhenFull: 'top',
    body: 'The suggested panels are drawn on the roof.',
    tips: ['After shows the panels, Before shows the roof today.', 'Undo and redo are at the top.'],
  },
  {
    route: STUDIO,
    target: ['[data-tour="studio-dock"]', '[data-tour="studio-dock-pill"]'],
    needs: 'rooftop',
    stage: 'Energy Studio',
    title: '3. Add solar panels',
    body: 'Pick a size, then click the roof to place it.',
    tips: ['Green = OK, orange = shaded, red = not allowed.', 'Auto-fill sunny roof fills the best spots for you.'],
  },
  {
    route: STUDIO,
    target: ['[data-tour="studio-selection"]', '[data-tour="studio-view"]'],
    needs: 'rooftop',
    stage: 'Energy Studio',
    title: '4. Move and edit panels',
    cardWhenFull: 'top',
    body: 'Click a panel to select it, then drag to move it.',
    tips: ['R rotates, Delete removes, Esc cancels.', 'Double-click selects a whole table.', 'Ctrl+Z undoes, Ctrl+Y redoes.'],
  },
  {
    route: STUDIO,
    target: '[data-tour="studio-checks"]',
    tab: '[data-tour="tab-system"]',
    needs: 'rooftop',
    stage: 'Energy Studio',
    title: '5. Is the layout OK?',
    body: 'Green ticks mean the layout is fine. Orange shows what to fix.',
    tips: ['Open walkways for me fixes blocks that are too big.'],
  },
  {
    route: STUDIO,
    target: '[data-tour="studio-designs"]',
    tab: '[data-tour="tab-system"]',
    needs: 'rooftop',
    stage: 'Energy Studio',
    title: '6. My designs',
    body: 'Click Save design to keep a layout. Click a saved one to bring it back.',
  },
  {
    route: STUDIO,
    target: '[data-tour="studio-results"]',
    tab: '[data-tour="tab-production"]',
    stage: 'Energy Studio',
    title: '7. Results: Production',
    body: 'How much power your panels make. It updates as you edit.',
  },
  {
    route: STUDIO,
    target: '[data-tour="studio-results"]',
    tab: '[data-tour="tab-savings"]',
    stage: 'Energy Studio',
    title: 'Results: Bill savings',
    body: 'How much you save on your electricity bill.',
  },
  // ── Finance, Adoption, Monitoring & Reports ──────────────────────────────
  {
    route: `${P}/finance`,
    target: '[data-tour="finance-areas"]',
    stage: 'Finance Hub',
    title: 'Costs, returns and funding',
    body: 'Model payback and cashflow, compare supplier quotations, and track your loan readiness checklist.',
    tips: ['Confirming a quotation updates only your draft — approved baselines stay immutable.'],
  },
  {
    route: `${P}/adoption`,
    target: '[data-tour="procurement"]',
    stage: 'Adoption',
    title: 'Choose a solar supplier',
    body: 'Shortlist suppliers, preview redacted RFQs, compare quotes, and confirm your funding path.',
  },
  {
    route: `${P}/adoption`,
    target: '[data-tour="adoption-roadmap"]',
    stage: 'Adoption',
    title: 'From decision to installation',
    body: 'Track internal approval, landlord consent, site inspection, regulatory steps and commissioning.',
    tips: ['Click any milestone or the Next Action card to open its workstream panel.'],
  },
  {
    route: `${P}/monitor`,
    target: '[data-tour="monitor"]',
    stage: 'Energy Monitor',
    title: 'After installation',
    body: 'Compare actual generation against the original baseline and weather-adjusted expectations.',
    tips: ['This project is not commissioned yet — click Open installed system (PROJ-C) to see live examples.'],
  },
  {
    route: `${P}/reports`,
    target: '[data-tour="report"]',
    stage: 'Reports',
    title: 'Share version-bound reports',
    body: 'Preview redactions, switch templates for board, landlord or lender, and export printable briefs.',
  },
  // ── Help ─────────────────────────────────────────────────────────────────
  {
    route: `${P}/reports`,
    target: '[data-tour="help-menu"]',
    stage: 'You’re ready',
    title: 'Need this tour again?',
    body: 'Click ? and choose Guided tour. Copilot sits at the bottom right whenever you need help.',
  },
];

/** Window event the Studio answers by selecting a rooftop pathway on After. */
export const TOUR_OPEN_ROOFTOP = 'enerpath:tour-open-rooftop';
/** The panel tools (open or folded): present only for a rooftop pathway on After. */
const PANEL_TOOLS = '[data-tour="studio-dock"], [data-tour="studio-dock-pill"]';

/** Ask the Studio to select the first rooftop pathway on After, so the panel tools appear. */
function openRooftop() {
  window.dispatchEvent(new Event(TOUR_OPEN_ROOFTOP));
}

/**
 * The part of an element you can actually see: cut by every scrolling or
 * clipping box around it and by the window. A long list inside a scroll box
 * is only highlighted where it shows, never over the bars beneath it.
 */
function visibleRect(el: Element): DOMRect | null {
  const r = el.getBoundingClientRect();
  let left = r.left;
  let top = r.top;
  let right = r.right;
  let bottom = r.bottom;
  for (let p = el.parentElement; p && p !== document.body; p = p.parentElement) {
    const cs = getComputedStyle(p);
    if (cs.overflowX !== 'visible' || cs.overflowY !== 'visible') {
      const b = p.getBoundingClientRect();
      left = Math.max(left, b.left);
      top = Math.max(top, b.top);
      right = Math.min(right, b.right);
      bottom = Math.min(bottom, b.bottom);
    }
  }
  left = Math.max(left, 0);
  top = Math.max(top, 0);
  right = Math.min(right, window.innerWidth);
  bottom = Math.min(bottom, window.innerHeight);
  // A hidden or scrolled-away element has no visible area.
  if (right - left < 4 || bottom - top < 4) return null;
  return new DOMRect(left, top, right - left, bottom - top);
}

function firstVisible(targets: string[]): { el: Element; rect: DOMRect } | null {
  for (const sel of targets) {
    const el = document.querySelector(sel);
    const rect = el && visibleRect(el);
    if (el && rect) return { el, rect };
  }
  return null;
}

/** The highlight box: 4px around the part, kept inside the window so all four sides show. */
function ringBox(rect: DOMRect) {
  const left = Math.max(2, rect.left - 4);
  const top = Math.max(2, rect.top - 4);
  const right = Math.min(window.innerWidth - 2, rect.right + 4);
  const bottom = Math.min(window.innerHeight - 2, rect.bottom + 4);
  return { left, top, width: right - left, height: bottom - top };
}

/** Space kept clear between the highlight ring and the card, and around the window edge. */
const GAP = 14;
const EDGE = 12;
/** Top of the area the card may use: below the header. */
const TOP = 44;

type Box = { l: number; t: number; r: number; b: number };

/** App panels and controls the card should not sit on when there is another free spot. */
const APP_PANELS =
  '.solar-map-panel, .solar-map-inspector, .solar-basemap-control, .solar-map-nav, [role="toolbar"], ' +
  '.solar-pathways, .solar-inspector, .solar-dock-stack > *, .solar-insight, .solar-insight-pill, .solar-studio-back, header';

/** Boxes of the visible app panels, leaving out the highlighted part and what holds it. */
function panelBoxes(target: Element | null): Box[] {
  const out: Box[] = [];
  document.querySelectorAll(APP_PANELS).forEach((el) => {
    if (target && (el.contains(target) || target.contains(el))) return;
    const r = el.getBoundingClientRect();
    if (r.width > 2 && r.height > 2) out.push({ l: r.left, t: r.top, r: r.right, b: r.bottom });
  });
  return out;
}

/**
 * Where to put the card: never on the highlighted part, and where possible
 * not on the app's other panels either: the free spot closest to the part. When the part fills
 * the screen, the card goes at the bottom (tall panels keep their title and
 * tabs visible) or, for the 3D view, at its top over the sky.
 */
function placeCard(
  rect: DOMRect | null,
  w: number,
  h: number,
  avoid: Box[],
  whenFull: 'top' | 'bottom' = 'bottom',
): { left: number; top: number } {
  const vw = window.innerWidth;
  const vh = window.innerHeight;
  const minT = TOP + EDGE;
  const maxT = vh - h - EDGE;
  const maxL = vw - w - EDGE;
  const bottomLeft = { left: EDGE, top: maxT };
  // Nothing to point at (the welcome step): aim for the middle of the screen.
  const mid = { l: vw / 2, t: vh / 2, r: vw / 2, b: vh / 2 };
  const ring: Box = rect ? { l: rect.left - 8, t: rect.top - 8, r: rect.right + 8, b: rect.bottom + 8 } : mid;
  const area = (o: { left: number; top: number }, b: Box) =>
    Math.max(0, Math.min(o.left + w, b.r) - Math.max(o.left, b.l)) * Math.max(0, Math.min(o.top + h, b.b) - Math.max(o.top, b.t));
  const clamp = (v: number, lo: number, hi: number) => Math.min(Math.max(lo, v), hi);
  const range = (lo: number, hi: number) => {
    const out: number[] = [];
    for (let v = lo; v <= hi; v += 16) out.push(v);
    if (hi >= lo) out.push(hi);
    return out;
  };

  // Candidate spots: anywhere on screen, on a 16px grid, plus the edges.
  const spots: { left: number; top: number }[] = [];
  for (const left of range(EDGE, maxL)) for (const top of range(minT, maxT)) spots.push({ left, top });

  const fits = (o: { left: number; top: number }) => o.left >= EDGE && o.top >= minT - 0.5 && o.left <= maxL + 0.5 && o.top <= maxT + 0.5;
  const free = spots.filter((o) => fits(o) && (!rect || area(o, ring) === 0));
  if (!rect && !free.length) return { left: clamp((vw - w) / 2, EDGE, maxL), top: clamp((vh - h) / 2, minT, maxT) };
  if (!free.length && rect) {
    if (whenFull === 'top') return { left: EDGE, top: clamp(rect.top + GAP, minT, maxT) };
    return bottomLeft;
  }
  // Fewest app panels covered first, then the closest to the part.
  const distance = (o: { left: number; top: number }) => {
    if (!rect) return Math.hypot(o.left + w / 2 - vw / 2, o.top + h / 2 - vh / 2);
    const dx = Math.max(0, ring.l - (o.left + w), o.left - ring.r);
    const dy = Math.max(0, ring.t - (o.top + h), o.top - ring.b);
    // Beside the part, line the card up with its top.
    const align = dx > 0 ? Math.abs(o.top - clamp(ring.t, minT, maxT)) : Math.abs(o.left - clamp(ring.l, EDGE, maxL));
    return dx + dy + align * 0.5;
  };
  const score = (o: { left: number; top: number }) => {
    const covered = avoid.reduce((sum, b) => sum + area(o, b), 0);
    return Math.ceil(covered / 400) * 1000 + distance(o);
  };
  const best = free.reduce((a, o) => (score(o) < score(a) ? o : a));
  // For the 3D view, its own sky is a better spot than another panel.
  if (rect && whenFull === 'top' && score(best) >= 1000) return { left: clamp(rect.left + GAP, EDGE, maxL), top: clamp(rect.top + GAP, minT, maxT) };
  return best;
}

export function GuidedTour() {
  const t = useT();
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const active = useSession((s) => s.tourActive);
  const stepIdx = useSession((s) => s.tourStep);
  const setStep = useSession((s) => s.setTourStep);
  const end = useSession((s) => s.endTour);
  const setActiveProject = useProjects((s) => s.setActive);
  const [rect, setRect] = useState<DOMRect | null>(null);
  const [canOpenRooftop, setCanOpenRooftop] = useState(false);
  // True only once the target has been missing for a while: a step that opens
  // a tab or a page first needs a moment before its part exists.
  const [missing, setMissing] = useState(false);
  // The card stays hidden after a step change until its part has stopped
  // moving (a tab or panel opening, a page loading), then shows in place:
  // it never slides from one spot to another.
  const [readyStep, setReadyStep] = useState(-1);
  const [avoid, setAvoid] = useState<Box[]>([]);
  // Once shown, the card keeps its spot while panels around it finish loading;
  // it moves only if the highlighted part moves or the window changes size.
  const pinned = useRef<{ key: string; pos: { left: number; top: number } } | null>(null);
  const card = useRef<HTMLDivElement>(null);
  const [cardH, setCardH] = useState(200);
  const [, setViewport] = useState(0);
  const step = TOUR_STEPS[stepIdx];

  useEffect(() => {
    if (!active || !step) return;
    const project = step.route.match(/^\/app\/projects\/([^/]+)/)?.[1];
    if (project) setActiveProject(project);
    if (pathname !== step.route) navigate(step.route);
  }, [active, step, pathname, navigate, setActiveProject]);

  useEffect(() => {
    if (!active || !step) return;
    const targets = !step.target ? [] : Array.isArray(step.target) ? step.target : [step.target];
    let timer = 0;
    let scrolled = false;
    let tabDone = false;
    let fallbackDone = false;
    let missingSince = 0;
    let last = '';
    let stableFor = 0;
    let settled = false;
    setMissing(false);
    const measure = () => {
      // Open the tab this step talks about (once it exists on the page).
      if (step.tab && !tabDone) {
        const tab = document.querySelector<HTMLElement>(step.tab);
        if (tab) {
          tabDone = true;
          if (tab.getAttribute('aria-selected') !== 'true') tab.click();
        }
      }
      // Scroll the part into view once, before measuring what shows of it
      // (e.g. "My designs" further down the pathways panel on a phone).
      if (!scrolled) {
        const el = targets.map((sel) => document.querySelector(sel)).find((e) => e && e.getBoundingClientRect().width > 0);
        if (el) {
          scrolled = true;
          el.scrollIntoView({ block: 'nearest', behavior: 'auto' });
        }
      }
      const hit = targets.length ? firstVisible(targets) : null;
      if (!hit && step.ifMissing && !fallbackDone) {
        const el = document.querySelector<HTMLElement>(step.ifMissing);
        if (el) {
          fallbackDone = true;
          el.click();
        }
      }
      setRect(hit?.rect ?? null);
      const boxes = panelBoxes(hit?.el ?? null).map((b) => ({ l: Math.round(b.l), t: Math.round(b.t), r: Math.round(b.r), b: Math.round(b.b) }));
      setAvoid((prev) => (JSON.stringify(prev) === JSON.stringify(boxes) ? prev : boxes));
      if (hit || !targets.length) missingSince = 0;
      else if (!missingSince) missingSince = Date.now();
      const lost = !!missingSince && Date.now() - missingSince > 2000;
      setMissing(lost);
      // Ready once the part is in the same place on two checks in a row.
      // Ready once the part and the panels around it have stopped changing
      // (a tab opening, a panel loading): then the card's spot is final.
      const now = (hit ? [hit.rect.left, hit.rect.top, hit.rect.width, hit.rect.height].map(Math.round).join() : '') + JSON.stringify(boxes);
      stableFor = now === last ? stableFor + 1 : 0;
      last = now;
      // A step with nothing to point at waits a little longer for its page to fill in.
      const needed = targets.length ? 2 : 8;
      if (!settled && (((hit || !targets.length) && stableFor >= needed) || lost)) {
        settled = true;
        setReadyStep(stepIdx);
      }
      const toolsShown = !!document.querySelector(PANEL_TOOLS);
      setCanOpenRooftop(step.needs === 'rooftop' && !toolsShown && !!document.querySelector('[data-tour="studio-view"]'));
      timer = window.setTimeout(measure, settled ? 300 : 50);
    };
    measure();
    return () => clearTimeout(timer);
  }, [active, step, stepIdx, pathname]);

  // Re-place the card when the window size changes.
  useEffect(() => {
    if (!active) return;
    const onResize = () => setViewport((n) => n + 1);
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, [active]);

  // The card's height depends on its text: measure it to place it.
  useLayoutEffect(() => {
    const h = card.current?.offsetHeight;
    if (h && Math.abs(h - cardH) > 1) setCardH(h);
  });

  if (!active || !step) return null;
  const last = stepIdx === TOUR_STEPS.length - 1;
  const ready = readyStep === stepIdx;
  const cardW = Math.min(340, window.innerWidth - 2 * EDGE);
  const pinKey = [stepIdx, rect && [rect.left, rect.top, rect.width, rect.height].map(Math.round).join(), window.innerWidth, window.innerHeight, cardH].join('|');
  let pos: { left: number; top: number };
  if (ready && pinned.current?.key === pinKey) pos = pinned.current.pos;
  else {
    pos = placeCard(rect, cardW, cardH, avoid, step.cardWhenFull);
    if (ready) pinned.current = { key: pinKey, pos };
  }

  return (
    <div
      // Ring and card fade in as one, already in place, so neither shows before the other.
      style={{ ...BRAND_GREEN, opacity: ready ? 1 : 0, transition: ready ? 'opacity 160ms ease-out' : 'none' }}
    >
      {rect && (
        <div
          aria-hidden="true"
          className="pointer-events-none fixed z-[150] rounded-xl border-4 border-accent"
          style={ringBox(rect)}
        />
      )}
      <div
        ref={card}
        role="dialog"
        aria-label="Guided tour"
        className="fixed z-[160] rounded-2xl border border-border bg-surface p-4 shadow-[var(--shadow-pop)]"
        style={{
          left: pos.left,
          top: pos.top,
          width: cardW,
          // Hidden (and not clickable) until the step is ready.
          visibility: ready ? 'visible' : 'hidden',
        }}
      >
        <div className="mb-2 flex items-center justify-between">
          <span className="inline-flex items-center gap-1.5 text-xs font-medium text-accent-strong">
            <Compass size={14} /> {t('top.guidedTour')} · {stepIdx + 1}/{TOUR_STEPS.length}
          </span>
          <button type="button" onClick={end} aria-label={t('common.skip')} className="rounded p-1 text-muted hover:bg-surface-sunken">
            <X size={15} />
          </button>
        </div>
        <div className="mb-3 h-1 overflow-hidden rounded-full bg-surface-sunken" aria-hidden="true">
          <div className="h-full rounded-full bg-accent" style={{ width: `${((stepIdx + 1) / TOUR_STEPS.length) * 100}%` }} />
        </div>
        <p className="text-[11px] font-medium uppercase tracking-wide text-subtle">{step.stage}</p>
        <h3 className="text-[15px] font-semibold text-ink">{step.title}</h3>
        <p className="mt-1 text-[13px] text-muted">{step.body}</p>
        {step.tips && (
          <ul className="mt-1.5 space-y-0.5 text-[12.5px] text-muted">
            {step.tips.map((tip) => (
              <li key={tip} className="flex gap-1.5">
                <span className="text-accent-strong" aria-hidden="true">•</span>
                {tip}
              </li>
            ))}
          </ul>
        )}
        {canOpenRooftop && (
          <div className="mt-2 rounded-lg bg-surface-sunken p-2.5 text-xs text-muted">
            <p>Pick Top 1 or Top 2 first to see the panels.</p>
            <Button size="sm" className="mt-2" onClick={openRooftop}>
              Do it for me
            </Button>
          </div>
        )}
        {step.target && !rect && missing && !canOpenRooftop && <p className="mt-2 text-xs text-warning">Can’t see this part on this screen. Press Next.</p>}
        <div className="mt-4 flex items-center justify-between gap-2">
          <Button size="sm" variant="ghost" onClick={end}>
            {t('common.skip')}
          </Button>
          <div className="flex gap-1.5">
            <Button size="sm" disabled={stepIdx === 0} onClick={() => setStep(stepIdx - 1)}>
              {t('common.back')}
            </Button>
            <Button size="sm" variant="primary" onClick={() => (last ? end() : setStep(stepIdx + 1))}>
              {last ? 'Finish' : t('common.next')}
            </Button>
          </div>
        </div>
      </div>
    </div>
  );
}
