/**
 * P03 Energy Studio (Project A first workflow):
 * original factory → select pathway → proposed panels → synchronised 3D +
 * SVG Roof Plan → valid/invalid drag → numeric capacity in whole panels.
 */
import { InfoTip } from '@/components/ui/InfoTip';
import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { useShallow } from 'zustand/react/shallow';
import { useLocation, useOutletContext, useSearchParams } from 'react-router-dom';
import { Box, Check, ChevronDown, ChevronUp, Columns2, Copy, Factory, Grid3X3, House, Info, Map as MapIcon, Maximize, PanelLeftClose, PanelLeftOpen, PanelRightClose, PanelTop, Radio, ReceiptText, RefreshCw, RotateCcw, ScanLine, Settings, ShoppingBag, SunMedium, TriangleAlert, Zap, Redo2, Undo2, Clock, X, MousePointerClick, Save, Trash2, Sun } from 'lucide-react';
import type { ProjectSummary } from '@/contracts/domain';
import type { Factory as FactoryRecord } from '@/domain/enterprise/factories';
import { StudioHeader } from '@/features/enterprise/FactoryStudio';
import { services } from '@/services';
import { useAsync } from '@/hooks/useAsync';
import { useFormat } from '@/i18n';
import { Button, ButtonLink } from '@/components/ui/Button';
import { Menu, MenuItem, MenuLabel } from '@/components/ui/Menu';
import type { MonthlyEnergy } from '@/services/contracts/ServiceAdapter';
import { cn } from '@/components/ui/cn';
import { ErrorState, Skeleton } from '@/components/feedback/States';
import { hasWebGL } from '@/lib/webgl';
import { SimulationBanner } from '@/components/evidence/SimulationBanner';
import { toSceneModel, type SceneModel } from '@/features/gis/buildingModel';
import { capacityKwp, gridPitch, groupRot, panelRect, panelsForCapacity, sameLayout, type PanelLayout } from './layout';
import { useDesigns } from './designs';
import { PanelDock } from './PanelDock';
import { adviceText, bestSpots, checkLayout, reasonText } from './placement';
import { PANEL_DRAG_TYPE, pickRoof } from './pick';
import RoofPlan from './RoofPlan';
import { useStudio, type PathwayKind, type StudioPathway } from './studioStore';
import { BlockersTab, FinanceTab, OwnershipControl, PolicyTab, RoadmapTab, type StudioTab } from './StudioTabs';
import { useCanonicalResults } from './canonicalResults';
import { useSession } from '@/stores/session';
import { TOUR_OPEN_ROOFTOP, TOUR_STEPS } from '@/components/layout/GuidedTour';
import { DeltaBadge, Ring } from './viz';
import type { ScenarioResult } from '@/contracts/domain';
import { AssumptionsPanel, ChangeExplanationPanel, VersionsPanel, effectiveAssumptions } from './StudioPanels';

const StudioTimeline = lazy(() => import('./StudioTimeline'));
import type { CameraView } from './StudioScene';

const StudioScene = lazy(() => import('./StudioScene'));

/** Results panel sections. Switching is view state only: it never touches the scenario, layout or revision (FR-058). */
type ResultsTab = 'production' | 'savings' | Exclude<StudioTab, 'inspector'>;
const MORE_TABS: { value: Exclude<ResultsTab, 'production' | 'savings'>; label: string }[] = [
  { value: 'policy', label: 'Policy' },
  { value: 'finance', label: 'Finance' },
  { value: 'blockers', label: 'Blockers' },
  { value: 'roadmap', label: 'Roadmap' },
  { value: 'assumptions', label: 'Assumptions' },
  { value: 'versions', label: 'Versions' },
];

const KIND: Record<string, PathwayKind> = { 'P-LOAN': 'ROOFTOP_OWNED', 'P-CASH': 'ROOFTOP_OWNED', 'P-PPA': 'ROOFTOP_PPA', 'P-GET': 'PROCUREMENT' };
type ViewMode = 'split' | '3d' | 'plan';

