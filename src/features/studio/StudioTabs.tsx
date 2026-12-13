/**
 * P03 Studio right-panel tabs (FR-058) and ownership what-if (FR-059).
 * Every tab reads the same Studio evaluation (one revision); nothing here
 * recomputes policy, finance or blockers. Those come from the shared P02 engine.
 */
import { useEffect } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, CircleAlert, CircleCheck, CircleDashed, CircleHelp, CircleMinus, CircleX, ExternalLink } from 'lucide-react';
import type { Blocker, ScenarioResult } from '@/contracts/domain';
import type { P02Blocker } from '@/domain/blockers/engine';
import type { PolicyRuleTrace } from '@/domain/policy/evaluation';
import { resolveMilestones } from '@/domain/adoption/workflow';
import { useAsync } from '@/hooks/useAsync';
import { useFormat } from '@/i18n';
import { services } from '@/services';
import { useP04Adoption } from '@/stores/p04Adoption';
import { Badge, type Tone } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { cn } from '@/components/ui/cn';
import { useStudio, type EvalState, type StudioPathway, type TenureMode } from './studioStore';
import { CashflowBars, Rail, Ring, StackBar, type RailState } from './viz';

export type StudioTab = 'inspector' | 'policy' | 'finance' | 'blockers' | 'roadmap' | 'assumptions' | 'versions';

/** True when the evaluation shown belongs to the current revision. */
function currentResult(ev: EvalState, revision: number): ScenarioResult | null {
  return ev.revision === revision && (ev.status === 'computed' || ev.status === 'fixture') ? ev.result : null;
}

function Pending({ ev, revision }: { ev: EvalState; revision: number }) {
  const msg = ev.revision !== revision || ev.status === 'pending' ? `Recalculating revision ${revision}…`
    : ev.status === 'unsupported' ? 'Unsupported / awaiting evaluation. No result is shown for this draft.'
      : ev.status === 'error' ? `Evaluation failed: ${ev.note}`
        : 'Not evaluated.';
  return <p className="text-[13px] text-muted" aria-live="polite">{msg}</p>;
}

function RevisionNote({ ev }: { ev: EvalState }) {
  return (
    <p className="text-[11px] text-subtle">
      {ev.status === 'computed' ? 'Computed' : 'Canonical fixture'} · revision {ev.revision}
      {ev.tenure && ev.tenure !== 'RECORDED' ? ' · ownership what-if' : ''}
    </p>
  );
}

// ---------------------------------------------------------------------------
// Ownership what-if (FR-059)

const TENURE_OPTIONS: { value: TenureMode; label: string }[] = [
  { value: 'RECORDED', label: 'As recorded' },
  { value: 'RENTED_NO_CONSENT', label: 'Rented, no consent' },
  { value: 'RENTED_SIMULATED_CONSENT', label: 'Rented, consent (what-if)' },
];

export function OwnershipControl() {
  const tenure = useStudio((s) => s.tenure);
  const recorded = useStudio((s) => s.recorded);
  const setTenure = useStudio((s) => s.setTenure);
  return (
    <fieldset className="space-y-1.5 rounded-lg border border-border p-3">
      <legend className="px-1 text-[12px] font-medium text-ink">Ownership</legend>
      <div role="radiogroup" aria-label="Ownership what-if" className="flex flex-wrap gap-1">
        {TENURE_OPTIONS.map((o) => (
          <button
            key={o.value}
            type="button"
            role="radio"
            aria-checked={tenure === o.value}
            onClick={() => setTenure(o.value)}
            className={cn('rounded-md border px-2 py-1 text-[12px]', tenure === o.value ? 'border-ink bg-ink text-white' : 'border-border text-muted hover:bg-surface-sunken')}
          >
            {o.label}
          </button>
        ))}
      </div>
      <p className="text-[11px] text-muted">
        {tenure === 'RECORDED' && <>Recorded: {recorded ? `${title(recorded.ownership).toLowerCase()}, consent ${title(recorded.consent).toLowerCase()}` : '…'} (demo record).</>}
        {tenure === 'RENTED_NO_CONSENT' && 'What-if: installation stays conditional until the owner consents.'}
        {tenure === 'RENTED_SIMULATED_CONSENT' && 'What-if for this draft only; real consent records and blockers are unchanged.'}
      </p>
    </fieldset>
  );
}

