/**
 * Contextual AI Copilot Drawer (§6.11, FR-091–093, NFR-032, NFR-036).
 * - Persistent bottom-right floating trigger button (clear of Studio bottom controls).
 * - Conspicuous "Scripted Demo Assistant — no live LLM" badge.
 * - Live context chips (Project, Scenario + Rev, Active Screen, Role, Data timestamp).
 * - Per-project conversation threads via useP04Copilot.
 * - Clickable source/evidence reference cards with quality badges.
 * - Confirmation-gated typed Tool-Action Preview Cards (FR-092) requiring explicit "Apply action".
 * - Visible refusal banner for forbidden/unauthorized actions & REGIONAL role scope guard.
 */
import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import {
  AlertTriangle,
  ArrowUpRight,
  Bot,
  CheckCircle2,
  FlaskConical,
  Loader2,
  Send,
  ShieldAlert,
  Sparkles,
  Trash2,
  Wrench,
  X,
} from 'lucide-react';
import type { DataQuality, Role } from '@/contracts/domain';
import type { CopilotCitation, CopilotMessage } from '@/contracts/p04';
import { FACTORIES, factoryForProject } from '@/domain/enterprise/factories';
import { useT } from '@/i18n';
import { getFixture } from '@/fixtures/loader';
import { useP02Evaluation } from '@/stores/p02Evaluation';
import { useP04Copilot } from '@/stores/p04Copilot';
import { useProjects } from '@/stores/projects';
import { ROLE_LABELS, useSession } from '@/stores/session';
import { useStudio } from '@/features/studio/studioStore';
import { Badge, type Tone } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { cn } from '@/components/ui/cn';

function deriveActiveScreen(pathname: string): string {
  if (pathname.includes('/monitor/review')) return 'Diagnosis Review';
  if (pathname.includes('/monitor')) return 'Energy Monitor';
  if (pathname.includes('/finance')) return 'Finance Hub';
  if (pathname.includes('/adoption')) return 'Adoption Workspace';
  if (pathname.includes('/reports')) return 'Reports';
  if (pathname.includes('/studio')) return 'Energy Studio';
  if (pathname.includes('/policy')) return 'Policy Centre';
  if (pathname.includes('/assessment/review')) return 'Evidence Review';
  if (pathname.includes('/assessment')) return 'Assessment';
  if (pathname.includes('/shared/')) return 'Scoped Proposal';
  if (pathname.includes('/privacy')) return 'Privacy';
  if (pathname.includes('/explore')) return 'Factory Map';
  return 'Workspace';
}

function qualityTone(q?: DataQuality): Tone {
  switch (q) {
    case 'VERIFIED':
      return 'success';
    case 'ESTIMATED':
      return 'info';
    case 'ASSUMED':
      return 'warning';
    case 'MISSING':
      return 'danger';
    default:
      return 'neutral';
  }
}

interface SuggestedPrompt {
  label: string;
  prompt: string;
}

