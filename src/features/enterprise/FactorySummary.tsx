/**
 * Compact summary of the factory selected on the enterprise map, with the
 * factory-bound "Open Studio" action. States are truthful: a factory without
 * a supported model says so instead of borrowing another factory's model.
 */
import { InfoTip } from '@/components/ui/InfoTip';
import { useNavigate } from 'react-router-dom';
import { Box, Building2, ChevronDown, ClipboardCheck, History, LandPlot, ScanEye, X } from 'lucide-react';
import type { SiteDesign } from '@/features/gis/useSiteDesign';
import { MonthlyEnergyChart } from '@/features/gis/MonthlyEnergyChart';
import { SOLAR_LABEL, STATE_LABEL, type Factory } from '@/domain/enterprise/factories';
import { useProjects } from '@/stores/projects';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';

const STUDIO_LABEL: Record<Factory['studio'], string> = {
  INTERACTIVE: 'Interactive 3D Studio',
  PREVIEW: '3D preview only (read-only)',
  UNAVAILABLE: 'No building model',
};

export function FactorySummary({ factory, onClose, design, onZoomRoof }: { factory: Factory; onClose: () => void; design?: SiteDesign | null; onZoomRoof?: () => void }) {
  const navigate = useNavigate();
  const setActive = useProjects((s) => s.setActive);
  const Icon = factory.state === 'PLANNED' ? LandPlot : Building2;
  const go = (to: string, projectId: string | null) => {
    if (projectId) setActive(projectId);
    navigate(to);
  };

  const k = design?.kpis ?? null;
  return (
    <section aria-label="Selected factory" className="solar-factory-card flex max-h-full flex-col overflow-hidden rounded-[var(--radius-card)] border border-border bg-surface shadow-pop">
      {/* Header: factory code, status chips, close */}
      <header className="flex items-start gap-2.5 border-b border-border px-4 py-3">
        <span className="mt-0.5 grid h-8 w-8 shrink-0 place-items-center rounded-lg bg-accent-soft text-accent-strong">
          <Icon size={16} />
        </span>
        <div className="min-w-0 flex-1">
          <h2 className="truncate text-[15px] font-semibold leading-tight text-ink" title={factory.name}>{factory.code}</h2>
          <div className="mt-1 flex flex-wrap gap-1">
            <Badge tone={factory.state === 'PLANNED' ? 'info' : 'accent'}>{STATE_LABEL[factory.state]}</Badge>
            <Badge>{SOLAR_LABEL[factory.solar]}</Badge>
          </div>
        </div>
        <button type="button" aria-label="Close factory summary" onClick={onClose} className="rounded-md p-1 text-subtle hover:bg-surface-sunken hover:text-ink">
          <X size={16} />
        </button>
      </header>

      <div className="min-h-0 flex-1 overflow-y-auto px-4 py-3 text-[13px]">
        {/* Key numbers first */}
        {design && (
          <section aria-label="Site design">
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-[11px] font-semibold uppercase tracking-wide text-subtle">Site design</h3>
              {onZoomRoof && (
                <button type="button" onClick={onZoomRoof} className="inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 text-[12px] font-medium text-accent-strong hover:bg-accent-soft">
                  <ScanEye size={13} /> Zoom to roof
                </button>
              )}
            </div>
            {k ? (
              <dl className="mt-1.5 grid grid-cols-2 gap-1.5">
                <Stat k="Size" v={`${k.kwp.toLocaleString(undefined, { maximumFractionDigits: 1 })} kWp`} hint={`${k.panels} panels`} />
                <Stat k="Production" v={`${Math.round(k.annualKwh / 1000).toLocaleString()} MWh/yr`} hint="Assumed specific yield" />
                <Stat k="Demand offset" v={`${(k.offset * 100).toFixed(1)}%`} hint="Share of synthetic annual demand" />
                <Stat k="Solar access" v={design.access == null ? '—' : `${(design.access * 100).toFixed(1)}%`} hint="Modelled geometric sun-path access" />
              </dl>
            ) : (
              <p className="mt-1.5 text-[12px] text-muted">3D model only</p>
            )}
          </section>
        )}

        {/* Monthly chart always visible; details folded away */}
        {k && k.panels > 0 && (
          <section aria-label="Monthly production" className="mt-3 border-t border-border pt-3">
            <MonthlyEnergyChart data={k.monthly} />
          </section>
        )}
        <Fold title="Details">
          <dl className="divide-y divide-border">
            <Item k="Lifecycle" v={factory.lifecycle} />
            <Item k="Studio" v={STUDIO_LABEL[factory.studio]} />
            <Item k="Location" v={factory.locationLabel} />
            {factory.projectId && <Item k="Record" v={`${factory.projectId}${factory.historyProjectIds.length ? ` · history ${factory.historyProjectIds.join(', ')}` : ''}`} />}
            {design?.panelSource && <Item k="Panels" v={design.panelSource} />}
          </dl>
          <div className="mt-2 flex items-center gap-1 text-[11px] text-subtle">
            Data source
            <InfoTip>
              {factory.provenanceNote}
              {factory.studio !== 'INTERACTIVE' && ` ${factory.studioNote}`}
              {k && ` ${design?.geo?.resource.label ?? ''} Solar access is a geometric sun-path model; no weather, diffuse light or LIDAR.`}
            </InfoTip>
          </div>
        </Fold>
      </div>

      {/* Actions stay visible */}
      <footer className="flex flex-col gap-1.5 border-t border-border px-4 py-3">
        <Button
          variant={factory.studio === 'INTERACTIVE' ? 'primary' : 'secondary'}
          icon={<Box size={15} />}
          onClick={() => go(`/app/factories/${factory.id}/studio`, factory.projectId)}
        >
          Open Studio{factory.studio === 'INTERACTIVE' ? '' : factory.studio === 'PREVIEW' ? ' (preview)' : ' (unavailable)'}
        </Button>
        {(factory.projectId || factory.historyProjectIds.length > 0) && (
          <div className="flex flex-wrap gap-1.5 [&>button]:min-w-0">
            {factory.projectId && (
              <Button size="sm" variant="ghost" className="flex-1" icon={<ClipboardCheck size={14} />} onClick={() => go(`/app/projects/${factory.projectId}/assessment`, factory.projectId)}>
                Assessment
              </Button>
            )}
            {factory.historyProjectIds.map((h) => (
              <Button key={h} size="sm" variant="ghost" className="flex-1" icon={<History size={14} />} title="Monitoring history (simulated)" onClick={() => go(`/app/projects/${h}/monitor`, h)}>
                Monitoring
              </Button>
            ))}
          </div>
        )}
      </footer>
    </section>
  );
}

function Item({ k, v }: { k: string; v: string }) {
  return (
    <div className="flex justify-between gap-3 py-1.5">
      <dt className="shrink-0 text-muted">{k}</dt>
      <dd className="text-right text-ink">{v}</dd>
    </div>
  );
}

function Fold({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <details className="group mt-3 border-t border-border pt-2">
      <summary className="flex cursor-pointer list-none items-center justify-between py-1 text-[12.5px] font-medium text-ink [&::-webkit-details-marker]:hidden">
        {title}
        <ChevronDown size={15} className="text-subtle transition-transform group-open:rotate-180" aria-hidden="true" />
      </summary>
      <div className="pt-1">{children}</div>
    </details>
  );
}

function Stat({ k, v, hint }: { k: string; v: string; hint: string }) {
  return (
    <div className="rounded-md bg-surface-sunken px-2.5 py-1.5" title={hint}>
      <dt className="text-[10.5px] text-subtle">{k}</dt>
      <dd className="text-[14px] font-semibold tabular-nums text-ink">{v}</dd>
    </div>
  );
}