function title(v: string) {
  return v.charAt(0) + v.slice(1).toLowerCase().replace(/_/g, ' ');
}

// ---------------------------------------------------------------------------
// Policy tab (§6.06.4)

const RULE_STATUS: Record<string, { tone: Tone; label: string; icon: React.ReactNode }> = {
  PASS: { tone: 'success', label: 'Pass', icon: <CircleCheck size={12} /> },
  FAIL: { tone: 'danger', label: 'Fail', icon: <CircleX size={12} /> },
  CONDITIONAL: { tone: 'warning', label: 'Conditional', icon: <CircleAlert size={12} /> },
  UNKNOWN: { tone: 'neutral', label: 'Unknown', icon: <CircleHelp size={12} /> },
  NA: { tone: 'neutral', label: 'N/A', icon: <CircleMinus size={12} /> },
};

const SCREENING: Record<string, { tone: Tone; label: string }> = {
  ELIGIBLE: { tone: 'success', label: 'Eligible under verified screening rules' },
  CONDITIONAL: { tone: 'warning', label: 'Conditional' },
  INSUFFICIENT_EVIDENCE: { tone: 'neutral', label: 'Insufficient evidence' },
  INELIGIBLE: { tone: 'danger', label: 'Ineligible' },
};

export function PolicyTab({ projectId }: { projectId: string }) {
  const ev = useStudio((s) => s.evaluation);
  const revision = useStudio((s) => s.revision);
  const res = currentResult(ev, revision);
  if (!res) return <Pending ev={ev} revision={revision} />;
  const scr = SCREENING[res.screening] ?? { tone: 'neutral' as Tone, label: res.screening };
  const policies = ev.bundle?.policyResults ?? [];
  const allRules = policies.length ? policies.flatMap((p) => p.ruleTrace) : res.ruleChecks;
  const count = (st: string) => allRules.filter((r) => r.status === st).length;
  return (
    <div className="space-y-3">
      <StackBar label="Rule results" parts={[
        { label: 'Pass', value: count('PASS'), tone: 'green' },
        { label: 'Conditional', value: count('CONDITIONAL'), tone: 'amber' },
        { label: 'Unknown', value: count('UNKNOWN'), tone: 'slate' },
        { label: 'Fail', value: count('FAIL'), tone: 'red' },
      ]} />
      <div className="space-y-1">
        <Badge tone={scr.tone}>{scr.label}</Badge>
        <p className="text-[12px] text-muted">
          {res.readyToCommit ? 'Screening prerequisites are evidenced.' : 'Not ready to commit.'} Screening readiness is not official approval.
        </p>
        <RevisionNote ev={ev} />
      </div>
      {policies.length > 0
        ? policies.map((p) => (
            <section key={p.policyId} className="rounded-lg border border-border">
              <header className="flex items-center justify-between gap-2 border-b border-border px-3 py-2">
                <div>
                  <div className="text-[13px] font-semibold text-ink">{p.policyId}</div>
                  <div className="text-[11px] text-muted">{p.ruleTrace[0]?.authority ?? 'Authority not recorded'}</div>
                </div>
                <Badge tone={SCREENING[p.screening]?.tone ?? 'neutral'}>{SCREENING[p.screening]?.label ?? p.screening}</Badge>
              </header>
              <RuleList rules={p.ruleTrace} />
            </section>
          ))
        : <RuleList rules={res.ruleChecks.map((r) => ({ ...r, actual: r.actual ?? '—', expected: r.expected ?? '—', authority: '', sourceUrl: null, requiredEvidence: [] }))} />}
      <Link to={`/app/projects/${projectId}/policy`} className="inline-flex items-center gap-1 text-[12px] font-medium text-accent-strong hover:underline">
        Open Policy Centre <ArrowRight size={12} />
      </Link>
      <p className="text-[11px] text-subtle">Preliminary screening against demo policy versions. Confirm with the authority before relying on it.</p>
    </div>
  );
}