export default function StudioPage({ project: projectProp, factory = null }: { project?: ProjectSummary; factory?: FactoryRecord | null }) {
  const outlet = useOutletContext<ProjectSummary | undefined>();
  const project = projectProp ?? outlet!;
  const location = useLocation();
  const [searchParams] = useSearchParams();
  const revisionEvent = searchParams.get('revisionEvent');
  const additionalKwp = searchParams.get('additionalKwp');
  const baselineSnapshot = searchParams.get('baseline') ?? 'SNAP-C-001';
  const [expansionBannerDismissed, setExpansionBannerDismissed] = useState(false);
  const appliedExpansion = useRef<string | null>(null);
  const financeContext = location.state?.financeContext;
  const financeScenario = financeContext?.projectId === project.id
    && typeof financeContext.scenarioId === 'string' ? financeContext.scenarioId : undefined;
  const appliedNavigation = useRef<string | null>(null);
  const f = useFormat();
  const geo = useAsync((_s) => services.getSiteGeometry(project.siteId), [project.siteId]);
  const paths = useAsync((_s) => services.getPathways(project.id), [project.id]);
  const model = useMemo(() => (geo.data ? toSceneModel(geo.data) : null), [geo.data]);
  const webgl = useMemo(hasWebGL, []);
  // 3D-first: a large viewport by default; Split and Roof Plan are optional.
  const [view, setView] = useState<ViewMode>(webgl ? '3d' : 'plan');
  // On narrow screens the panels start collapsed so the viewport leads.
  const wide = typeof window === 'undefined' || window.matchMedia?.('(min-width: 1024px)').matches !== false;
  const [showPaths, setShowPaths] = useState(wide);
  const [showInspector, setShowInspector] = useState(wide);
  // On a phone the "Why results changed" pill would share the top of the view
  // with the pathways panel or the tour card: hide it there while either shows.
  const [roomy, setRoomy] = useState(() => typeof window === 'undefined' || window.innerWidth >= 520);
  useEffect(() => {
    const onResize = () => setRoomy(window.innerWidth >= 520);
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);
  // Guided tour: open the side panel the current step points at. On narrow
  // screens the panels cover the view, so show only the one that is needed.
  const tourActive = useSession((s) => s.tourActive);
  const tourStep = useSession((s) => s.tourStep);
  useEffect(() => {
    if (!tourActive) return;
    const target = [TOUR_STEPS[tourStep]?.target ?? []].flat().join(' ');
    const left = /studio-(pathways|checks|designs)/.test(target);
    const right = target.includes('studio-results');
    if (left) setShowPaths(true);
    if (right) { setShowTimeline(false); setStagePv(null); setShowInspector(true); }
    if (!wide) {
      if (!left) setShowPaths(false);
      if (!right) setShowInspector(false);
    }
    // Steps about the 3D view: the pathways panel floats over the view, so fold it away.
    if (/studio-(view|dock|selection)/.test(target)) setShowPaths(false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tourActive, tourStep]);
  // Guided tour "Do it for me": select the first rooftop pathway and show After.
  const tourOpenRooftop = useRef<() => void>(() => undefined);
  useEffect(() => {
    const run = () => tourOpenRooftop.current();
    window.addEventListener(TOUR_OPEN_ROOFTOP, run);
    return () => window.removeEventListener(TOUR_OPEN_ROOFTOP, run);
  }, []);
  const [cam, setCam] = useState<CameraView>('iso');
  const [nonce, setNonce] = useState(0);
  const [showUsable, setShowUsable] = useState(true);
  const [showDims, setShowDims] = useState(true);
  const [showObstacles, setShowObstacles] = useState(true);
  const [showSun, setShowSun] = useState(false);
  const [shellFailed, setShellFailed] = useState(false);
  const [contextLost, setContextLost] = useState(false);
  const [inspectorTab, setInspectorTab] = useState<ResultsTab>('production');
  const moreTab = MORE_TABS.find((m) => m.value === inspectorTab) ?? null;
  const [pathTab, setPathTab] = useState<'site' | 'system'>('system');

  const st = useStudio(useShallow((s) => ({
    projectId: s.projectId,
    pathway: s.pathway,
    layout: s.layout,
    latitude: s.latitude,
    moduleW: s.moduleW,
    revision: s.revision,
    evaluation: s.evaluation,
    tenure: s.tenure,
    overrides: s.overrides,
    assumptionBase: s.assumptionBase,
    explanation: s.explanation,
    rejection: s.rejection,
    advisory: s.advisory,
    placeMode: s.placeMode,
    placeGroup: s.placeGroup,
    past: s.past,
    future: s.future,
    init: s.init,
    selectPathway: s.selectPathway,
    resetDraft: s.resetDraft,
    undo: s.undo,
    redo: s.redo,
    selectShaded: s.selectShaded,
    addWalkways: s.addWalkways,
    setPanelCount: s.setPanelCount,
    clearPanels: s.clearPanels,
    hoverPlace: s.hoverPlace,
    placePanel: s.placePanel,
  })));
  // Monthly energy and bills belong to the evaluated scenario of the current revision only.
  const evDone = st.evaluation.revision === st.revision && (st.evaluation.status === 'fixture' || st.evaluation.status === 'computed');
  const evScenario = evDone ? (st.evaluation.result?.scenarioId ?? null) : null;
  const monthlyQ = useAsync((_s) => (evScenario ? services.getMonthlyEnergy(evScenario) : Promise.resolve<MonthlyEnergy[]>([])), [evScenario]);
  // FR-054: before/after shares the same canvas, so the camera is preserved.
  const [showBefore, setShowBefore] = useState(false);
  const [stagePv, setStagePv] = useState<boolean | null>(null);
  const [showTimeline, setShowTimeline] = useState(false);
  // Floating "Why results changed" card: open by default; collapse or close it, reopen from the pill.
  // Phones and tablets show the change explanation as a pill so it does not cover the roof.
  const [insightOpen, setInsightOpen] = useState(() => typeof window === 'undefined' || window.innerWidth >= 1024);
  const [insightCollapsed, setInsightCollapsed] = useState(false);
  const resultsOpen = showInspector && !showTimeline;
  // Closing the timeline brings the results panel straight back; the stage view resets with it.
  const openResults = () => { setShowTimeline(false); setStagePv(null); setShowInspector(true); };
  const onStagePv = useCallback((v: boolean | null) => setStagePv(v), []);
  const hideProposed = showBefore || stagePv === false;
  // Hidden panels cannot be edited: leave place mode and drop the (invisible) selection.
  const hiddenRef = useRef(hideProposed);
  hiddenRef.current = hideProposed;
  useEffect(() => {
    if (!hideProposed) return;
    const s = useStudio.getState();
    if (s.placeMode) s.setPlaceMode(false);
    if (s.selection.length) s.setSelection([]);
  }, [hideProposed]);

  // Undo / redo shortcuts (FR-053); ignored while typing in a field.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement | null;
      if (el && (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || el.tagName === 'SELECT' || el.isContentEditable)) return;
      const s = useStudio.getState();
      if (!(e.ctrlKey || e.metaKey)) {
        // Proposed panels are hidden in Before / stage view: nothing to act on.
        if (hiddenRef.current) return;
        // Panel shortcuts: Delete removes, R rotates, arrows nudge, Esc stops placing / clears the selection.
        if (e.key === 'Escape') { if (s.placeMode) s.setPlaceMode(false); else s.setSelection([]); return; }
        if (!s.selection.length) return;
        if (e.key === 'Delete' || e.key === 'Backspace') { e.preventDefault(); s.removeSelected(); return; }
        if (e.key.toLowerCase() === 'r') { e.preventDefault(); s.rotateSelected(); return; }
        const m = s.model;
        if (!m) return;
        // One grid step for the orientation of what is selected (landscape modules sit on a wider grid).
        const [px, pz] = s.gridSnap ? gridPitch(m, groupRot((s.layout?.panels ?? []).filter((p) => s.selection.includes(p.id)))) : [0.05, 0.05];
        const step: Record<string, [number, number]> = { ArrowLeft: [-px, 0], ArrowRight: [px, 0], ArrowUp: [0, -pz], ArrowDown: [0, pz] };
        const v = step[e.key];
        if (v) { e.preventDefault(); s.nudgeSelected(v[0], v[1]); }
        return;
      }
      const k = e.key.toLowerCase();
      if (k === 'z' && !e.shiftKey) { e.preventDefault(); useStudio.getState().undo(); }
      else if (k === 'y' || (k === 'z' && e.shiftKey)) { e.preventDefault(); useStudio.getState().redo(); }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);
  useEffect(() => {
    if (model && geo.data) st.init(project.id, model, geo.data.moduleW, geo.data.resource?.latitude);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [model, project.id]);

  const pathways: StudioPathway[] = useMemo(
    () =>
      (paths.data ?? []).map((p) => ({
        id: p.id,
        label: p.label,
        kind: KIND[p.id] ?? 'ROOFTOP_OWNED',
        canonicalPanels: KIND[p.id] === 'PROCUREMENT' ? 0 : (geo.data?.proposedPanelCount ?? 0),
      })),
    [paths.data, geo.data],
  );
  const canonical = useCanonicalResults(project.id, pathways.map((p) => p.id));
  tourOpenRooftop.current = () => {
    const rooftop = pathways.find((p) => p.kind === 'ROOFTOP_OWNED' || p.kind === 'ROOFTOP_PPA');
    const isRooftop = st.pathway?.kind === 'ROOFTOP_OWNED' || st.pathway?.kind === 'ROOFTOP_PPA';
    if (rooftop && !isRooftop) st.selectPathway(rooftop);
    setShowBefore(false);
    setStagePv(null);
  };

  // Finance shortcuts open the matching pathway through the existing Studio action.
  // The immutable source revision/snapshot stays in route state; Studio keeps its
  // own draft revision and evaluation lifecycle.
  useEffect(() => {
    if (!financeScenario || st.projectId !== project.id || !model
      || paths.status !== 'success' || appliedNavigation.current === location.key) return;
    const pathway = pathways.find((p) => p.id === financeScenario);
    if (!pathway && financeScenario !== 'P-BASE') return;
    appliedNavigation.current = location.key;
    st.selectPathway(pathway ?? null);
  }, [financeScenario, location.key, model, paths.status, pathways, project.id, st.projectId, st.selectPathway]);

  // FR-089: Open an unsaved incremental expansion draft from Monitor / Copilot without mutating installed baseline.
  useEffect(() => {
    const addKwpNum = Number(additionalKwp);
    if (!revisionEvent || !Number.isFinite(addKwpNum) || addKwpNum <= 0) return;
    if (st.projectId !== project.id || !model || paths.status !== 'success') return;
    if (appliedExpansion.current === location.key) return;
    const rooftop = (st.pathway && (st.pathway.kind === 'ROOFTOP_OWNED' || st.pathway.kind === 'ROOFTOP_PPA'))
      ? st.pathway
      : pathways.find((p) => p.id === 'P-LOAN') ?? pathways.find((p) => p.kind === 'ROOFTOP_OWNED' || p.kind === 'ROOFTOP_PPA');
    if (!rooftop) return;
    appliedExpansion.current = location.key;
    if (st.pathway?.id !== rooftop.id) {
      st.selectPathway(rooftop);
    }
    const basePanels = rooftop.canonicalPanels;
    const extraPanels = Math.max(1, Math.round((addKwpNum * 1000) / st.moduleW));
    st.setPanelCount(basePanels + extraPanels);
  }, [revisionEvent, additionalKwp, location.key, model, paths.status, pathways, project.id, st.projectId, st.pathway, st.moduleW, st.selectPathway, st.setPanelCount]);

  // Free, sunny grid spots left: the most a capacity request can add.
  const freeSpots = useMemo(() => (model && st.layout ? bestSpots(model, st.layout, 100_000, st.latitude).length : 0), [model, st.layout, st.latitude]);
  if (geo.status === 'error') return <ErrorState error={geo.error} onRetry={geo.reload} />;
  if (!model || !geo.data || st.projectId !== project.id) return <Skeleton className="m-3 h-[640px]" />;

  const layout = st.layout;
  const check = layout ? checkLayout(model, layout, st.latitude) : null;
  const panels = layout?.panels.length ?? 0;
  const designKwp = capacityKwp(panels, st.moduleW);
  const ev = st.evaluation;
  const evCurrent = ev.revision === st.revision;
  const res = evCurrent && (ev.status === 'fixture' || ev.status === 'computed') ? ev.result : null;
  const recommended = st.pathway ? (canonical.data?.[st.pathway.id] ?? null) : null;

  const fixtureMonths = res && monthlyQ.data ? monthlyQ.data : [];
  // A computed (edited) layout has an annual result only: spread it over the scenario's monthly yield shape.
  const computed = ev.status === 'computed';
  const fixtureGen = fixtureMonths.reduce((t, m) => t + m.generationKwh, 0);
  const monthly: MonthlyEnergy[] = computed && res
    ? fixtureMonths.map((m) => ({ ...m, generationKwh: fixtureGen > 0 ? Math.round((m.generationKwh / fixtureGen) * (res.annualGenerationKwh.value ?? 0)) : Math.round((res.annualGenerationKwh.value ?? 0) / 12) }))
    : fixtureMonths;
  const sum = (k: keyof MonthlyEnergy) => (monthly.length ? monthly.reduce((t, m) => t + Number(m[k]), 0) : null);
  const annualGen = res ? res.annualGenerationKwh.value : null;
  const annualUse = sum('demandKwh');
  const offsetPct = annualGen != null && annualUse ? (annualGen / annualUse) * 100 : null;
  // Monthly bills exist only for unedited fixture scenarios.
  const baseBill = computed ? null : sum('baselineBillRm');
  const modelBill = computed ? null : sum('modelBillRm');
  const annualSavingsRm = baseBill != null && modelBill != null ? baseBill - modelBill : null;
  const savingsPct = annualSavingsRm != null && baseBill ? (annualSavingsRm / baseBill) * 100 : null;
  const simState: 'updated' | 'running' | 'idle' = res ? 'updated' : !evCurrent || ev.status === 'pending' ? 'running' : 'idle';
  const chartEmpty = res ? (monthlyQ.status === 'loading' ? 'Loading monthly data…' : monthly.length ? null : 'No monthly data for this scenario.') : statusSub(ev.status, evCurrent);
  const billChartEmpty = chartEmpty ?? (computed ? 'Monthly bills are modelled for unedited scenarios only. Annual cash flow below reflects this layout.' : null);
  const evaluationText =
    !evCurrent || ev.status === 'pending'
      ? `Recalculating revision ${st.revision}…`
      : ev.status === 'fixture'
        ? `Canonical fixture result for ${ev.result?.scenarioId}, revision ${ev.revision}. Matches the unedited scenario only.`
        : ev.status === 'computed'
          ? `Computed from the current panel layout and scenario inputs, revision ${ev.revision}. Monthly production follows the scenario's monthly yield shape. Policy screening remains preliminary.`
        : ev.status === 'unsupported'
          ? `Unsupported / awaiting evaluation (revision ${ev.revision}). ${ev.note}`
          : ev.status === 'error'
            ? `Failed: ${ev.note}`
            : 'Not evaluated.';
  const assumptionsNow = effectiveAssumptions(st.assumptionBase, st.overrides);
  const capex = assumptionsNow.capexRmPerKwp ?? null;
  const specYield = assumptionsNow.specificYield ?? null;
  return (
    <div className="solar-studio flex h-full min-h-0 flex-col overflow-hidden">
      <StudioHeader factory={factory} fallbackName={project.name} />
      <div data-tour="studio-toolbar" className="solar-studio-toolbar flex shrink-0 items-center gap-1 border-b border-border px-4">
        <PanelToggle open={showPaths} onClick={() => setShowPaths((v) => !v)} label="Pathways" controls="studio-pathways" side="left" />
        <span className="mx-0.5 h-5 w-px bg-border" />
        <Seg active={view === '3d'} onClick={() => setView('3d')} disabled={!webgl} icon={<Box size={14} />} label="3D" />
        <Seg active={view === 'split'} onClick={() => setView('split')} disabled={!webgl} icon={<Columns2 size={14} />} label="Split" />
        <Seg active={view === 'plan'} onClick={() => setView('plan')} icon={<MapIcon size={14} />} label="Roof Plan" />
        {view !== 'plan' && (
          <>
            <span className="mx-0.5 h-5 w-px bg-border" />
            {(
              [
                ['iso', 'Fit building', <Maximize size={14} key="i" />],
                ['top', 'Top', <PanelTop size={14} key="t" />],
                ['front', 'Front', <ScanLine size={14} key="f" />],
              ] as const
            ).map(([k, label, icon]) => (
              <Seg key={k} active={cam === k} onClick={() => (setCam(k), setNonce((n) => n + 1))} icon={icon} label={label} />
            ))}
          </>
        )}
        <span className="mx-0.5 h-5 w-px bg-border" />
        <Seg active={showBefore} onClick={() => setShowBefore(true)} disabled={!st.pathway} icon={<Factory size={14} />} label="Before" showLabel />
        <Seg active={!showBefore} onClick={() => setShowBefore(false)} icon={<SunMedium size={14} />} label="After" showLabel tour="studio-after" />
        <span className="flex-1" />
        <button type="button" className="solar-icon-button" aria-label="Undo" title="Undo (Ctrl+Z)" onClick={st.undo} disabled={st.past.length === 0}><Undo2 size={16} /></button>
        <button type="button" className="solar-icon-button" aria-label="Redo" title="Redo (Ctrl+Y)" onClick={st.redo} disabled={st.future.length === 0}><Redo2 size={16} /></button>
        <span className={cn('solar-sim-status', simState === 'updated' && 'is-updated')} role="status">
          {simState === 'updated' ? <Check size={15} /> : simState === 'running' ? <RefreshCw size={15} className="animate-spin" /> : <RefreshCw size={15} />}
          {simState === 'updated' ? 'Simulation updated' : simState === 'running' ? 'Simulating…' : 'Awaiting simulation'}
        </span>
        <button
          type="button"
          className="solar-toolbar-results"
          aria-label={resultsOpen ? 'Hide results panel' : 'Show results panel'}
          aria-expanded={resultsOpen}
          aria-controls="studio-inspector"
          onClick={() => (showTimeline ? openResults() : setShowInspector((v) => !v))}
        >
          <span><small>Size</small><strong>{f.number(designKwp, 2)}<em>kW</em></strong></span>
          <span><small>Production</small><strong>{offsetPct == null ? '—' : <>{Math.round(offsetPct)}<em>%</em></>}</strong></span>
          <span><small>Savings</small><strong>{savingsPct == null ? '—' : <>{Math.round(savingsPct)}<em>%</em></>}</strong></span>
          <ChevronUp size={16} className={cn('solar-results-caret', !resultsOpen && 'rotate-180')} aria-hidden="true" />
        </button>
        <button
          type="button"
          className="solar-icon-button solar-toolbar-timeline"
          aria-label={showTimeline ? 'Close timeline' : 'Open timeline'}
          title="Timeline: daily energy flow, lifecycle, planned stages"
          aria-pressed={showTimeline}
          aria-controls="studio-timeline"
          onClick={() => (showTimeline ? openResults() : setShowTimeline(true))}
        >
          <Clock size={18} aria-hidden="true" />
        </button>
        <Menu label="Design settings" align="end" triggerClassName="solar-icon-button solar-toolbar-gear" trigger={<Settings size={18} aria-hidden="true" />}>
          {(close) => (
            <>
              <MenuLabel>{st.pathway ? `Draft · ${st.pathway.id}` : 'Original factory'} · revision {st.revision}</MenuLabel>
              <MenuItem icon={<RotateCcw size={15} />} hint={st.pathway ? 'Back to the pathway’s original layout' : 'Select a pathway first'} onSelect={() => { close(); if (st.pathway) st.resetDraft(); }}>
                Reset draft
              </MenuItem>
            </>
          )}
        </Menu>
      </div>

      {revisionEvent && !expansionBannerDismissed && (
        <SimulationBanner
          kind="conditional"
          className="shrink-0"
          action={
            <div className="flex shrink-0 items-center gap-1.5">
              <ButtonLink
                size="sm"
                variant="secondary"
                to={`/app/projects/${revisionEvent.startsWith('REV-C') ? 'PROJ-C' : project.id}/monitor/review/${encodeURIComponent(revisionEvent)}`}
              >
                Return to Revision Review
              </ButtonLink>
              <button
                type="button"
                onClick={() => setExpansionBannerDismissed(true)}
                aria-label="Dismiss expansion banner"
                className="grid h-7 w-7 place-items-center rounded-md text-info hover:bg-info/10"
              >
                <X size={14} />
              </button>
            </div>
          }
        >
          <span className="inline-flex items-center gap-1.5">
            <strong>
              Expansion draft{additionalKwp ? ` · +${additionalKwp} kWp` : ''}
            </strong>
            <InfoTip className="text-current opacity-70">
          Loaded into an unsaved draft linked to monitoring diagnosis event {revisionEvent}. Baseline <strong>{baselineSnapshot}</strong> and installed{' '}
          <strong>{Math.round(((st.pathway?.canonicalPanels ?? 400) * st.moduleW) / 1000)} kWp</strong> remain unchanged until human approval and commissioning evidence are recorded.
            </InfoTip>
          </span>
        </SimulationBanner>
      )}
      {evCurrent && ev.status === 'unsupported' && (
        <SimulationBanner kind="warning" className="shrink-0" title="Awaiting evaluation">
          This draft (revision {st.revision}) has no supported typed evaluation. Earlier results are not shown as if they were recalculated.
        </SimulationBanner>
      )}
      {st.tenure !== 'RECORDED' && (
        <SimulationBanner kind="warning" className="shrink-0" title={`Ownership what-if: ${st.tenure === 'RENTED_NO_CONSENT' ? 'rented, no owner consent' : 'rented, simulated consent'}`}>
          {layout ? 'The proposed array is shown as conditional. ' : ''}This changes the evaluation only; the saved draft and the actual consent record are unchanged.
        </SimulationBanner>
      )}
      {evCurrent && ev.status === 'error' && <SimulationBanner kind="warning" className="shrink-0" title="Evaluation failed">{ev.note}. The draft is kept; approval stays unavailable.</SimulationBanner>}

      <div className="solar-studio-body relative flex min-h-0 flex-1">
        {/* Pathways (collapsible) */}
        {showPaths && (
          <aside id="studio-pathways" data-tour="studio-pathways" aria-label="Pathways" className="solar-pathways flex shrink-0 flex-col overflow-y-auto bg-surface">
            <div className="flex items-center justify-between">
              <span className="solar-tool-emblem" aria-hidden="true">{pathTab === 'site' ? <House size={23} /> : <Grid3X3 size={23} />}</span>
              <div className="solar-panel-tabs" role="tablist" aria-label="Studio tools">
                <button type="button" role="tab" data-tour="tab-site" aria-selected={pathTab === 'site'} onClick={() => setPathTab('site')}>Site</button>
                <button type="button" role="tab" data-tour="tab-system" aria-selected={pathTab === 'system'} onClick={() => setPathTab('system')}>System</button>
              </div>
              <button type="button" aria-label="Hide pathways panel" onClick={() => setShowPaths(false)} className="grid h-7 w-7 place-items-center rounded-md text-muted hover:bg-surface-sunken">
                <PanelLeftClose size={15} />
              </button>
            </div>
            {pathTab === 'site' && <div className="space-y-5 p-4 text-[12px]">
              <div><span className="block text-muted">Factory dimensions</span><span>{model.width} × {model.depth} × {model.height} m</span></div>
              <Toggle on={showUsable} onClick={() => setShowUsable((v) => !v)} label="Usable zone" />
              <Toggle on={showDims} onClick={() => setShowDims((v) => !v)} label="Dimensions" />
              <Toggle on={showObstacles} onClick={() => setShowObstacles((v) => !v)} label="Obstacles" />
              <Toggle on={showSun} onClick={() => setShowSun((v) => !v)} label="Sun access" />
            </div>}
            {pathTab === 'system' && <>
            <PathCard active={!st.pathway} icon={<Factory size={16} />} title="Original baseline" body="Existing factory, no proposed assets." onClick={() => st.selectPathway(null)} result={canonical.data?.['P-BASE'] ?? null} baseline />
            {paths.status === 'loading' && <Skeleton className="h-24" />}
            {pathways.map((p, i) => (
              <PathCard
                key={p.id}
                active={st.pathway?.id === p.id}
                icon={p.kind === 'PROCUREMENT' ? <ShoppingBag size={16} /> : <SunMedium size={16} />}
                title={`Top ${i + 1} · ${p.id}`}
                body={p.label}
                tag={p.kind === 'ROOFTOP_PPA' ? 'Rooftop PV · provider-owned (PPA)' : p.kind === 'PROCUREMENT' ? 'Contract only · no panels' : 'Rooftop PV · owned'}
                onClick={() => st.selectPathway(p)}
                tour={p.id === pathways.find((x) => x.kind === 'ROOFTOP_OWNED' || x.kind === 'ROOFTOP_PPA')?.id ? 'studio-pathway-rooftop' : undefined}
                result={canonical.data?.[p.id] ?? null}
                loading={canonical.status === 'loading'}
              />
            ))}
            {st.pathway?.kind === 'PROCUREMENT' && (
              <p className="flex items-center gap-1 px-4 py-3 text-[12px] text-muted">
                Contract only, no panels
                <InfoTip size={12}>{st.pathway.id} is a contractual green-electricity route: certificates and a supply contract, with no physical change to the factory.</InfoTip>
              </p>
            )}
            {layout && check && (
              <section aria-label="Panels" className="solar-panels-section border-t border-border px-4 py-3">
                <div className="flex items-center gap-2 text-[13px] font-semibold text-ink"><Grid3X3 size={16} /> Solar panels</div>
                <div className="solar-summary" aria-label="Layout summary">
                  <div><b>{f.number(panels)}</b><span>modules</span></div>
                  <div><b>{f.number(designKwp, 1)}</b><span>kWp</span></div>
                  <div data-tone={check.meanAccess === null ? undefined : check.meanAccess < 0.9 ? 'warn' : 'ok'}><b>{check.meanAccess === null ? '–' : `${Math.round(check.meanAccess * 100)}%`}</b><span>sun access</span></div>
                </div>

                <p className="solar-side-tip"><MousePointerClick size={14} aria-hidden="true" /> Add and move panels with the tools on the view (bottom-right).</p>

                <Step title="Is the layout OK?" tour="studio-checks">
                  <ul className="solar-checks" aria-label="Placement checks">
                    <CheckItem ok={check.valid} label={check.valid ? 'On usable roof, clear of plant and each other' : `${check.invalidPanels.size} module${check.invalidPanels.size === 1 ? '' : 's'} blocked`}>
                      {(['OFF_ROOF', 'OBSTACLE', 'OVERLAP'] as const).filter((k) => check.counts[k]).map((k) => <li key={k}>{check.counts[k]} × {reasonText(model, k)}</li>)}
                    </CheckItem>
                    <CheckItem ok={check.shadedPanels.size === 0} warn label={check.shadedPanels.size ? `${check.shadedPanels.size} module${check.shadedPanels.size === 1 ? '' : 's'} shaded` : 'Every module gets full sun'}>
                      {check.counts.HEAVY_SHADE > 0 && <li>{check.counts.HEAVY_SHADE} × {adviceText('HEAVY_SHADE')}</li>}
                      {check.counts.SHADED > 0 && <li>{check.counts.SHADED} × {adviceText('SHADED')}</li>}
                      {check.shadedPanels.size > 0 && <li><button type="button" className="solar-link" onClick={() => st.selectShaded()}>Select them</button> · <button type="button" className="solar-link" onClick={() => setShowSun(true)}>Show sun map</button></li>}
                    </CheckItem>
                    <CheckItem ok={check.oversizeBlocks.length === 0} warn label={check.oversizeBlocks.length ? `${check.oversizeBlocks.length} block${check.oversizeBlocks.length === 1 ? ' needs' : 's need'} a walkway` : 'Walkways: every block reachable'}>
                      {check.oversizeBlocks.length > 0 && <li>{adviceText('NEEDS_WALKWAY')} The dashed outline shows the block.</li>}
                      {check.oversizeBlocks.length > 0 && <li><button type="button" className="solar-link" onClick={() => st.addWalkways()}>Open walkways for me</button> (removes the modules in the way)</li>}
                    </CheckItem>
                  </ul>
                </Step>

                <Step title="My designs" hint="Click a design to put it back on the roof." tour="studio-designs">
                  <DesignsCard projectId={project.id} model={model} />
                </Step>

                <details className="solar-more">
                  <summary>Capacity, cost and details</summary>
                  <CapacityEditor
                    key={`${st.revision}-${panels}`}
                    panels={panels}
                    moduleW={st.moduleW}
                    maxPanels={panels + freeSpots}
                    onApply={(n) => st.setPanelCount(n)}
                  />
                  <dl className="mt-1 divide-y divide-border text-[12px]">
                    <Row k="Object" v={`PV-ARRAY-A1 · ${st.pathway?.kind === 'ROOFTOP_PPA' ? 'provider-owned' : 'proposed'}`} />
                    {st.tenure !== 'RECORDED' && <Row k="Installation status" v="Conditional · owner consent" good={false} />}
                    <Row k="Module" v={`${st.moduleW} W · ${model.panelW.toFixed(2)} × ${model.panelL.toFixed(2)} m (ASSUME-01)`} />
                    <Row k="Tilt / azimuth" v="~10° / facing south (illustrative)" />
                    <Row k="Cost estimate" v={capex ? `${f.rm(designKwp * capex, 0)} (${f.number(capex)} RM/kWp)` : 'Unknown'} />
                    <Row k="Est. yield (year 1)" v={specYield ? `${f.kwh(designKwp * specYield)} (${f.number(specYield)} kWh/kWp)` : 'Unknown'} />
                    {specYield && check.meanAccess !== null && check.meanAccess < 0.995 && (
                      <Row k="After modelled shade" v={`≈ ${f.kwh(designKwp * specYield * check.meanAccess)} (geometric, not in results)`} />
                    )}
                    <Row k="Source" v="Studio layout on GEOM-A · ASSUME-01" />
                  </dl>
                  {panels > 0 && <button type="button" className="solar-link mt-2 text-[12px]" onClick={() => st.clearPanels()}>Remove all panels</button>}
                </details>
              </section>
            )}
            </>}
          </aside>
        )}

        {/* Viewport: 3D by default; Split and Roof Plan are optional */}
        <section
          aria-label="Site views"
          data-tour="studio-view"
          className="solar-studio-viewport relative flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden bg-surface"
          onDragOver={(e) => {
            if (!e.dataTransfer.types.includes(PANEL_DRAG_TYPE)) return;
            e.preventDefault();
            e.dataTransfer.dropEffect = 'copy';
            const p = pickRoof(e.clientX, e.clientY);
            st.hoverPlace(p ? p.x : null, p?.z);
          }}
          onDragLeave={(e) => { if (!e.currentTarget.contains(e.relatedTarget as Node | null)) st.hoverPlace(null); }}
          onDrop={(e) => {
            if (!e.dataTransfer.types.includes(PANEL_DRAG_TYPE)) return;
            e.preventDefault();
            const p = pickRoof(e.clientX, e.clientY);
            st.hoverPlace(null);
            if (p) st.placePanel(p.x, p.z);
          }}
        >
          {st.pathway && st.explanation && (insightOpen && !tourActive ? (
            <aside className="solar-insight" aria-label="Why results changed">
              <header>
                <button type="button" className="solar-insight-title" aria-expanded={!insightCollapsed} onClick={() => setInsightCollapsed((v) => !v)}>
                  Why results changed <span>rev {st.explanation.revision}</span>
                  <ChevronDown size={14} className={cn('transition-transform', !insightCollapsed && 'rotate-180')} aria-hidden="true" />
                </button>
                <button type="button" aria-label="Close why results changed" onClick={() => setInsightOpen(false)}><X size={15} /></button>
              </header>
              {!insightCollapsed && (
                <div className="solar-insight-body">
                  <ChangeExplanationPanel />
                  <OwnershipControl />
                </div>
              )}
            </aside>
          ) : !st.placeMode && (roomy || (!showPaths && !tourActive)) && (
            <button type="button" className="solar-insight-pill" onClick={() => setInsightOpen(true)}>
              <Info size={14} aria-hidden="true" /> Why results changed
            </button>
          ))}
          {(!webgl || contextLost) && <SimulationBanner kind="offline" className="m-2" title="3D unavailable, showing Roof Plan">{contextLost ? '3D WebGL context was lost. Switching to the Roof Plan preserves the same geometry and editing.' : '3D needs WebGL, which is unavailable here. The Roof Plan offers the same editing.'}</SimulationBanner>}
          {shellFailed && <SimulationBanner kind="offline" className="m-2" title="Simple building shown">The Hi3D building model could not load; a simple block is shown. Geometry and editing are unaffected.</SimulationBanner>}
          <div className={cn('grid min-h-0 flex-1', view === 'split' ? 'grid-rows-2 xl:grid-cols-2 xl:grid-rows-1' : 'grid-cols-1')}>
            {view !== 'plan' && webgl && !contextLost && (
              <div className="relative min-h-[300px]">
                <Suspense fallback={<Skeleton className="absolute inset-4" />}>
                  <StudioScene
                    model={model}
                    view={cam}
                    nonce={nonce}
                    showUsable={showUsable}
                    showObstacles={showObstacles}
                    showDims={showDims}
                    showSun={showSun}
                    onShellError={() => setShellFailed(true)}
                    onContextLost={() => {
                      setContextLost(true);
                      setView('plan');
                    }}
                    hideProposed={hideProposed}
                  />
                </Suspense>
              </div>
            )}
            {view !== '3d' && (
              <div className={cn('relative min-h-[300px]', view === 'split' && 'border-t border-border xl:border-l xl:border-t-0')}>
                <RoofPlan model={model} hideProposed={hideProposed} showSun={showSun} />
              </div>
            )}
          </div>
          {hideProposed && st.pathway && (
            <div className="border-t border-border bg-surface-sunken px-3 py-1.5 text-[12px] text-muted" role="status">
              {showBefore ? `Before: the original factory (revision ${st.revision} baseline view). Same camera; switch to After to see the ${st.pathway.id} draft.` : 'Stage view: the proposed PV is not yet installed at this point of the roadmap timeline.'}
            </div>
          )}
          {!hideProposed && st.layout && <PanelDock model={model} projectId={project.id} freeSpots={freeSpots} capex={capex} specYield={specYield} />}
          {st.placeMode && (
            <div className="solar-place-hint" role="status" data-tour="studio-place-hint">
              <MousePointerClick size={14} aria-hidden="true" /> Click the roof to place {st.placeGroup.cols * st.placeGroup.rows === 1 ? 'a module' : `a ${st.placeGroup.cols} × ${st.placeGroup.rows} table`} <span className="solar-legend"><i data-tone="ok" /> good <i data-tone="warn" /> shaded <i data-tone="bad" /> not allowed</span> · Esc to stop
            </div>
          )}
          {(st.rejection || st.advisory) && (
            <div role={st.rejection ? 'alert' : 'status'} className="solar-toast" data-tone={st.rejection ? 'bad' : 'warn'} data-below={st.placeMode || undefined}>
              {st.rejection ? <TriangleAlert size={15} className="mt-0.5 shrink-0" aria-hidden="true" /> : <Sun size={15} className="mt-0.5 shrink-0" aria-hidden="true" />}
              <span>{st.rejection ?? st.advisory}</span>
              <button type="button" aria-label="Dismiss" onClick={() => useStudio.setState({ rejection: null, advisory: null })}><X size={14} /></button>
            </div>
          )}
        </section>

        {/* Results panel (collapsible): Production / Bill savings */}
        {showTimeline && (
          <aside id="studio-timeline" aria-label="Timeline" className="solar-inspector solar-results-panel solar-timeline-panel shrink-0 overflow-y-auto bg-surface">
            <div className="solar-results-tabs">
              <h2 className="flex items-center gap-2 text-[15px] font-semibold text-ink"><Clock size={16} aria-hidden="true" />Timeline</h2>
              <button type="button" aria-label="Close timeline" onClick={openResults} className="grid h-7 w-7 place-items-center rounded-md text-muted hover:bg-surface-sunken">
                <X size={16} />
              </button>
            </div>
            <div className="solar-timeline-body">
              <Suspense fallback={<Skeleton className="h-40" />}>
                <StudioTimeline future={project.mode === 'FUTURE'} onStagePv={onStagePv} />
              </Suspense>
            </div>
          </aside>
        )}
        {resultsOpen && (
          <aside id="studio-inspector" data-tour="studio-results" aria-label="Results" className="solar-inspector solar-results-panel shrink-0 overflow-y-auto bg-surface">
            <div className="solar-results-tabs">
              <div role="tablist" aria-label="Results sections">
                <button type="button" role="tab" data-tour="tab-production" aria-selected={inspectorTab === 'production'} onClick={() => setInspectorTab('production')}><Zap size={16} aria-hidden="true" />Production</button>
                <button type="button" role="tab" data-tour="tab-savings" aria-selected={inspectorTab === 'savings'} onClick={() => setInspectorTab('savings')}><ReceiptText size={16} aria-hidden="true" />Bill savings</button>
              </div>
              <Menu
                label="More results sections"
                align="end"
                width="w-52"
                triggerClassName={cn('solar-results-more', moreTab && 'is-active')}
                trigger={<>{moreTab ? moreTab.label : 'More'}<ChevronDown size={15} aria-hidden="true" /></>}
              >
                {(close) => (
                  <>
                    {MORE_TABS.map((m) => {
                      const count = m.value === 'blockers' ? res?.blockers.length : m.value === 'assumptions' ? Object.keys(st.overrides).length || undefined : undefined;
                      return (
                        <MenuItem key={m.value} hint={count ? String(count) : undefined} onSelect={() => { close(); setInspectorTab(m.value); }}>
                          {m.label}
                        </MenuItem>
                      );
                    })}
                  </>
                )}
              </Menu>
              <button type="button" aria-label="Hide results panel" onClick={() => setShowInspector(false)} className="grid h-7 w-7 place-items-center rounded-md text-muted hover:bg-surface-sunken">
                <PanelRightClose size={15} />
              </button>
            </div>

            {inspectorTab === 'production' ? (
              <div className="solar-results-body">
                <h2>Production</h2>
                <dl className="solar-stat-row">
                  <Stat label="Panels" value={f.number(panels)} />
                  <Stat label="Annual energy" value={annualGen == null ? '—' : f.number(Math.round(annualGen))} unit="kWh"
                    extra={annualGen != null && recommended && <DeltaBadge from={recommended.annualGenerationKwh.value} to={annualGen} format={(v) => `${f.number(Math.round(v))} kWh`} />} />
                  <Stat label="Energy offset" value={offsetPct == null ? '—' : f.number(Math.round(offsetPct))} unit="%" />
                </dl>
                {res && (
                  <div className="solar-viz-row" aria-label="Production at a glance">
                    {panels > 0 && <Ring pct={offsetPct ?? null} size={56} tone="amber" label="Energy offset" sub="offset" />}
                    {panels > 0 && <Ring pct={res.renewableSharePct.value} size={56} tone="green" label="On-site renewable share" sub="on-site" />}
                    {(res.contractualClaimPct?.value ?? 0) > 0 && <Ring pct={res.contractualClaimPct!.value} size={56} tone="violet" label="Contractual claim (conditional)" sub="contract" />}
                    <p>{!st.pathway ? 'Original baseline: no proposed assets.' : panels === 0 ? 'Contract route: no on-site generation. The renewable share is a contractual claim and needs certificate review.' : 'Badges compare with the recommended design for this pathway.'}</p>
                  </div>
                )}
                {res && st.pathway && <ReadinessCard result={res} onOpen={setInspectorTab} />}
                <MonthlyChart
                  title="Monthly production (kWh)"
                  unit="kWh"
                  months={monthly}
                  series={[
                    { key: 'usage', label: 'Energy usage', color: '#ff5a1f', values: monthly.map((m) => m.demandKwh) },
                    { key: 'prod', label: 'Production', color: '#ffc233', values: monthly.map((m) => m.generationKwh) },
                  ]}
                  empty={chartEmpty}
                  format={(v) => f.number(v)}
                />
                <p className="solar-shading-note">
                  <Radio size={15} aria-hidden="true" /> Roof zone and obstacle shading is enabled
                  <Info size={14} className="text-subtle" aria-label="Usable roof zone and obstacles from the site geometry are applied to the layout" />
                </p>
                <Advanced>
                  <dl className="solar-advanced">
                    <div><dt>Design capacity</dt><dd>{f.number(designKwp, 1)} kWp · {f.number(panels)} × {st.moduleW} W</dd></div>
                    <div><dt>Scenario</dt><dd>{res?.scenarioId ?? '—'} · revision {st.revision}</dd></div>
                    <div><dt>Screening</dt><dd>{res ? res.screening.replace(/_/g, ' ') : '—'}</dd></div>
                    {res && (res.contractualClaimPct?.value ?? 0) > 0 && <div><dt>Contractual claim</dt><dd>{f.pct(res.contractualClaimPct!.value, 1)} conditional · certificate review required</dd></div>}
                    <div><dt>Evaluation</dt><dd>{evaluationText}</dd></div>
                  </dl>
                </Advanced>
                <section className="solar-usage">
                  <div className="flex items-center justify-between gap-3">
                    <h2>Energy usage</h2>
                    <ButtonLink to={`/app/projects/${project.id}/assessment`} size="sm" variant="secondary">Edit energy profile</ButtonLink>
                  </div>
                  <dl className="solar-stat-row">
                    <Stat label="Annual energy" value={annualUse == null ? '—' : f.number(Math.round(annualUse))} unit="kWh" />
                  </dl>
                </section>
              </div>
            ) : inspectorTab === 'savings' ? (
              <div className="solar-results-body">
                <h2>Bill savings</h2>
                <dl className="solar-stat-row">
                  <Stat label="Annual savings" value={annualSavingsRm == null ? '—' : f.rm(annualSavingsRm, 0)} />
                  <Stat label="Bill offset" value={savingsPct == null ? '—' : f.number(Math.round(savingsPct))} unit="%" />
                  <Stat label="Upfront" value={res ? f.rm(res.upfrontRm.value, 0) : '—'}
                    extra={res && recommended && <DeltaBadge from={recommended.upfrontRm.value} to={res.upfrontRm.value} goodWhenUp={false} format={(v) => f.rm(v, 0)} />} />
                </dl>
                {res && (
                  <div className="solar-viz-row" aria-label="Savings at a glance">
                    <Ring pct={savingsPct ?? null} size={56} tone="green" label="Bill offset" sub="bill cut" />
                    <div className="min-w-0 flex-1 text-[12px]">
                      <div className="flex flex-wrap justify-between gap-2"><span className="text-muted">Net cash flow / yr</span><DeltaBadge from={recommended?.annualNetRm.value ?? null} to={res.annualNetRm.value} format={(v) => f.rm(v, 0)} /></div>
                      <p className="mt-1 text-subtle">{res.paybackYears.value != null ? `Pays back in ${f.number(res.paybackYears.value, 1)} years.` : 'No simple payback in the horizon.'}</p>
                    </div>
                  </div>
                )}
                <MonthlyChart
                  title="Monthly bill (RM)"
                  unit="RM"
                  months={monthly}
                  series={[
                    { key: 'before', label: 'Without solar', color: '#ff5a1f', values: monthly.map((m) => m.baselineBillRm) },
                    { key: 'after', label: 'With solar', color: '#ffc233', values: monthly.map((m) => m.modelBillRm) },
                  ]}
                  empty={billChartEmpty}
                  format={(v) => f.number(v)}
                />
                <dl className="solar-advanced">
                  <div><dt>Annual net cash flow</dt><dd>{res ? f.rm(res.annualNetRm.value, 0) : '—'}</dd></div>
                  <div><dt>Payback</dt><dd>{res && res.paybackYears.value != null ? `${f.number(res.paybackYears.value, 1)} years` : '—'}</dd></div>
                  <div><dt>NPV</dt><dd>{res ? f.rm(res.npvRm.value, 0) : '—'}</dd></div>
                  <div><dt>Evaluation</dt><dd>{evaluationText}</dd></div>
                </dl>
              </div>
            ) : (
              <div className="solar-results-body solar-results-section" role="tabpanel" aria-label={moreTab?.label}>
                <h2>{moreTab?.label}</h2>
                {inspectorTab === 'policy' && <PolicyTab projectId={project.id} />}
                {inspectorTab === 'finance' && <FinanceTab projectId={project.id} pathway={st.pathway} />}
                {inspectorTab === 'blockers' && <BlockersTab pathways={pathways} />}
                {inspectorTab === 'roadmap' && <RoadmapTab projectId={project.id} />}
                {inspectorTab === 'assumptions' && <AssumptionsPanel />}
                {inspectorTab === 'versions' && <VersionsPanel projectId={project.id} projectName={factory?.name ?? project.name} />}
              </div>
            )}
          </aside>
        )}
      </div>
    </div>
  );
}

function statusSub(s: string, current: boolean) {
  if (!current || s === 'pending') return 'Recalculating…';
  if (s === 'unsupported') return 'Unsupported / awaiting evaluation';
  if (s === 'error') return 'Evaluation failed';
  return 'Not evaluated';
}

function ReadinessCard({ result, onOpen }: { result: ScenarioResult; onOpen: (t: ResultsTab) => void }) {
  const blocking = result.blockers.filter((b) => b.severity === 'BLOCKING').length;
  const review = result.blockers.length - blocking;
  const pass = result.ruleChecks.filter((r) => r.status === 'PASS').length;
  const open = result.ruleChecks.length - pass;
  const items: { tab: ResultsTab; label: string; value: string; tone: string }[] = [
    { tab: 'policy', label: 'Policy rules', value: `${pass} pass · ${open} open`, tone: open ? 'text-warning' : 'text-success' },
    { tab: 'blockers', label: 'Blockers', value: result.blockers.length ? `${blocking} blocking · ${review} review` : 'None', tone: blocking ? 'text-danger' : review ? 'text-warning' : 'text-success' },
    { tab: 'finance', label: 'Finance', value: result.paybackYears.value != null ? `Payback ${result.paybackYears.value.toFixed(1)} yrs` : 'No simple payback', tone: 'text-ink' },
    { tab: 'roadmap', label: 'Roadmap', value: result.readyToCommit ? 'Ready to commit' : 'Not ready to commit', tone: result.readyToCommit ? 'text-success' : 'text-warning' },
  ];
  return (
    <section aria-label="Readiness at a glance" className="solar-readiness">
      <h3>Readiness at a glance</h3>
      <div>
        {items.map((it) => (
          <button key={it.tab} type="button" onClick={() => onOpen(it.tab)}>
            <small>{it.label}</small>
            <strong className={it.tone}>{it.value}</strong>
            <span aria-hidden="true">›</span>
          </button>
        ))}
      </div>
    </section>
  );
}

function Stat({ label, value, unit, extra }: { label: string; value: string; unit?: string; extra?: React.ReactNode }) {
  return (
    <div>
      <dt>{label}</dt>
      <dd>
        {value}
        {unit && value !== '—' && <small>{unit}</small>}
      </dd>
      {extra && <div className="solar-stat-extra">{extra}</div>}
    </div>
  );
}

function Advanced({ children }: { children: React.ReactNode }) {
  const [open, setOpen] = useState(false);
  return (
    <div className="solar-advanced-toggle">
      <button type="button" aria-expanded={open} onClick={() => setOpen((v) => !v)}>
        Advanced <ChevronDown size={15} className={cn('transition-transform', open && 'rotate-180')} aria-hidden="true" />
      </button>
      {open && children}
    </div>
  );
}

interface ChartSeries {
  key: string;
  label: string;
  color: string;
  values: number[];
}

/** Grouped monthly bar chart drawn in SVG, with a copy-as-table action. */
function MonthlyChart({ title, unit, months, series, empty, format }: { title: string; unit: string; months: MonthlyEnergy[]; series: ChartSeries[]; empty: string | null; format: (v: number) => string }) {
  const [copied, setCopied] = useState(false);
  const [box, setBox] = useState<HTMLElement | null>(null);
  const [W, setW] = useState(380);
  useEffect(() => {
    if (!box) return;
    const ro = new ResizeObserver(([e]) => setW(Math.max(260, Math.round(e.contentRect.width))));
    ro.observe(box);
    return () => ro.disconnect();
  }, [box]);
  const H = Math.round(Math.min(300, Math.max(220, W * 0.62)));
  const pad = { l: 40, r: 4, t: 10, b: 22 };
  // The unit is in the title, so ticks stay short: 120k, 1.2M.
  const short = (v: number) => (v >= 1e6 ? `${+(v / 1e6).toFixed(1)}M` : v >= 1e3 ? `${+(v / 1e3).toFixed(1)}k` : String(v));
  const max = Math.max(1, ...series.flatMap((s) => s.values));
  const step = niceStep(max / 8);
  // Leave headroom so the tallest bar never touches the top gridline.
  const top = Math.ceil((max * 1.08) / step) * step;
  const ticks = Array.from({ length: Math.round(top / step) + 1 }, (_, i) => i * step);
  const iw = W - pad.l - pad.r;
  const ih = H - pad.t - pad.b;
  const slot = iw / Math.max(1, months.length);
  const bw = Math.min(14, (slot * 0.72 - 2) / series.length);
  const y = (v: number) => pad.t + ih - (v / top) * ih;
  const copy = async () => {
    const header = ['Month', ...series.map((s) => `${s.label} (${unit})`)].join('\t');
    const body = months.map((m, i) => [m.label, ...series.map((s) => String(s.values[i]))].join('\t'));
    try {
      await navigator.clipboard.writeText([header, ...body].join('\n'));
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1500);
    } catch {
      /* clipboard unavailable */
    }
  };
  return (
    <section ref={setBox} className="solar-chart" aria-label={title}>
      <div className="solar-chart-head">
        <span>
          <Grid3X3 size={16} aria-hidden="true" />
          {title}
        </span>
        <button type="button" aria-label={copied ? 'Copied' : 'Copy monthly data'} title={copied ? 'Copied' : 'Copy data'} disabled={!!empty} onClick={copy}>
          {copied ? <Check size={16} /> : <Copy size={16} />}
        </button>
      </div>
      {empty ? (
        <p className="solar-chart-empty">{empty}</p>
      ) : (
        <>
          <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={`${title}: ${series.map((s) => s.label).join(' and ')} by month`}>
            {ticks.map((t) => (
              <g key={t}>
                <line x1={pad.l} x2={W - pad.r} y1={y(t)} y2={y(t)} stroke="#ececec" />
                <text x={pad.l - 6} y={y(t) + 4} textAnchor="end" fontSize="11" fill="#77777b">
                  <title>{`${format(t)} ${unit}`}</title>
                  {short(t)}
                </text>
              </g>
            ))}
            {months.map((m, i) => (
              <g key={m.month}>
                {series.map((s, j) => {
                  const v = s.values[i];
                  const x = pad.l + slot * i + slot / 2 - (bw * series.length + 2) / 2 + j * (bw + 2);
                  return (
                    <rect key={s.key} x={x} y={y(v)} width={bw} height={Math.max(0, pad.t + ih - y(v))} fill={s.color}>
                      <title>{`${m.label} · ${s.label}: ${format(v)} ${unit}`}</title>
                    </rect>
                  );
                })}
                <text x={pad.l + slot * i + slot / 2} y={H - 6} textAnchor="middle" fontSize="11" fill="#77777b">
                  {slot < 28 ? m.label.slice(0, 1) : m.label}
                </text>
              </g>
            ))}
          </svg>
          <div className="solar-chart-legend">
            {series.map((s) => (
              <span key={s.key}>
                <i style={{ background: s.color }} />
                {s.label}
              </span>
            ))}
          </div>
        </>
      )}
    </section>
  );
}

function niceStep(raw: number) {
  const p = 10 ** Math.floor(Math.log10(Math.max(raw, 1e-9)));
  const n = raw / p;
  return (n <= 1 ? 1 : n <= 2 ? 2 : n <= 5 ? 5 : 10) * p;
}

const SCREEN_PILL: Record<string, { label: string; cls: string }> = {
  ELIGIBLE: { label: 'Eligible', cls: 'bg-success-soft text-success' },
  CONDITIONAL: { label: 'Conditional', cls: 'bg-warning-soft text-warning' },
  INSUFFICIENT_EVIDENCE: { label: 'Needs evidence', cls: 'bg-surface-sunken text-muted' },
  INELIGIBLE: { label: 'Ineligible', cls: 'bg-danger-soft text-danger' },
};

function PathCard({ active, icon, title, body, tag, onClick, result, loading, baseline, tour }: { active: boolean; icon: React.ReactNode; title: string; body: string; tag?: string; onClick: () => void; result?: ScenarioResult | null; loading?: boolean; baseline?: boolean; tour?: string }) {
  const f = useFormat();
  const contractual = !!result?.contractualClaimPct?.value && !result.renewableSharePct.value;
  const share = result ? (contractual ? result.contractualClaimPct!.value : result.renewableSharePct.value) : null;
  const pill = result && !baseline ? SCREEN_PILL[result.screening] : undefined;
  const showViz = !!result || !!loading;
  return (
    <button type="button" aria-pressed={active} data-tour={tour} title={[body, tag].filter(Boolean).join(" · ")} onClick={onClick} className={cn('solar-path-row w-full px-4 py-3 text-left transition-colors', showViz && 'has-viz', active ? 'bg-surface-sunken' : 'hover:bg-surface-sunken')}>
      <div className="flex items-center gap-2 text-[13px] font-semibold text-ink">
        {icon}
        <span className="min-w-0 flex-1 truncate">{title}</span>
      </div>
      {showViz && (
        <div className="solar-path-viz mt-1.5 flex items-center gap-2.5">
          <Ring pct={loading && !result ? null : share} size={40} tone={contractual ? 'violet' : 'green'} label={contractual ? 'Contractual renewable claim' : 'On-site renewable share'} />
          <dl className="min-w-0 flex-1 space-y-0.5 text-[11px] [&>div]:flex [&>div]:justify-between [&>div]:gap-1.5">
            {baseline ? (
              <>
                <div><dt className="text-subtle">Grid import</dt><dd className="font-semibold text-ink">{result ? f.kwh(result.gridImportKwh.value) : '…'}</dd></div>
                <div><dt className="text-subtle">Upfront</dt><dd className="font-semibold text-ink">RM0</dd></div>
              </>
            ) : (
              <>
                <div><dt className="text-subtle">Upfront</dt><dd className="font-semibold text-ink">{result ? f.rm(result.upfrontRm.value, 0) : '…'}</dd></div>
                <div><dt className="text-subtle">Payback</dt><dd className="font-semibold text-ink">{result ? (result.paybackYears.value == null ? 'N/A' : `${f.number(result.paybackYears.value, 1)} yrs`) : '…'}</dd></div>
              </>
            )}
            {pill && <div><dt className="sr-only">Screening</dt><dd><em className={cn('rounded-full px-1.5 py-0.5 text-[10px] font-medium not-italic', pill.cls)}>{pill.label}</em></dd></div>}
          </dl>
        </div>
      )}
      <p className="mt-1 text-[12px] leading-snug text-muted">{body}</p>
      {tag && <span className="mt-1.5 inline-block rounded-full bg-surface-sunken px-2 py-0.5 text-[11px] text-muted">{tag}</span>}
    </button>
  );
}

function Seg({ active, onClick, icon, label, disabled, showLabel, tour }: { active: boolean; onClick: () => void; icon: React.ReactNode; label: string; disabled?: boolean; showLabel?: boolean; tour?: string }) {
  return (
    <button type="button" data-tour={tour} aria-label={label} title={label} aria-pressed={active} disabled={disabled} onClick={onClick} className={cn('solar-icon-button', showLabel && 'has-label', 'inline-flex items-center gap-1 rounded-md px-2 py-1 text-[12px] disabled:opacity-40', active ? 'bg-ink text-white' : 'text-muted hover:bg-surface-sunken')}>
      {icon}
      <span className={showLabel ? undefined : 'sr-only'}>{label}</span>
    </button>
  );
}

function PanelToggle({ open, onClick, label, controls }: { open: boolean; onClick: () => void; label: string; controls: string; side: 'left' }) {
  const Icon = open ? PanelLeftClose : PanelLeftOpen;
  return (
    <button type="button" aria-label={label} title={label} aria-expanded={open} aria-controls={controls} onClick={onClick} className="solar-icon-button inline-flex items-center gap-1 rounded-md px-2 py-1 text-[12px] text-muted hover:bg-surface-sunken hover:text-ink">
      <Icon size={17} aria-hidden="true" />
      <span className="sr-only">{label}</span>
    </button>
  );
}

function Toggle({ on, onClick, label, icon }: { on: boolean; onClick: () => void; label: string; icon?: React.ReactNode }) {
  return (
    <button type="button" aria-label={label} title={label} aria-pressed={on} onClick={onClick} className={cn(!!icon && 'solar-icon-button', 'rounded-md px-2 py-1 text-[12px]', on ? 'bg-accent-soft text-accent-strong' : 'text-muted hover:bg-surface-sunken')}>
      {icon}<span className={icon ? "sr-only" : undefined}>{label}</span>
    </button>
  );
}

function Step({ title, hint, children, tour }: { title: string; hint?: string; children: ReactNode; tour?: string }) {
  return (
    <div className="solar-step" data-tour={tour}>
      <div className="solar-step-head"><b>{title}</b></div>
      {hint && <p className="solar-step-hint">{hint}</p>}
      {children}
    </div>
  );
}

function DesignThumb({ model, layout }: { model: SceneModel; layout: PanelLayout }) {
  const [x0, z0, x1, z1] = model.roofRect;
  return (
    <svg className="solar-design-thumb" viewBox={`${x0 - 1} ${z0 - 1} ${x1 - x0 + 2} ${z1 - z0 + 2}`} aria-hidden="true">
      <rect x={x0 - 1} y={z0 - 1} width={x1 - x0 + 2} height={z1 - z0 + 2} fill="#e9eef2" />
      {model.obstacles.map(([a, b, c, d], i) => <rect key={i} x={a} y={b} width={c - a} height={d - b} fill="#f3b5b5" />)}
      {layout.panels.map((p) => { const [a, b, c, d] = panelRect(model, p); return <rect key={p.id} x={a} y={b} width={c - a} height={d - b} fill="#1f3a68" />; })}
    </svg>
  );
}

function DesignsCard({ projectId, model }: { projectId: string; model: SceneModel }) {
  const f = useFormat();
  const st = useStudio(useShallow((s) => ({
    layout: s.layout,
    latitude: s.latitude,
    moduleW: s.moduleW,
    openLayout: s.openLayout,
  })));
  const all = useDesigns((s) => s.designs);
  const { save, rename, remove } = useDesigns.getState();
  const designs = useMemo(() => all.filter((d) => d.projectId === projectId), [all, projectId]);
  const [name, setName] = useState('');
  const [editing, setEditing] = useState<string | null>(null);
  const [confirmDel, setConfirmDel] = useState<string | null>(null);
  const layout = st.layout;
  const current = useMemo(() => (layout ? designs.find((d) => sameLayout(d.layout, layout)) : undefined), [designs, layout]);
  if (!layout) return null;
  const onSave = () => {
    const c = checkLayout(model, layout, st.latitude);
    save({ projectId, name: name.trim() || `Design ${designs.length + 1}`, layout, kwp: capacityKwp(layout.panels.length, st.moduleW), meanAccess: c.meanAccess });
    setName('');
  };
  return (
    <div className="solar-designs">
      <form className="flex gap-1.5" onSubmit={(e) => { e.preventDefault(); onSave(); }}>
        <input value={name} onChange={(e) => setName(e.target.value)} placeholder={current ? `Saved as "${current.name}"` : `Design ${designs.length + 1}`} aria-label="Design name" className="h-8 min-w-0 flex-1 rounded-md border border-border-strong bg-surface px-2 text-[12px]" />
        <Button type="submit" size="sm" variant={current ? 'secondary' : 'primary'} icon={<Save size={13} />}>{current ? 'Save copy' : 'Save'}</Button>
      </form>
      {!current && designs.length > 0 && <p className="mt-1 text-[11px] text-warning">The roof has unsaved changes.</p>}
      {designs.length === 0 && <p className="mt-1 text-[11px] text-subtle">No saved designs yet</p>}
      <ul className="mt-2 grid gap-1.5">
        {designs.map((d) => {
          const on = d === current;
          return (
            <li key={d.id} className="solar-design" data-current={on || undefined}>
              <button type="button" className="solar-design-open" onClick={() => { if (!on) st.openLayout(d.layout, d.name); }} title={on ? 'This design is on the roof now' : `Put "${d.name}" on the roof (Undo brings back the current one)`}>
                <DesignThumb model={model} layout={d.layout} />
              </button>
              <div className="min-w-0 flex-1">
                {editing === d.id ? (
                  <input autoFocus defaultValue={d.name} aria-label="Rename design" className="h-6 w-full rounded border border-border-strong px-1 text-[12px]"
                    onBlur={(e) => { rename(d.id, e.target.value); setEditing(null); }}
                    onKeyDown={(e) => { if (e.key === 'Enter') (e.target as HTMLInputElement).blur(); if (e.key === 'Escape') setEditing(null); }} />
                ) : (
                  <button type="button" className="solar-design-name" onClick={() => setEditing(d.id)} title="Rename">{d.name}</button>
                )}
                <div className="text-[11px] text-muted">{f.number(d.layout.panels.length)} modules · {f.number(d.kwp, 1)} kWp{d.meanAccess !== null ? ` · ${Math.round(d.meanAccess * 100)}% sun` : ''}</div>
                <div className="text-[11px] text-subtle">{new Date(d.createdAt).toLocaleString(undefined, { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })}</div>
              </div>
              <div className="flex flex-col items-end gap-1">
                {on ? <span className="solar-design-tag">On roof</span> : (
                  <button type="button" className="solar-design-btn" onClick={() => st.openLayout(d.layout, d.name)}>Open</button>
                )}
                {confirmDel === d.id
                  ? <button type="button" className="solar-design-btn" data-tone="bad" onClick={() => { remove(d.id); setConfirmDel(null); }} onBlur={() => setConfirmDel(null)}>Delete?</button>
                  : <button type="button" className="solar-design-btn" aria-label={`Delete ${d.name}`} onClick={() => setConfirmDel(d.id)}><Trash2 size={12} /></button>}
              </div>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

function CheckItem({ ok, warn = false, label, children }: { ok: boolean; warn?: boolean; label: string; children?: ReactNode }) {
  return (
    <li className="solar-check" data-tone={ok ? 'ok' : warn ? 'warn' : 'bad'}>
      <span className="solar-check-head">{ok ? <Check size={13} aria-hidden="true" /> : <TriangleAlert size={13} aria-hidden="true" />} {label}</span>
      {!ok && children && <ul>{children}</ul>}
    </li>
  );
}

function Row({ k, v, good }: { k: string; v: string; good?: boolean }) {
  return (
    <div className="flex justify-between gap-2 py-1.5">
      <dt className="text-muted">{k}</dt>
      <dd className={cn('text-right font-medium', good === false ? 'text-danger' : good ? 'text-success' : 'text-ink')}>{v}</dd>
    </div>
  );
}

function CapacityEditor({ panels, moduleW, maxPanels, onApply }: { panels: number; moduleW: number; maxPanels: number; onApply: (n: number) => void }) {
  const [kwp, setKwp] = useState(String(capacityKwp(panels, moduleW)));
  const req = Number(kwp);
  const r = panelsForCapacity(req, moduleW, maxPanels);
  const changed = r.panels !== panels;
  return (
    <form
      noValidate
      className="space-y-2 rounded-lg border border-border p-3"
      onSubmit={(e) => {
        e.preventDefault();
        if (r.panels > 0 && changed) onApply(r.panels);
      }}
    >
      <label htmlFor="cap-kwp" className="block text-[12px] font-medium text-ink">
        Capacity (kWp, whole panels)
      </label>
      <div className="flex gap-2">
        <input
          id="cap-kwp"
          type="number"
          inputMode="decimal"
          min={0}
          step="any"
          value={kwp}
          onChange={(e) => setKwp(e.target.value)}
          className="h-9 w-full rounded-md border border-border-strong bg-surface px-2 text-sm"
        />
        <Button type="submit" size="sm" variant="primary" disabled={!changed || r.panels === 0}>
          Apply
        </Button>
      </div>
      <p className="text-[11px] text-muted" aria-live="polite">
        {kwp === '' || !Number.isFinite(req)
          ? 'Enter a capacity.'
          : r.panels === 0
            ? 'Below one panel; enter at least ' + moduleW / 1000 + ' kWp.'
            : `${r.panels} panels = ${r.achievableKwp} kWp${!r.exact ? ` (achievable; ${req} kWp is not a whole number of ${moduleW} W panels)` : ''}${r.clamped ? ` · limited to ${maxPanels}: the free, unshaded roof is full` : ''}.`}
      </p>
    </form>
  );
}
