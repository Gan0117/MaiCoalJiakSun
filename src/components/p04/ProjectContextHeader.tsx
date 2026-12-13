/**
 * Shared Project / Scenario / Version Context Header for Package 04 pages
 * (§4.1, §5.2, NFR-018, NFR-035). Includes an unsaved-draft guard before
 * switching project or scenario when dirty drafts exist.
 */
import { useState } from 'react';
import type React from 'react';
import { AlertCircle } from 'lucide-react';
import type { Role } from '@/contracts/domain';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { Dialog } from '@/components/ui/Dialog';
import { InfoTip } from '@/components/ui/InfoTip';
import { humanize } from '@/lib/humanize';

const STATUS_LABEL: Record<ProjectContextHeaderProps['scenarioStatus'], string> = {
  DRAFT: 'Draft',
  APPROVED_DEMO: 'Approved',
  INSTALLED_SIMULATED: 'Installed (simulated)',
};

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
  /** Page title. Rendered like every other page header. */
  title?: string;
  /** Explanation of the page, shown behind an (i). */
  info?: string;
  /** Extra page actions placed next to the scenario picker. */
  actions?: React.ReactNode;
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
  title,
  info,
  actions,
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
    <div className="mb-2 space-y-2">
      {/* Same layout as PageHeader: chips, title, actions on the right. */}
      <header className="flex flex-col gap-3 sm:flex-row sm:flex-wrap sm:items-start sm:justify-between sm:gap-4">
        <div className="min-w-0 flex-1">
          <div className="mb-1.5 flex flex-wrap items-center gap-2">
            <Badge tone="neutral">{projectName}</Badge>
            <Badge tone={scenarioStatus === 'APPROVED_DEMO' ? 'success' : scenarioStatus === 'INSTALLED_SIMULATED' ? 'sim' : 'info'}>
              {scenarioId} · rev {scenarioRevision} · {STATUS_LABEL[scenarioStatus]}
            </Badge>
            {hasUnsavedDraft && <Badge tone="warning">Unsaved draft</Badge>}
            <InfoTip size={13}>Project {projectId} · data as of {dataAsOf} · viewing as {humanize(role)}</InfoTip>
          </div>
          {title && (
            <h1 className="flex items-center gap-2 text-xl font-bold tracking-tight text-ink sm:text-2xl">
              <span className="min-w-0">{title}</span>
              {info && <InfoTip size={16}>{info}</InfoTip>}
            </h1>
          )}
        </div>

        <div className="flex min-w-0 max-w-full flex-wrap items-center gap-2">
          {availableScenarios && availableScenarios.length > 0 && onSelectScenario && (
            <label className="flex items-center gap-1.5 text-xs text-muted">
              <span>Scenario</span>
              <select
                aria-label="Select scenario"
                value={scenarioId}
                onChange={(e) => handleScenarioChange(e.target.value)}
                className="h-9 min-w-0 max-w-full rounded-md border border-border-strong bg-surface px-2.5 text-[13px] font-medium text-ink"
              >
                {availableScenarios.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.label}
                  </option>
                ))}
              </select>
            </label>
          )}
          {actions}
        </div>
      </header>

      {staleNotice && (
        <div className="flex items-start gap-2 rounded-lg border border-warning/40 bg-warning-soft px-3 py-2 text-xs text-ink" role="status">
          <AlertCircle size={15} className="mt-0.5 shrink-0 text-warning" />
          <span className="flex items-center gap-1">
            <strong className="text-warning">Review required</strong>
            <InfoTip size={12}>{staleNotice}</InfoTip>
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