type RuleRow = Omit<PolicyRuleTrace, 'status'> & { status: string };

function RuleList({ rules }: { rules: RuleRow[] }) {
  return (
    <ul className="divide-y divide-border">
      {rules.map((r) => {
        const st = RULE_STATUS[r.status] ?? RULE_STATUS.UNKNOWN;
        return (
          <li key={`${r.versionId}-${r.ruleId}`} className="space-y-1 px-3 py-2 text-[12px]">
            <div className="flex items-center justify-between gap-2">
              <span className="font-medium text-ink">{title(r.ruleId)}</span>
              <Badge tone={st.tone} icon={st.icon}>{st.label}</Badge>
            </div>
            <dl className="grid grid-cols-[auto_1fr] gap-x-2 text-muted">
              <dt>Actual</dt><dd className="text-ink">{r.actual}</dd>
              <dt>Expected</dt><dd className="text-ink">{r.expected}</dd>
            </dl>
            <p className="text-muted">{r.explanation}</p>
            {r.requiredEvidence.length > 0 && <p className="text-subtle">Evidence: {r.requiredEvidence.join('; ')}</p>}
            {r.sourceUrl && (
              <a href={r.sourceUrl} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-accent-strong hover:underline">
                Source <ExternalLink size={11} />
              </a>
            )}
          </li>
        );
      })}
    </ul>
  );
}

// ---------------------------------------------------------------------------
// Finance tab (§6.06.5)

