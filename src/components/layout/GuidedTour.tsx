/**
 * Guided tour (§6.01): walks a first-time factory owner through the whole
 * journey, from the factory map to reports. It highlights real working
 * controls, supports next/back/skip/restart and never approves anything on
 * the user's behalf. It starts by itself the first time the factory map is
 * opened, and can be restarted from Help → Guided tour.
 */
import { useEffect, useState, type CSSProperties } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { Compass, X } from 'lucide-react';
import { useT } from '@/i18n';
import { useProjects } from '@/stores/projects';
import { useSession } from '@/stores/session';
import { Button } from '../ui/Button';

interface TourStep {
  /** Exact pathname, no query string and no redirecting route. */
  route: string;
  /** Element to highlight; omit for an intro step with nothing to point at. */
  target?: string;
  /** Short stage label shown above the title, e.g. "1 · Find your factory". */
  stage: string;
  title: string;
  body: string;
}

const P = '/app/projects/PROJ-A';

/**
 * The map and Studio workspaces swap the accent to teal; the tour always uses
 * the MaiCoalJiakSun brand green so it looks the same on every page.
 */
const BRAND_GREEN = {
  '--color-accent': '#7cf04a',
  '--color-accent-hover': '#6ade38',
  '--color-accent-ink': '#0a1906',
  '--color-accent-strong': '#2c7a14',
} as CSSProperties;

export const TOUR_STEPS: TourStep[] = [
  // ── 1 · Find your factory ────────────────────────────────────────────────
  {
    route: '/app/explore',
    stage: 'Welcome',
    title: 'Welcome to MaiCoalJiakSun',
    body: 'This tour takes about two minutes and follows one factory from first look to a finished report: map → assessment → evidence → design → policy → finance → adoption → monitoring → reports. Use Next and Back, or Skip at any time. Data in this demo is synthetic and labelled.',
  },
  {
    route: '/app/explore',
    target: '[data-tour="factory-list"]',
    stage: '1 · Find your factory',
    title: 'Your factories',
    body: 'All of your enterprise’s factories are listed here and shown on the map. Search or filter the list, then click a factory to see its summary. From the summary, Open Studio designs its solar system and Assessment collects its data.',
  },
  {
    route: '/app/explore',
    target: '[data-tour="layers"]',
    stage: '1 · Find your factory',
    title: 'Map layers',
    body: 'Switch to Map layers to show buildings, plots, zones and the assumed solar resource. Turning layers on or off never clears the factory you selected. Use the + and − buttons at the bottom right to zoom.',
  },
  // ── 2 · Tell us about the site ───────────────────────────────────────────
  {
    route: `${P}/assessment`,
    target: '[data-tour="stepper"]',
    stage: '2 · Smart Assessment',
    title: 'Six short steps',
    body: 'Answer questions about the site, electricity bills, operations, finance and goals. Your answers save automatically, so you can stop and come back later. Choose Existing Business or Future Development at the top — a future site never needs a bill.',
  },
  {
    route: `${P}/assessment`,
    target: '[data-tour="questions"]',
    stage: '2 · Smart Assessment',
    title: 'Next best questions',
    body: 'The answers that would improve the result most are listed here, with the reason and which pathways they affect. If you don’t know a value, answer “I don’t know” — the app never makes one up.',
  },
  // ── 3 · Check the evidence ───────────────────────────────────────────────
  {
    route: `${P}/assessment/review`,
    target: '[data-tour="evidence-table"]',
    stage: '3 · Evidence review',
    title: 'Where every number comes from',
    body: 'Each input shows its source and quality. If something is wrong, correct it here: the original value is kept for the record. Resolve any conflicts listed above the table.',
  },
  {
    route: `${P}/assessment/review`,
    target: '[data-tour="decision"]',
    stage: '3 · Evidence review',
    title: 'Recommended pathways',
    body: 'Once the inputs are ready, the app ranks the solar pathways that fit your factory (for example rooftop ownership, leasing or a green tariff). From here, open the Studio, the Policy Centre or the Finance Hub.',
  },
  // ── 4 · Design the system ────────────────────────────────────────────────
  {
    route: `${P}/studio`,
    target: '[data-tour="studio-pathways"]',
    stage: '4 · Energy Studio',
    title: 'Pick a pathway',
    body: 'Choose a pathway to see it on your factory’s 3D model. Selecting one also unlocks the panel editor, where you can add, move or remove solar panels on the roof.',
  },
  {
    route: `${P}/studio`,
    target: '[data-tour="studio-toolbar"]',
    stage: '4 · Energy Studio',
    title: 'Studio toolbar',
    body: 'Switch between 3D, Split and Roof Plan views, compare Before and After, and undo changes. The buttons at each end open or close the side panels.',
  },
  {
    route: `${P}/studio`,
    target: '[data-tour="studio-results"]',
    stage: '4 · Energy Studio',
    title: 'Results',
    body: 'See the system size, yearly production and bill savings update as you design. The More tab links to policy, finance and adoption, and lets you save versions to compare.',
  },
  // ── 5 · Incentives and money ─────────────────────────────────────────────
  {
    route: `${P}/policy`,
    target: '[data-tour="policy-register"]',
    stage: '5 · Policy Centre',
    title: 'Which programmes apply',
    body: 'Every incentive and rule is screened against your project. Search the register, tick the policies you care about and re-evaluate. The rule trace and blockers on the right explain exactly what passes and what still stops the project.',
  },
  {
    route: `${P}/finance`,
    target: '[data-tour="finance-areas"]',
    stage: '6 · Finance Hub',
    title: 'Costs, returns and funding',
    body: 'Financial modelling shows cost, payback and savings, and lets you try different prices and loan terms. Financing execution is where you prepare the funding application and compare supplier quotations.',
  },
  // ── 7 · Make it happen ───────────────────────────────────────────────────
  {
    route: `${P}/adoption`,
    target: '[data-tour="procurement"]',
    stage: '7 · Adoption',
    title: 'Choose a solar supplier',
    body: 'Solar procurement takes you through four steps: shortlist suppliers (Browse solar suppliers shows local companies and their past projects), send them scoped requests for quotation (RFQs), compare the quotations you get back, then confirm how you will pay.',
  },
  {
    route: `${P}/adoption`,
    target: '[data-tour="adoption-roadmap"]',
    stage: '7 · Adoption',
    title: 'From decision to installation',
    body: 'The roadmap tracks each stage: internal review, landlord consent, quotations, funding, installation and commissioning. The Next action card on the right tells you what to do now — open a milestone to record it.',
  },
  {
    route: `${P}/monitor`,
    target: '[data-tour="monitor"]',
    stage: '8 · Energy Monitor',
    title: 'After installation',
    body: 'Once the system is commissioned, compare its real generation with what the weather says it should produce, and review any problems it flags. This project isn’t installed yet — Open installed system shows an example.',
  },
  {
    route: `${P}/reports`,
    target: '[data-tour="report"]',
    stage: '9 · Reports',
    title: 'Share the results',
    body: 'Pick a report for your board, a lender or the landlord, choose a version and export it. Every report keeps its version so everyone sees the same numbers.',
  },
  // ── Help ─────────────────────────────────────────────────────────────────
  {
    route: `${P}/reports`,
    target: '[data-tour="help-menu"]',
    stage: 'You’re ready',
    title: 'Help is always here',
    body: 'Restart this tour any time from Help → Guided tour. The sidebar takes you to each step of the journey, Copilot (bottom right) answers questions about your project, and the account menu shows data freshness and resets the demo.',
  },
];