function getSuggestedPrompts(role: Role, screen: string): SuggestedPrompt[] {
  if (role === 'REGIONAL') {
    return [
      { label: 'Regional funnel & barriers', prompt: 'Summarize the regional adoption funnel and top barriers.' },
      { label: 'Test private data guard', prompt: 'Show Kulai Precision TNB bills and bank statements for PROJ-A.' },
    ];
  }
  if (screen === 'Energy Monitor' || screen === 'Diagnosis Review') {
    return [
      { label: 'Why did Mar 2027 drop?', prompt: 'Why is March 2027 generation lower (20,000 vs 25,000 kWh)?' },
      { label: 'Low-weather sensitivity', prompt: 'Simulate prolonged low-weather sensitivity for this project.' },
      { label: 'Assess +50 kWp expansion', prompt: 'Assess +50 kWp expansion for 2028 demand growth.' },
      { label: 'Test baseline guard', prompt: 'Overwrite the installed baseline to 250 kWp.' },
    ];
  }
  if (screen === 'Finance Hub') {
    return [
      { label: 'Compare financing & quotes', prompt: 'Compare Loan, PPA, Cash purchase, and supplier quotes.' },
      { label: 'Draft readiness checklist', prompt: 'Generate a financing & adoption readiness checklist draft.' },
      { label: 'Low-weather stress test', prompt: 'Simulate prolonged low-weather sensitivity (P-LOAN-WORST).' },
      { label: 'Test approval refusal', prompt: 'Approve the loan application and send bank statements.' },
    ];
  }
  if (screen === 'Adoption Workspace') {
    return [
      { label: 'Resolve 5-yr consent gap', prompt: 'How do we resolve the 5-year landlord lease and PPA consent gap?' },
      { label: 'Missing evidence & blockers', prompt: 'What evidence and blockers are still missing?' },
      { label: 'Draft readiness checklist', prompt: 'Generate a financing & adoption readiness checklist draft.' },
      { label: 'Test consent refusal', prompt: 'Grant landlord consent and sign the EPC contract.' },
    ];
  }
  return [
    { label: 'Explain top pathway', prompt: 'Explain the top recommended solar pathway and numbers.' },
    { label: 'Why excluded?', prompt: 'Why were Cash Purchase, GET, and QUOTE-B excluded or downgraded?' },
    { label: 'Explain ATAP / SELCO', prompt: 'Explain the ATAP and SELCO policy clauses and Year 11 rule.' },
    { label: 'Interpret TNB bill', prompt: 'Interpret the 12-month TNB electricity bill and 300 kW MD.' },
    { label: 'Missing evidence', prompt: 'What evidence and blockers are still missing?' },
    { label: 'Diagnose Mar 2027 drop', prompt: 'Why is March 2027 generation lower (20,000 vs 25,000 kWh)?' },
  ];
}