export function FinanceTab({ projectId, pathway }: { projectId: string; pathway: StudioPathway | null }) {
  const f = useFormat();
  const ev = useStudio((s) => s.evaluation);
  const revision = useStudio((s) => s.revision);
  const res = currentResult(ev, revision);
  if (!res) return <Pending ev={ev} revision={revision} />;
  const fin = ev.bundle?.finance;
  const zeroUpfront = (fin?.upfrontRm ?? res.upfrontRm.value ?? 0) === 0;
  const payback = fin ? (fin.paybackYears !== null ? `${f.number(fin.paybackYears, 1)} years` : `N/A · ${fin.paybackNotAvailableReason ?? 'not reached'}`)
    : res.paybackYears.value !== null ? `${f.number(res.paybackYears.value, 1)} years` : zeroUpfront ? 'N/A · no upfront investment to pay back' : 'Not reached';
  const irr = fin ? (fin.irrPercent !== null ? f.pct(fin.irrPercent, 1) : `N/A · ${fin.irrNotAvailableReason ?? 'no meaningful solution'}`)
    : res.irRPercent.value !== null ? f.pct(res.irRPercent.value, 1) : 'N/A';
  const rows: [string, string, boolean?][] = [
    ['Financing model', fin ? title(fin.financingModel) : pathway?.id ?? 'Baseline'],
    ['Upfront (equity)', f.rm(fin?.upfrontRm ?? res.upfrontRm.value, 0)],
    ...(fin ? ([
      ['Deployable capital', f.rm(fin.deployableCapitalRm, 0)],
      ['Funding gap', f.rm(fin.fundingGapRm, 0), (fin.fundingGapRm ?? 0) > 0],
    ] as [string, string, boolean?][]) : []),
    ['Monthly loan repayment', f.rm(fin?.monthlyDebtRm ?? res.monthlyDebtRm.value, 0)],
    ['Annual net cash flow', f.rm(res.annualNetRm.value, 0)],
    ['NPV', f.rm(fin?.npvRm ?? res.npvRm.value, 0)],
    ['Simple payback', payback],
    ['IRR', irr],
  ];
  const upfront = fin?.upfrontRm ?? res.upfrontRm.value ?? 0;
  const deployable = fin?.deployableCapitalRm ?? null;
  const covered = upfront > 0 && deployable !== null ? Math.min(100, (deployable / upfront) * 100) : null;
  const flows = fin?.annualCashflows ?? res.annualCashflows;
  return (
    <div className="space-y-3">
      {covered !== null && (
        <div className="flex items-center gap-3 rounded-lg border border-border p-2.5">
          <Ring pct={covered} size={58} tone={covered >= 100 ? 'green' : 'amber'} label="Upfront covered by deployable capital" sub="funded" />
          <p className="text-[12px] text-muted">{covered >= 100 ? 'Deployable capital covers the upfront equity.' : `Funding gap ${f.rm(fin?.fundingGapRm ?? null, 0)}: ${pathway?.kind === 'ROOFTOP_PPA' ? 'review the PPA terms' : pathway?.kind === 'ROOFTOP_OWNED' && /LOAN/.test(pathway.id) ? 'try the PPA pathway' : 'try a loan or PPA pathway'}, or a smaller layout.`}</p>
        </div>
      )}
      {flows.length > 1 && <CashflowBars flows={flows} label="Annual equity cash flow, year 0 to horizon" />}
      <dl className="divide-y divide-border text-[13px]">
        {rows.map(([k, v, bad]) => (
          <div key={k} className="flex justify-between gap-2 py-1.5">
            <dt className="text-muted">{k}</dt>
            <dd className={cn('text-right font-medium', bad ? 'text-danger' : 'text-ink')}>{v}</dd>
          </div>
        ))}
      </dl>
      {fin && fin.budgetFeasible === false && <p className="text-[12px] text-danger">Over the approved budget. Try a loan or PPA pathway, or a smaller layout.</p>}
      <RevisionNote ev={ev} />
      <p className="text-[11px] text-subtle">Indicative figures from demo assumptions, not quotes.</p>
      <Link to={`/app/projects/${projectId}/finance`} className="inline-flex items-center gap-1 text-[12px] font-medium text-accent-strong hover:underline">
        Open Finance Hub <ArrowRight size={12} />
      </Link>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Blockers tab (§6.06.6)

const SEVERITY: Record<Blocker['severity'], Tone> = { BLOCKING: 'danger', REVIEW: 'warning', INFO: 'info' };

export function isPropertyBlocker(b: Blocker) {
  return /property|consent/i.test(b.category);
}

export function BlockersTab({ pathways }: { pathways: StudioPathway[] }) {
  const ev = useStudio((s) => s.evaluation);
  const revision = useStudio((s) => s.revision);
  const tenure = useStudio((s) => s.tenure);
  const setTenure = useStudio((s) => s.setTenure);
  const selectPathway = useStudio((s) => s.selectPathway);
  const res = currentResult(ev, revision);
  if (!res) return <Pending ev={ev} revision={revision} />;
  const blockers = res.blockers as (Blocker & Partial<P02Blocker>)[];
  const procurement = pathways.find((p) => p.kind === 'PROCUREMENT');
  if (blockers.length === 0) return <div className="space-y-2"><p className="text-[13px] text-muted">No blockers for this revision.</p><RevisionNote ev={ev} /></div>;
  return (
    <div className="space-y-2">
      <StackBar label="Blockers by severity" parts={[
        { label: 'Blocking', value: blockers.filter((b) => b.severity === 'BLOCKING').length, tone: 'red' },
        { label: 'Review', value: blockers.filter((b) => b.severity === 'REVIEW').length, tone: 'amber' },
        { label: 'Info', value: blockers.filter((b) => b.severity === 'INFO').length, tone: 'blue' },
      ]} />
      <RevisionNote ev={ev} />
      {tenure === 'RENTED_SIMULATED_CONSENT' && (
        <p className="rounded-md bg-sim-soft px-2 py-1.5 text-[12px] text-sim">Consent is simulated for this draft. Blockers below still reflect that real consent is unverified.</p>
      )}
      <ul className="space-y-2">
        {blockers.map((b) => (
          <li key={b.id} className="space-y-1.5 rounded-lg border border-border p-3 text-[12px]">
            <div className="flex items-start justify-between gap-2">
              <span className="font-semibold text-ink">{b.category}</span>
              <Badge tone={SEVERITY[b.severity]}>{title(b.severity)}</Badge>
            </div>
            {b.reason && <p className="text-muted">{b.reason}</p>}
            <dl className="grid grid-cols-[auto_1fr] gap-x-2 text-muted">
              <dt>Owner</dt><dd className="text-ink">{title(b.ownerRole)}</dd>
              <dt>Status</dt><dd className="text-ink">{title(b.status)}</dd>
              <dt>Evidence</dt><dd className="text-ink">{b.requiredEvidence.join('; ')}</dd>
              {b.dependencies && b.dependencies.length > 0 && (<><dt>Depends on</dt><dd className="text-ink">{b.dependencies.join(', ')}</dd></>)}
            </dl>
            {b.nextActions.length > 0 && (
              <ul className="list-disc pl-4 text-muted">
                {b.nextActions.map((a) => <li key={a}>{a}</li>)}
              </ul>
            )}
            {isPropertyBlocker(b) && (
              <div className="flex flex-wrap gap-1.5 pt-1">
                {tenure === 'RENTED_NO_CONSENT' && (
                  <Button size="sm" variant="secondary" onClick={() => setTenure('RENTED_SIMULATED_CONSENT')}>Simulate if resolved</Button>
                )}
                {procurement && (
                  <Button size="sm" variant="secondary" onClick={() => selectPathway(procurement)}>Explore {procurement.id} (no installation)</Button>
                )}
              </div>
            )}
          </li>
        ))}
      </ul>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Roadmap tab (§6.06.7)

/** Which blocker categories hold back which milestone. Matched on milestone title. */
const MILESTONE_BLOCKERS: [RegExp, RegExp][] = [
  [/property/i, /property|consent|lease/i],
  [/financ/i, /financ|budget|funding/i],
  [/approval|regulat/i, /policy|regulat|eligib|programme/i],
  [/technical|rfq/i, /technical|site|geometry|connection/i],
];

export type MilestoneState = 'DONE' | 'BLOCKED' | 'PENDING' | 'NOT_STARTED';

export function milestoneState(m: { title: string; status: string }, blockers: Blocker[]): { state: MilestoneState; blocker?: Blocker } {
  if (/COMPLETED/.test(m.status)) return { state: 'DONE' };
  const rule = MILESTONE_BLOCKERS.find(([t]) => t.test(m.title));
  const blocker = rule ? blockers.find((b) => b.severity === 'BLOCKING' && b.status !== 'RESOLVED' && rule[1].test(`${b.id} ${b.category}`)) : undefined;
  if (blocker) return { state: 'BLOCKED', blocker };
  return { state: m.status === 'NOT_STARTED' ? 'NOT_STARTED' : 'PENDING' };
}

const MILESTONE_UI: Record<MilestoneState, { tone: Tone; label: string; icon: React.ReactNode }> = {
  DONE: { tone: 'success', label: 'Done (demo)', icon: <CircleCheck size={14} className="text-success" /> },
  BLOCKED: { tone: 'danger', label: 'Blocked', icon: <CircleX size={14} className="text-danger" /> },
  PENDING: { tone: 'warning', label: 'Pending', icon: <CircleAlert size={14} className="text-warning" /> },
  NOT_STARTED: { tone: 'neutral', label: 'Not started', icon: <CircleDashed size={14} className="text-subtle" /> },
};

export function RoadmapTab({ projectId }: { projectId: string }) {
  const ev = useStudio((s) => s.evaluation);
  const revision = useStudio((s) => s.revision);
  const pathway = useStudio((s) => s.pathway);
  const adoptionSlice = useP04Adoption((s) => s.byProject[projectId]);
  const loadProjectAdoption = useP04Adoption((s) => s.loadProjectAdoption);
  const road = useAsync((_s) => services.getRoadmap(projectId), [projectId]);
  const res = currentResult(ev, revision);
  const blockers = res?.blockers ?? [];

  useEffect(() => {
    if (!adoptionSlice?.loaded) {
      void loadProjectAdoption(projectId, blockers);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [projectId, adoptionSlice?.loaded, loadProjectAdoption]);

  if (!adoptionSlice?.loaded && road.status === 'loading') return <p className="text-[13px] text-muted">Loading roadmap…</p>;
  if (!adoptionSlice?.loaded && road.status === 'error') return <p className="text-[13px] text-danger">Roadmap unavailable. <button type="button" className="underline" onClick={road.reload}>Retry</button></p>;

  const rawItems = adoptionSlice?.rawMilestones?.length ? adoptionSlice.rawMilestones : (road.data ?? []);
  const resolved = adoptionSlice?.loaded
    ? resolveMilestones(rawItems, adoptionSlice.workstreams, blockers)
    : rawItems.map((m) => {
        const { state, blocker } = milestoneState(m, blockers);
        return {
          id: m.id,
          title: m.title,
          status: state === 'DONE' ? 'COMPLETED_DEMO' : state === 'BLOCKED' ? 'BLOCKED' : state === 'NOT_STARTED' ? 'NOT_STARTED' : 'PENDING',
          ownerRole: 'BUSINESS' as const,
          dependsOn: [] as string[],
          blockedByBlockerIds: blocker ? [blocker.id] : [],
          blockedReason: blocker ? `Blocked by ${blocker.category} · owner ${title(blocker.ownerRole)}. ${blocker.nextActions[0] ?? ''}` : undefined,
          workstreamId: 'INTERNAL_APPROVAL' as const,
          evidence: [] as string[],
          nextAction: blocker?.nextActions[0] ?? 'Open Adoption Workspace to progress milestone.',
        };
      });

  const statusToState = (s: string): MilestoneState =>
    s === 'COMPLETED_DEMO' || s === 'APPROVED_DEMO'
      ? 'DONE'
      : s === 'BLOCKED' || s === 'DECLINED_DEMO'
        ? 'BLOCKED'
        : s === 'NOT_STARTED'
          ? 'NOT_STARTED'
          : 'PENDING';

  return (
    <div className="space-y-3">
      {!res && <Pending ev={ev} revision={revision} />}
      {resolved.length === 0 ? (
        <p className="text-[13px] text-muted">No roadmap is recorded for this project.</p>
      ) : (
        <>
          <StackBar label="Milestone progress" parts={[
            { label: 'Done', value: resolved.filter((m) => statusToState(m.status) === 'DONE').length, tone: 'green' },
            { label: 'Blocked', value: resolved.filter((m) => statusToState(m.status) === 'BLOCKED').length, tone: 'red' },
            { label: 'Pending', value: resolved.filter((m) => statusToState(m.status) === 'PENDING').length, tone: 'amber' },
            { label: 'Not started', value: resolved.filter((m) => statusToState(m.status) === 'NOT_STARTED').length, tone: 'slate' },
          ]} />
          <Rail items={resolved.map((m, i) => {
            const state = statusToState(m.status);
            const railState: RailState = state === 'DONE' ? 'done' : state === 'BLOCKED' ? 'blocked' : state === 'PENDING' ? 'active' : 'todo';
            const detailParts = [
              `Owner ${title(m.ownerRole)}`,
              m.blockedReason ? m.blockedReason : m.nextAction,
              m.evidence.length > 0 ? `Evidence: ${m.evidence.join(', ')}` : null,
            ].filter(Boolean);
            return {
              id: m.id,
              title: `${i + 1}. ${m.title}`,
              state: railState,
              stateLabel: MILESTONE_UI[state].label,
              detail: detailParts.join(' · '),
            };
          })} />
        </>
      )}
      <p className="text-[11px] text-subtle">An internal decision does not imply external permits or approvals.</p>
      <Link
        to={`/app/projects/${projectId}/adoption${pathway ? `?scenario=${encodeURIComponent(pathway.id)}` : ''}`}
        className="inline-flex items-center gap-1 text-[12px] font-medium text-accent-strong hover:underline"
      >
        Open Adoption Workspace <ArrowRight size={12} />
      </Link>
    </div>
  );
}
