/**
 * Shared Project / Scenario / Version Context Header for Package 04 pages
 * (§4.1, §5.2, NFR-018, NFR-035). Includes an unsaved-draft guard before
 * switching project or scenario when dirty drafts exist.
 */
import { useState } from 'react';
import { AlertCircle, Layers } from 'lucide-react';
import type { Role } from '@/contracts/domain';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { Dialog } from '@/components/ui/Dialog';

export interface ProjectContextHeaderProps {
  projectId: string;
  projectName: string;
  scenarioId: string;
  scenarioRevision: number;
  scenarioStatus: 'DRAFT' | 'APPROVED_DEMO' | 'INSTALLED_SIMULATED';
  availableScenarios?: { id: string; label: string }[];
  onSelectScenario?: (scenarioId: string) => void;
  role: Role;
  hasUnsavedDraft?: boolean;
  staleNotice?: string | null;
  dataAsOf?: string;
}

export function ProjectContextHeader({
  projectId,
  projectName,
  scenarioId,
  scenarioRevision,
  scenarioStatus,
  availableScenarios,
  onSelectScenario,
  role,
  hasUnsavedDraft = false,
  staleNotice,
  dataAsOf = '2026-12-05',
}: ProjectContextHeaderProps) {
  const [pendingScenario, setPendingScenario] = useState<string | null>(null);

  const handleScenarioChange = (nextId: string) => {
    if (nextId === scenarioId || !onSelectScenario) return;
    if (hasUnsavedDraft) {
      setPendingScenario(nextId);
      return;
    }
    onSelectScenario(nextId);
  };

  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border bg-surface px-4 py-3">
        <div className="flex flex-wrap items-center gap-2">
          <Layers size={16} className="text-accent" aria-hidden="true" />
          <span className="text-sm font-semibold text-ink">{projectName}</span>
          <Badge tone="neutral">{projectId}</Badge>
          <Badge tone={scenarioStatus === 'APPROVED_DEMO' ? 'success' : scenarioStatus === 'INSTALLED_SIMULATED' ? 'sim' : 'info'}>
            {scenarioId} · rev {scenarioRevision} ({scenarioStatus})
          </Badge>
          {hasUnsavedDraft && <Badge tone="warning">Unsaved draft</Badge>}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {availableScenarios && availableScenarios.length > 0 && onSelectScenario && (
            <label className="flex items-center gap-1.5 text-xs text-muted">
              <span>Scenario:</span>
              <select
                aria-label="Select scenario"
                value={scenarioId}
                onChange={(e) => handleScenarioChange(e.target.value)}
                className="rounded-md border border-border-strong bg-surface px-2 py-1 text-xs font-medium text-ink"
              >
                {availableScenarios.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.label}
                  </option>
                ))}
              </select>
            </label>
          )}
          <Badge tone="neutral">Role: {role}</Badge>
          <Badge tone="sim">Fixture as of {dataAsOf}</Badge>
        </div>
      </div>

      {staleNotice && (
        <div className="flex items-start gap-2 rounded-lg border border-warning/40 bg-warning-soft px-3 py-2 text-xs text-ink" role="status">
          <AlertCircle size={15} className="mt-0.5 shrink-0 text-warning" />
          <span>
            <strong className="text-warning">Review required: </strong>
            {staleNotice}
          </span>
        </div>
      )}

      <Dialog
        open={pendingScenario !== null}
        onClose={() => setPendingScenario(null)}
        size="sm"
        title="Unsaved draft changes"
        description="Switching scenarios will leave your current unsaved draft edits unapplied. Continue?"
        footer={
          <>
            <Button variant="ghost" onClick={() => setPendingScenario(null)}>
              Stay on {scenarioId}
            </Button>
            <Button
              variant="primary"
              onClick={() => {
                if (pendingScenario && onSelectScenario) onSelectScenario(pendingScenario);
                setPendingScenario(null);
              }}
            >
              Switch to {pendingScenario}
            </Button>
          </>
        }
      />
    </div>
  );
}