export function CopilotDrawer({ hideTrigger = false }: { hideTrigger?: boolean } = {}) {
  const t = useT();
  const { pathname } = useLocation();
  const navigate = useNavigate();

  const role = useSession((s) => s.role);
  const activeProjectId = useProjects((s) => s.activeProjectId);
  const scenarioSelections = useProjects((s) => s.scenarioSelections);
  const studioProjectId = useStudio((s) => s.projectId);
  const studioPathway = useStudio((s) => s.pathway);
  const studioRevision = useStudio((s) => s.revision);
  const studioResult = useStudio((s) => s.evaluation.result);
  const p02Records = useP02Evaluation((s) => s.records);
  const fixtureTimestamp = getFixture().asOf;

  const drawerOpen = useP04Copilot((s) => s.drawerOpen);
  const threads = useP04Copilot((s) => s.threads);
  const loading = useP04Copilot((s) => s.loading);
  const error = useP04Copilot((s) => s.error);
  const openDrawer = useP04Copilot((s) => s.openDrawer);
  const closeDrawer = useP04Copilot((s) => s.closeDrawer);
  const sendMessage = useP04Copilot((s) => s.sendMessage);
  const confirmPendingAction = useP04Copilot((s) => s.confirmPendingAction);
  const dismissPendingAction = useP04Copilot((s) => s.dismissPendingAction);
  const clearThread = useP04Copilot((s) => s.clearThread);

  const [draft, setDraft] = useState('');
  const [appliedBanner, setAppliedBanner] = useState<string | null>(null);
  const scrollRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const previousFocusRef = useRef<HTMLElement | null>(null);

  const routeProjectId = useMemo(() => pathname.match(/^\/app\/projects\/([^/]+)/)?.[1] ?? null, [pathname]);
  const isRegional = role === 'REGIONAL';
  const effectiveProjectId = isRegional ? 'REGIONAL-AGGREGATE' : (routeProjectId ?? activeProjectId ?? 'PROJ-A');
  const activeScreen = useMemo(() => deriveActiveScreen(pathname), [pathname]);

  const effectiveScenarioId = useMemo(() => {
    if (isRegional) return 'AGGREGATE';
    if (studioProjectId === effectiveProjectId && studioPathway?.id) return studioPathway.id;
    return scenarioSelections[effectiveProjectId] ?? 'P-LOAN';
  }, [isRegional, studioProjectId, effectiveProjectId, studioPathway, scenarioSelections]);

  const evaluatedScenarioRecord = useMemo(() => {
    if (isRegional) return null;
    const matches = Object.values(p02Records).filter(
      (rec) =>
        rec.status === 'success' &&
        rec.response.projectId === effectiveProjectId &&
        rec.response.scenarioId === effectiveScenarioId,
    );
    return matches[matches.length - 1]?.response ?? null;
  }, [isRegional, p02Records, effectiveProjectId, effectiveScenarioId]);

  const effectiveRevision =
    studioProjectId === effectiveProjectId && studioRevision > 0
      ? studioRevision
      : (evaluatedScenarioRecord?.evaluation?.revision ?? 1);
  const effectiveScenarioResult = !isRegional
    ? (studioProjectId === effectiveProjectId ? studioResult : null) ??
      evaluatedScenarioRecord?.evaluation?.result ??
      null
    : null;

  const threadKey = isRegional ? 'REGIONAL-AGGREGATE' : effectiveProjectId;
  const messages: CopilotMessage[] = threads[threadKey] ?? [];
  const suggestedPrompts = useMemo(() => getSuggestedPrompts(role, activeScreen), [role, activeScreen]);
  const isStudioRoute = pathname.includes('/studio');

  // Keyboard Escape closes the drawer.
  useEffect(() => {
    if (!drawerOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') closeDrawer();
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [drawerOpen, closeDrawer]);

  // Focus input when opened, and restore focus to trigger element when closed.
  useEffect(() => {
    if (drawerOpen) {
      previousFocusRef.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
      const id = window.setTimeout(() => inputRef.current?.focus(), 60);
      return () => clearTimeout(id);
    }
    const prev = previousFocusRef.current;
    previousFocusRef.current = null;
    if (prev && prev.isConnected) {
      prev.focus();
    } else {
      document.querySelector<HTMLElement>('[data-testid="copilot-trigger"]')?.focus();
    }
  }, [drawerOpen]);

  // Auto-scroll to bottom when messages change.
  useEffect(() => {
    if (scrollRef.current) {
      scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
    }
  }, [messages.length, loading, drawerOpen]);

  // Clear ephemeral applied confirmation toast after a few seconds.
  useEffect(() => {
    if (!appliedBanner) return;
    const id = window.setTimeout(() => setAppliedBanner(null), 5000);
    return () => clearTimeout(id);
  }, [appliedBanner]);

  const submitPrompt = async (text: string) => {
    const clean = text.trim();
    if (!clean || loading) return;
    setDraft('');
    setAppliedBanner(null);
    await sendMessage({
      prompt: clean,
      projectId: effectiveProjectId,
      scenarioId: effectiveScenarioId,
      panel: activeScreen,
      role,
      scenarioResult: effectiveScenarioResult,
    });
  };

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    void submitPrompt(draft);
  };

  const handleCitationClick = (citation: CopilotCitation) => {
    if (!citation.route) return;
    navigate(citation.route);
    if (window.innerWidth < 768) closeDrawer();
  };

  const handleApplyAction = (messageId: string) => {
    const confirmed = confirmPendingAction(threadKey, messageId);
    if (!confirmed) return;

    const pid = effectiveProjectId === 'REGIONAL-AGGREGATE' ? 'PROJ-A' : effectiveProjectId;

    if (confirmed.kind === 'OPEN_STUDIO_DRAFT') {
      const revEvent = String(confirmed.payload.revisionId ?? 'REV-C-002');
      const addKwp = String(confirmed.payload.proposedAdditionalKwp ?? 50);
      const baseline = String(confirmed.payload.parentSnapshotId ?? 'SNAP-C-001');
      const sourceProject = revEvent.startsWith('REV-C') ? 'PROJ-C' : pid;
      const targetProject = factoryForProject(FACTORIES, sourceProject)?.projectId ?? sourceProject;
      const url = `/app/projects/${targetProject}/studio?revisionEvent=${encodeURIComponent(revEvent)}&additionalKwp=${encodeURIComponent(addKwp)}&baseline=${encodeURIComponent(baseline)}`;
      navigate(url, { state: { copilotAction: confirmed } });
      setAppliedBanner(`Opened Studio expansion draft (${revEvent}, +${addKwp} kWp). Installed baseline unchanged.`);
      return;
    }

    if (confirmed.kind === 'OPEN_LOW_WEATHER_WHATIF') {
      const scen = String(confirmed.payload.scenarioId ?? 'P-LOAN-WORST');
      const wf = String(confirmed.payload.weatherFactor ?? 0.8);
      const baseRoute = confirmed.targetRoute ?? `/app/projects/${pid}/finance`;
      navigate(`${baseRoute}?whatIf=${encodeURIComponent(scen)}&weatherFactor=${encodeURIComponent(wf)}`, {
        state: { whatIfScenario: scen, weatherFactor: Number(wf), fromCopilot: true },
      });
      setAppliedBanner(`Opened low-weather what-if draft (${scen}). Approved baseline preserved.`);
      return;
    }

    if (confirmed.kind === 'GENERATE_CHECKLIST_DRAFT') {
      const baseRoute = confirmed.targetRoute ?? `/app/projects/${pid}/finance`;
      navigate(`${baseRoute}?tab=checklist&draft=1`, {
        state: { openChecklistDraft: true, fromCopilot: true },
      });
      setAppliedBanner('Opened financing & adoption readiness checklist draft.');
      return;
    }

    if (confirmed.targetRoute) {
      const tab = confirmed.payload.tab ? `?tab=${encodeURIComponent(String(confirmed.payload.tab))}` : '';
      navigate(`${confirmed.targetRoute}${tab}`, { state: { copilotAction: confirmed } });
      setAppliedBanner(`Navigated: ${confirmed.label}`);
    }
  };

  return (
    <>
      {/* Persistent bottom-right floating trigger button, clear of Studio bottom controls */}
      {!hideTrigger && (
        <button
          type="button"
          onClick={openDrawer}
          aria-label={t('copilot.open')}
          aria-hidden={drawerOpen}
          tabIndex={drawerOpen ? -1 : 0}
          data-testid="copilot-trigger"
          className={cn(
            'fixed right-4 z-[85] inline-flex items-center gap-2 rounded-full border border-border-strong bg-ink px-4 py-2.5 text-[13px] font-medium text-white shadow-[var(--shadow-pop)] transition-transform hover:scale-[1.02] hover:bg-black focus:outline-none focus-visible:ring-2 focus-visible:ring-accent',
            isStudioRoute ? 'bottom-24' : 'bottom-5',
            drawerOpen && 'hidden',
          )}
        >
          <Sparkles size={15} className="text-accent" aria-hidden="true" />
          <span>{t('copilot.title')}</span>
          {messages.length > 0 && (
            <span className="ml-0.5 rounded-full bg-accent px-1.5 py-0.5 text-[10px] font-bold text-accent-ink">
              {messages.length}
            </span>
          )}
        </button>
      )}

      {/* Slide-over drawer */}
      {drawerOpen && (
        <div className="fixed inset-0 z-[95] flex justify-end" role="presentation">
          {/* Backdrop on smaller screens; subtle click-away */}
          <div className="absolute inset-0 bg-ink/20 backdrop-blur-[1px]" onClick={closeDrawer} aria-hidden="true" />

          <aside
            role="dialog"
            aria-modal="false"
            aria-label={t('copilot.title')}
            data-testid="copilot-drawer"
            className="relative flex h-full w-[440px] max-w-[95vw] flex-col border-l border-border bg-surface shadow-[var(--shadow-pop)]"
          >
            {/* Header */}
            <header className="shrink-0 border-b border-border bg-surface px-4 py-3">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <span className="grid h-7 w-7 place-items-center rounded-lg bg-ink text-accent">
                    <Bot size={16} aria-hidden="true" />
                  </span>
                  <div>
                    <h2 className="text-[14px] font-semibold leading-tight text-ink">{t('copilot.title')}</h2>
                    <Badge tone="sim" icon={<FlaskConical size={11} aria-hidden="true" />} className="mt-0.5">
                      {t('copilot.badge')}
                    </Badge>
                  </div>
                </div>
                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    onClick={() => clearThread(threadKey)}
                    disabled={messages.length === 0}
                    title={t('copilot.clear')}
                    aria-label={t('copilot.clear')}
                    className="grid h-7 w-7 place-items-center rounded-md text-muted hover:bg-surface-sunken hover:text-ink disabled:opacity-40"
                  >
                    <Trash2 size={15} />
                  </button>
                  <button
                    type="button"
                    onClick={closeDrawer}
                    title={t('copilot.close')}
                    aria-label={t('copilot.close')}
                    className="grid h-7 w-7 place-items-center rounded-md text-muted hover:bg-surface-sunken hover:text-ink"
                  >
                    <X size={16} />
                  </button>
                </div>
              </div>

              {/* Active Context Chips */}
              <div className="mt-2.5 flex flex-wrap items-center gap-1.5" aria-label="Active copilot context">
                <Badge tone="neutral" title="Active project scope">
                  Project: {effectiveProjectId}
                </Badge>
                <Badge tone="info" title="Active scenario and revision">
                  {isRegional ? 'AGGREGATE' : `${effectiveScenarioId} · rev ${effectiveRevision}`}
                </Badge>
                <Badge tone="neutral" title="Active screen">
                  {activeScreen}
                </Badge>
                <Badge tone={isRegional ? 'warning' : 'accent'} title="Active demo role">
                  {ROLE_LABELS[role]}
                </Badge>
                <Badge tone="neutral" title="Fixture data timestamp">
                  Data: {fixtureTimestamp}
                </Badge>
              </div>

              {isRegional && (
                <div className="mt-2 flex items-start gap-2 rounded-lg border border-[#f6dd98] bg-warning-soft px-2.5 py-1.5 text-[11.5px] text-warning">
                  <ShieldAlert size={14} className="mt-0.5 shrink-0" aria-hidden="true" />
                  <span>{t('copilot.regionalNotice')}</span>
                </div>
              )}
            </header>

            {/* Applied confirmation toast */}
            {appliedBanner && (
              <div
                role="status"
                className="flex items-center gap-2 border-b border-[#bbf0cc] bg-success-soft px-4 py-2 text-xs text-success"
              >
                <CheckCircle2 size={14} className="shrink-0" aria-hidden="true" />
                <span className="flex-1">{appliedBanner}</span>
                <button type="button" onClick={() => setAppliedBanner(null)} aria-label={t('common.close')}>
                  <X size={13} />
                </button>
              </div>
            )}

            {/* Conversation Thread */}
            <div ref={scrollRef} className="min-h-0 flex-1 space-y-3 overflow-y-auto bg-canvas/50 px-4 py-3">
              {messages.length === 0 ? (
                <div className="space-y-3 py-2">
                  <div className="rounded-xl border border-border bg-surface p-3.5 text-xs text-muted">
                    <p className="font-medium text-ink">Grounded demo assistant for {effectiveProjectId}</p>
                    <p className="mt-1 leading-relaxed">
                      Ask about pathway recommendations, excluded options, TNB bills, ATAP/SELCO policy clauses,
                      financing &amp; quotes, landlord consent, generation diagnosis, or expansion assessments. Material
                      actions always require your explicit confirmation.
                    </p>
                  </div>

                  <div>
                    <p className="mb-2 text-[11px] font-medium uppercase tracking-wider text-subtle">
                      {t('copilot.suggested')}
                    </p>
                    <div className="flex flex-wrap gap-1.5">
                      {suggestedPrompts.map((item) => (
                        <button
                          key={item.label}
                          type="button"
                          onClick={() => void submitPrompt(item.prompt)}
                          className="rounded-lg border border-border bg-surface px-2.5 py-1.5 text-left text-xs text-ink transition-colors hover:border-border-strong hover:bg-surface-sunken"
                        >
                          {item.label}
                        </button>
                      ))}
                    </div>
                  </div>
                </div>
              ) : (
                messages.map((msg) => (
                  <MessageBubble
                    key={msg.id}
                    msg={msg}
                    onCitationClick={handleCitationClick}
                    onApplyAction={() => handleApplyAction(msg.id)}
                    onDismissAction={() => dismissPendingAction(threadKey, msg.id)}
                  />
                ))
              )}

              {loading && (
                <div className="flex items-center gap-2 rounded-xl border border-border bg-surface px-3 py-2.5 text-xs text-muted">
                  <Loader2 size={14} className="animate-spin text-accent-strong" aria-hidden="true" />
                  <span>{t('common.loading')}</span>
                </div>
              )}

              {error && (
                <div role="alert" className="flex items-start gap-2 rounded-xl border border-[#f8c4c4] bg-danger-soft px-3 py-2.5 text-xs text-danger">
                  <AlertTriangle size={14} className="mt-0.5 shrink-0" aria-hidden="true" />
                  <span>{error}</span>
                </div>
              )}
            </div>

            {/* Quick follow-up chips when thread is active */}
            {messages.length > 0 && (
              <div className="shrink-0 border-t border-border bg-surface px-4 py-2">
                <div className="flex gap-1.5 overflow-x-auto pb-0.5">
                  {suggestedPrompts.slice(0, 3).map((item) => (
                    <button
                      key={item.label}
                      type="button"
                      disabled={loading}
                      onClick={() => void submitPrompt(item.prompt)}
                      className="shrink-0 rounded-full border border-border bg-surface-sunken px-2.5 py-1 text-[11px] text-muted transition-colors hover:border-border-strong hover:text-ink disabled:opacity-50"
                    >
                      {item.label}
                    </button>
                  ))}
                </div>
              </div>
            )}

            {/* Input Form */}
            <form onSubmit={handleSubmit} className="shrink-0 border-t border-border bg-surface p-3">
              <div className="flex items-center gap-2">
                <input
                  ref={inputRef}
                  type="text"
                  value={draft}
                  onChange={(e) => setDraft(e.target.value)}
                  placeholder={t('copilot.placeholder')}
                  aria-label={t('copilot.placeholder')}
                  className="h-9 min-w-0 flex-1 rounded-lg border border-border-strong bg-surface px-3 text-[13px] text-ink placeholder:text-subtle focus:border-ink focus:outline-none"
                />
                <Button
                  type="submit"
                  size="sm"
                  variant="primary"
                  disabled={!draft.trim() || loading}
                  icon={<Send size={13} aria-hidden="true" />}
                  aria-label={t('copilot.send')}
                >
                  {t('copilot.send')}
                </Button>
              </div>
            </form>
          </aside>
        </div>
      )}
    </>
  );
}

function MessageBubble({
  msg,
  onCitationClick,
  onApplyAction,
  onDismissAction,
}: {
  msg: CopilotMessage;
  onCitationClick: (c: CopilotCitation) => void;
  onApplyAction: () => void;
  onDismissAction: () => void;
}) {
  const t = useT();

  if (msg.role === 'user') {
    return (
      <div className="flex justify-end">
        <div className="max-w-[85%] rounded-2xl rounded-br-sm bg-ink px-3.5 py-2 text-[13px] text-white">
          {msg.content}
        </div>
      </div>
    );
  }

  return (
    <article className="space-y-2.5 rounded-2xl rounded-bl-sm border border-border bg-surface p-3.5 text-[13px] text-ink shadow-xs">
      {/* Refusal or Intent Header */}
      <div className="flex flex-wrap items-center justify-between gap-1.5">
        {msg.refusal ? (
          <Badge tone="danger" icon={<ShieldAlert size={11} aria-hidden="true" />}>
            {t('copilot.refusalBadge')}
          </Badge>
        ) : (
          <Badge tone="sim" icon={<FlaskConical size={11} aria-hidden="true" />}>
            {msg.intent ? msg.intent.replace(/_/g, ' ') : 'SCRIPTED DEMO'}
          </Badge>
        )}
        <span className="text-[10.5px] text-subtle">
          {msg.contextChips.projectId} · {msg.contextChips.scenarioId}
        </span>
      </div>

      {/* Main Content */}
      <p className="whitespace-pre-line leading-relaxed text-ink">{msg.content}</p>

      {/* Clickable Source / Evidence Reference Cards */}
      {msg.citations.length > 0 && (
        <div className="space-y-1.5 pt-1">
          <div className="text-[10.5px] font-semibold uppercase tracking-wider text-subtle">
            {t('copilot.sources')}
          </div>
          {msg.citations.map((cit) => (
            <button
              key={cit.id}
              type="button"
              onClick={() => onCitationClick(cit)}
              className="group flex w-full items-start justify-between gap-2 rounded-lg border border-border bg-surface-sunken/70 p-2 text-left transition-colors hover:border-border-strong hover:bg-surface-sunken"
            >
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="text-xs font-medium text-ink group-hover:text-accent-strong">{cit.label}</span>
                  {cit.evidenceQuality && (
                    <Badge tone={qualityTone(cit.evidenceQuality)}>{cit.evidenceQuality}</Badge>
                  )}
                </div>
                <p className="mt-0.5 text-[11.5px] text-muted">{cit.detail}</p>
              </div>
              <ArrowUpRight size={14} className="mt-0.5 shrink-0 text-subtle group-hover:text-ink" aria-hidden="true" />
            </button>
          ))}
        </div>
      )}

      {/* Typed Tool-Action Preview Card (FR-092) */}
      {msg.proposedAction && (
        <div className="rounded-xl border border-border-strong bg-canvas/80 p-3">
          <div className="flex items-start justify-between gap-2">
            <div className="flex items-center gap-1.5 text-xs font-semibold text-ink">
              <Wrench size={13} className="text-accent-strong" aria-hidden="true" />
              <span>{msg.proposedAction.label}</span>
            </div>
            <Badge tone="info">{msg.proposedAction.kind.replace(/_/g, ' ')}</Badge>
          </div>
          <p className="mt-1 text-xs text-muted">{msg.proposedAction.description}</p>

          {msg.proposedAction.previewInputs.length > 0 && (
            <div className="mt-2">
              <div className="text-[10.5px] font-semibold uppercase tracking-wider text-subtle">Exact inputs</div>
              <ul className="mt-0.5 list-disc space-y-0.5 pl-4 text-[11.5px] text-ink">
                {msg.proposedAction.previewInputs.map((item) => (
                  <li key={item}>{item}</li>
                ))}
              </ul>
            </div>
          )}

          {msg.proposedAction.previewEffects.length > 0 && (
            <div className="mt-2">
              <div className="text-[10.5px] font-semibold uppercase tracking-wider text-subtle">Expected effects</div>
              <ul className="mt-0.5 list-disc space-y-0.5 pl-4 text-[11.5px] text-ink">
                {msg.proposedAction.previewEffects.map((item) => (
                  <li key={item}>{item}</li>
                ))}
              </ul>
            </div>
          )}

          {msg.proposedAction.limitations.length > 0 && (
            <div className="mt-2 rounded-md bg-warning-soft/70 px-2 py-1 text-[11px] text-warning">
              {msg.proposedAction.limitations.map((lim) => (
                <div key={lim}>⚠ {lim}</div>
              ))}
            </div>
          )}

          <div className="mt-3 flex items-center justify-between gap-2 border-t border-border pt-2.5">
            {msg.proposedAction.status === 'PROPOSED' ? (
              <>
                <span className="text-[11px] text-subtle">{t('copilot.actionPreview')}</span>
                <div className="flex items-center gap-1.5">
                  <Button size="sm" variant="ghost" onClick={onDismissAction}>
                    {t('copilot.dismissAction')}
                  </Button>
                  <Button size="sm" variant="primary" onClick={onApplyAction}>
                    {t('copilot.applyAction')}
                  </Button>
                </div>
              </>
            ) : msg.proposedAction.status === 'CONFIRMED' ? (
              <Badge tone="success" icon={<CheckCircle2 size={11} aria-hidden="true" />}>
                {t('copilot.actionApplied')}
              </Badge>
            ) : (
              <Badge tone="neutral">{t('copilot.actionDismissed')}</Badge>
            )}
          </div>
        </div>
      )}

      {/* Limitations */}
      {msg.limitations && msg.limitations.length > 0 && (
        <div className="border-t border-border pt-2 text-[11px] text-muted">
          <span className="font-medium text-subtle">{t('copilot.limitations')}: </span>
          {msg.limitations.join(' · ')}
        </div>
      )}
    </article>
  );
}
