import { useState } from 'react';
import { AlertTriangle, CheckCircle2, ChevronDown, ChevronRight, ExternalLink, HelpCircle, XCircle } from 'lucide-react';
import type { PolicyRuleStatus, PolicyRuleTrace } from '@/domain/policy/evaluation';
import { Badge, type Tone } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';

const STATUS_META: Record<PolicyRuleStatus, { tone: Tone; label: string; Icon: typeof CheckCircle2 }> = {
  FAIL: { tone: 'danger', label: 'Fail', Icon: XCircle },
  UNKNOWN: { tone: 'warning', label: 'Insufficient evidence', Icon: HelpCircle },
  CONDITIONAL: { tone: 'info', label: 'Conditional', Icon: AlertTriangle },
  PASS: { tone: 'success', label: 'Pass', Icon: CheckCircle2 },
};

const ORDER: Record<PolicyRuleStatus, number> = { FAIL: 0, UNKNOWN: 1, CONDITIONAL: 2, PASS: 3 };

export function CapacitySummary({
  acCapacityKw,
  networkCapKwac,
}: {
  acCapacityKw: number | null;
  networkCapKwac: number | null;
}) {
  if (acCapacityKw === null && networkCapKwac === null) return null;
  const bothKnown = acCapacityKw !== null && networkCapKwac !== null && networkCapKwac > 0;
  const pct = bothKnown ? Math.min(100, Math.round((acCapacityKw / networkCapKwac) * 100)) : null;
  const exceeded = bothKnown && acCapacityKw > networkCapKwac;

  return (
    <div className="rounded-lg border border-border bg-surface-sunken px-3.5 py-3">
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
        <span className="font-medium text-ink">AC capacity vs network limit</span>
        <span className="font-mono text-muted">
          {acCapacityKw !== null ? `${acCapacityKw} kWac` : 'Unknown'} / {networkCapKwac !== null ? `${networkCapKwac} kWac cap` : 'Unknown cap'}
        </span>
      </div>
      {pct !== null ? (
        <div className="mt-2">
          <div className="h-2 w-full overflow-hidden rounded-full bg-border">
            <div
              className={`h-full transition-all ${exceeded ? 'bg-danger' : 'bg-accent'}`}
              style={{ width: `${pct}%` }}
            />
          </div>
          <p className="mt-1 text-[11.5px] text-muted">
            {exceeded ? 'Proposed AC capacity exceeds verified network cap.' : `${pct}% of declared network limit.`}
          </p>
        </div>
      ) : (
        <p className="mt-1 text-[11.5px] text-muted">Network cap or AC capacity is not fully verified; no utilisation bar is assumed.</p>
      )}
    </div>
  );
}

export function PolicyChecks({ rules }: { rules: PolicyRuleTrace[] }) {
  const [showPassed, setShowPassed] = useState(false);
  const [expandedRule, setExpandedRule] = useState<string | null>(null);

  const sorted = [...rules].sort((a, b) => ORDER[a.status] - ORDER[b.status]);
  const attention = sorted.filter((r) => r.status !== 'PASS');
  const passed = sorted.filter((r) => r.status === 'PASS');

  const renderRule = (rule: PolicyRuleTrace) => {
    const meta = STATUS_META[rule.status];
    const Icon = meta.Icon;
    const isOpen = expandedRule === rule.ruleId;

    return (
      <div key={rule.ruleId} className="rounded-lg border border-border bg-surface px-3.5 py-2.5">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2">
              <Badge tone={meta.tone} icon={<Icon size={12} />}>
                {meta.label}
              </Badge>
              <span className="text-[13px] font-medium text-ink">{rule.explanation}</span>
            </div>
            {rule.requiredEvidence.length > 0 && rule.status !== 'PASS' && (
              <p className="mt-1 text-xs text-muted">
                Required evidence: <span className="text-ink">{rule.requiredEvidence.join(', ')}</span>
              </p>
            )}
          </div>
          <Button
            size="sm"
            variant="ghost"
            onClick={() => setExpandedRule(isOpen ? null : rule.ruleId)}
            aria-expanded={isOpen}
          >
            {isOpen ? 'Hide trace' : 'Rule trace'}
          </Button>
        </div>

        {isOpen && (
          <dl className="mt-2.5 grid grid-cols-1 gap-x-4 gap-y-1.5 border-t border-border pt-2.5 text-xs sm:grid-cols-2">
            <div>
              <dt className="text-muted">Rule / Version ID</dt>
              <dd className="font-mono text-ink">
                {rule.ruleId} · {rule.versionId}
              </dd>
            </div>
            <div>
              <dt className="text-muted">Authority</dt>
              <dd className="text-ink">{rule.authority}</dd>
            </div>
            <div>
              <dt className="text-muted">Actual input</dt>
              <dd className="font-mono text-ink">{rule.actual}</dd>
            </div>
            <div>
              <dt className="text-muted">Expected condition</dt>
              <dd className="font-mono text-ink">{rule.expected}</dd>
            </div>
            {rule.sourceUrl && (
              <div className="sm:col-span-2">
                <a
                  href={rule.sourceUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1 text-accent-strong hover:underline"
                >
                  Reference source <ExternalLink size={12} />
                </a>
              </div>
            )}
          </dl>
        )}
      </div>
    );
  };

  return (
    <div className="space-y-2.5">
      {attention.length === 0 ? (
        <p className="text-[13px] text-muted">No failing, conditional, or missing-evidence rules in this programme.</p>
      ) : (
        attention.map(renderRule)
      )}

      {passed.length > 0 && (
        <div className="pt-1">
          <button
            type="button"
            onClick={() => setShowPassed((v) => !v)}
            className="inline-flex items-center gap-1.5 text-xs font-medium text-muted hover:text-ink"
          >
            {showPassed ? <ChevronDown size={14} /> : <ChevronRight size={14} />}
            Passed checks ({passed.length})
          </button>
          {showPassed && <div className="mt-2 space-y-2">{passed.map(renderRule)}</div>}
        </div>
      )}
    </div>
  );
}