export function GuidedTour() {
  const t = useT();
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const active = useSession((s) => s.tourActive);
  const seen = useSession((s) => s.tourSeen);
  const role = useSession((s) => s.role);
  const start = useSession((s) => s.startTour);
  const stepIdx = useSession((s) => s.tourStep);
  const setStep = useSession((s) => s.setTourStep);
  const end = useSession((s) => s.endTour);
  const setActiveProject = useProjects((s) => s.setActive);
  const [rect, setRect] = useState<DOMRect | null>(null);
  const step = TOUR_STEPS[stepIdx];

  // First visit: a factory owner landing on the map gets the tour once.
  useEffect(() => {
    if (!seen && !active && role === 'BUSINESS' && pathname === '/app/explore') start();
  }, [seen, active, role, pathname, start]);

  useEffect(() => {
    if (!active || !step) return;
    const project = step.route.match(/^\/app\/projects\/([^/]+)/)?.[1];
    if (project) setActiveProject(project);
    if (pathname !== step.route) navigate(step.route);
  }, [active, step, pathname, navigate, setActiveProject]);

  useEffect(() => {
    if (!active || !step) return;
    const target = step.target;
    if (!target) {
      setRect(null);
      return;
    }
    let timer = 0;
    let scrolled = false;
    const measure = () => {
      const el = document.querySelector(target);
      const r = el?.getBoundingClientRect();
      // A hidden element measures 0×0: treat it as not visible.
      const visible = r && r.width > 0 && r.height > 0 ? r : null;
      if (visible && !scrolled && el) {
        scrolled = true;
        el.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
      }
      setRect(visible);
      timer = window.setTimeout(measure, 400);
    };
    measure();
    return () => clearTimeout(timer);
  }, [active, step, pathname]);

  if (!active || !step) return null;
  const last = stepIdx === TOUR_STEPS.length - 1;

  return (
    <div style={BRAND_GREEN}>
      {rect && (
        <div
          aria-hidden="true"
          className="pointer-events-none fixed z-[150] rounded-xl ring-4 ring-accent ring-offset-2 ring-offset-transparent transition-all"
          style={{ left: rect.left - 4, top: rect.top - 4, width: rect.width + 8, height: rect.height + 8 }}
        />
      )}
      <div role="dialog" aria-label="Guided tour" className="fixed bottom-5 left-5 z-[160] w-[min(380px,calc(100vw-40px))] rounded-2xl border border-border bg-surface p-4 shadow-[var(--shadow-pop)]">
        <div className="mb-2 flex items-center justify-between">
          <span className="inline-flex items-center gap-1.5 text-xs font-medium text-accent-strong">
            <Compass size={14} /> {t('top.guidedTour')} · {stepIdx + 1}/{TOUR_STEPS.length}
          </span>
          <button type="button" onClick={end} aria-label={t('common.skip')} className="rounded p-1 text-muted hover:bg-surface-sunken">
            <X size={15} />
          </button>
        </div>
        <div className="mb-3 h-1 overflow-hidden rounded-full bg-surface-sunken" aria-hidden="true">
          <div className="h-full rounded-full bg-accent transition-all" style={{ width: `${((stepIdx + 1) / TOUR_STEPS.length) * 100}%` }} />
        </div>
        <p className="text-[11.5px] font-medium uppercase tracking-wide text-subtle">{step.stage}</p>
        <h3 className="text-[15px] font-semibold text-ink">{step.title}</h3>
        <p className="mt-1 text-[13px] text-muted">{step.body}</p>
        {step.target && !rect && <p className="mt-2 text-xs text-warning">This part isn’t visible on this screen size or is still loading — continue with Next.</p>}
        <div className="mt-4 flex items-center justify-between gap-2">
          <div className="flex gap-1">
            <Button size="sm" variant="ghost" onClick={end}>
              {t('common.skip')}
            </Button>
            <Button size="sm" variant="ghost" onClick={() => setStep(0)}>
              Restart
            </Button>
          </div>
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
