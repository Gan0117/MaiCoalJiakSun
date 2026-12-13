/**
 * Visual summary of the rule trace: how many rules pass, are conditional,
 * lack evidence or fail, per programme and overall. Counts are shown as
 * numbers too, so colour is never the only signal.
 */
import type { PolicyEvaluationResult, PolicyRuleStatus } from '@/domain/policy/evaluation';
import type { P02Blocker } from '@/domain/blockers/engine';
import { CHART_COLORS, Donut, Legend, StackedBar } from '@/components/charts';

const STATUS: { key: PolicyRuleStatus; label: string; color: string }[] = [
  { key: 'PASS', label: 'Pass', color: CHART_COLORS.success },
  { key: 'CONDITIONAL', label: 'Conditional', color: CHART_COLORS.info },
  { key: 'UNKNOWN', label: 'Needs evidence', color: CHART_COLORS.amber },
  { key: 'FAIL', label: 'Fail', color: CHART_COLORS.danger },
];

export function PolicyVisualSummary({ results, blockers, programmeName }: { results: PolicyEvaluationResult[]; blockers: P02Blocker[]; programmeName: (id: string) => string }) {
  const count = (r: PolicyEvaluationResult[], s: PolicyRuleStatus) => r.reduce((n, x) => n + x.ruleTrace.filter((t) => t.status === s).length, 0);
  const total = STATUS.map((s) => ({ label: s.label, value: count(results, s.key), color: s.color }));
  const rules = total.reduce((n, s) => n + s.value, 0);
  const sev = [
    { label: 'Blocking', value: blockers.filter((b) => b.severity === 'BLOCKING').length, color: CHART_COLORS.danger },
    { label: 'Review', value: blockers.filter((b) => b.severity === 'REVIEW').length, color: CHART_COLORS.amber },
    { label: 'Info', value: blockers.filter((b) => b.severity === 'INFO').length, color: CHART_COLORS.info },
  ];
  return (
    <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.4fr)_minmax(0,1fr)]">
      <div className="flex items-center gap-5 rounded-[var(--radius-card)] border border-border bg-surface p-4 shadow-[var(--shadow-card)]">
        <Donut size={112} thickness={14} label="Rule results across selected programmes" segments={total} center={<div><div className="text-[20px] font-bold text-ink">{rules}</div><div className="text-[11px] text-muted">rules</div></div>} />
        <div className="min-w-0 flex-1"><Legend items={total} /></div>
      </div>
      <div className="rounded-[var(--radius-card)] border border-border bg-surface p-4 shadow-[var(--shadow-card)]">
        <div className="mb-3 text-[13px] font-semibold text-ink">Rule results by programme</div>
        <ul className="space-y-3">
          {results.map((r) => {
            const segs = STATUS.map((s) => ({ label: s.label, value: r.ruleTrace.filter((t) => t.status === s.key).length, color: s.color }));
            return (
              <li key={r.policyId}>
                <div className="mb-1 flex justify-between gap-2 text-[12.5px]"><span className="truncate text-ink">{programmeName(r.policyId)}</span><span className="shrink-0 tabular-nums text-muted">{segs.filter((s) => s.value).map((s) => `${s.value} ${s.label.toLowerCase()}`).join(' · ')}</span></div>
                <StackedBar label={`${programmeName(r.policyId)} rule results`} segments={segs} height={8} />
              </li>
            );
          })}
        </ul>
      </div>
      <div className="rounded-[var(--radius-card)] border border-border bg-surface p-4 shadow-[var(--shadow-card)]">
        <div className="mb-3 text-[13px] font-semibold text-ink">{blockers.length} blockers before commitment</div>
        <StackedBar label="Blockers by severity" segments={sev} height={12} />
        <div className="mt-3"><Legend items={sev} /></div>
      </div>
    </div>
  );
}
