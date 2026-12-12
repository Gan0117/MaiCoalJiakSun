/**
 * Compact summary of the factory selected on the enterprise map, with the
 * factory-bound "Open Studio" action. States are truthful: a factory without
 * a supported model says so instead of borrowing another factory's model.
 */
import { useNavigate } from 'react-router-dom';
import { Box, Building2, ChevronDown, ClipboardCheck, History, LandPlot, PencilRuler, RotateCcw, ScanEye, SunMedium, Trash2, View, X } from 'lucide-react';
import { CAPACITY_METHOD, type SiteFigures } from '@/domain/sites/siteFigures';
import { SOLAR_LABEL, STATE_LABEL, type Factory } from '@/domain/enterprise/factories';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import type { SiteDesign } from '../data/siteDesign';
import { MonthlyEnergyChart } from './MonthlyEnergyChart';

const STUDIO_LABEL: Record<Factory['studio'], string> = {
  INTERACTIVE: 'Interactive 3D Studio',
  PREVIEW: '3D preview only (read-only)',
  UNAVAILABLE: 'No building model',
};

/** Building height control for the Site Editor shadow check. */
export interface HeightCheck {
  value: number;
  /** Height as recorded, to reset to. */
  base: number;
  onChange: (m: number) => void;
  onReset: () => void;
}

export function FactorySummary({
  factory,
  onClose,
  design,
  onZoomRoof,
  height,
  onRemove,
  site,
  onEditSite,
}: {
  factory: Factory;
  onClose: () => void;
  design?: SiteDesign | null;
  onZoomRoof?: () => void;
  height?: HeightCheck | null;
  onRemove?: () => void;
  /** Land, footprint and capacity figures for a site without a roof layout. */
  site?: SiteFigures | null;
  onEditSite?: () => void;
}) {
  const navigate = useNavigate();
  const userDrawn = factory.provenance === 'USER_DRAFT';
  const assessable = Boolean(factory.projectId) || userDrawn;
  const Icon = factory.state === 'PLANNED' ? LandPlot : Building2;

  const k = design?.kpis ?? null;
  const planned = factory.state === 'PLANNED';
  const m2 = (v: number | null) => (v == null ? '—' : `${v.toLocaleString()} m²`);
  return (
    <section aria-label="Selected factory" className="solar-factory-card flex max-h-full flex-col overflow-hidden rounded-[var(--radius-card)] border border-border bg-surface shadow-pop">
      {/* Header: factory code, status chips, close */}
      <header className="flex items-start gap-2.5 border-b border-border px-4 py-3">
        <span className="mt-0.5 grid h-8 w-8 shrink-0 place-items-center rounded-lg bg-accent-soft text-accent-strong">
          <Icon size={16} />
        </span>
        <div className="min-w-0 flex-1">
          <h2 className="truncate text-[15px] font-semibold leading-tight text-ink" title={factory.name}>
            {factory.code}
          </h2>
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
        {/* Site figures: one summary, no tiles. Land as the headline, a bar showing how much of it
            the building covers, then a few plain rows. */}
        {site && (
          <section aria-label="Site figures">
            <h3 className="text-[11px] font-semibold uppercase tracking-wide text-subtle">{planned ? 'Planned development' : 'Site'}</h3>
            <p className="mt-1.5 flex items-baseline gap-1.5">
              <span className="text-[20px] font-semibold leading-none tabular-nums text-ink">{m2(site.landM2)}</span>
              <span className="text-[12px] text-muted">land</span>
            </p>
            {/* Coverage: label and value on one line, the bar underneath */}
            <div className="mt-3" title="Building footprint ÷ land area">
              <div className="flex items-baseline justify-between text-[12px]">
                <span className="text-muted">Site coverage</span>
                <span className="font-semibold tabular-nums text-ink">{site.coverage == null ? '—' : `${Math.round(site.coverage * 100)}%`}</span>
              </div>
              <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-surface-sunken" aria-hidden="true">
                <div className="h-full rounded-full bg-[#b5762a]" style={{ width: `${Math.min(100, Math.round((site.coverage ?? 0) * 100))}%` }} />
              </div>
            </div>
            {/* Plain rows: label left, value right, all on one baseline */}
            <div className="mt-2.5 space-y-1 text-[12px]">
              <Row k={planned ? 'Proposed footprint' : 'Footprint'} v={m2(site.footprintM2)} />
              <Row k={planned ? 'Proposed height' : 'Height'} v={site.heightM == null ? '—' : `${site.heightM} m`} />
              <Row k="Model" v="Conceptual" hint={userDrawn ? 'Conceptual massing, user-defined' : 'Conceptual massing from the planning record'} />
              {!k && (
                <Row
                  k="Est. rooftop solar"
                  v={site.capacityKwp == null ? 'Draw the building' : `≈ ${site.capacityKwp.toLocaleString()} kWp`}
                  hint={CAPACITY_METHOD}
                  strong
                />
              )}
            </div>
            {!k && site.capacityKwp != null && <p className="mt-1.5 text-[10.5px] leading-snug text-subtle">{CAPACITY_METHOD}</p>}
          </section>
        )}
        {/* Shadow check: change the building height and watch its shadow on the map */}
        {height && (
          <section aria-label="Shadow check" className="mt-3 border-t border-border pt-3">
            <div className="flex items-center justify-between gap-2">
              <h3 className="inline-flex items-center gap-1 text-[11px] font-semibold uppercase tracking-wide text-subtle">
                <SunMedium size={13} /> Shadow check
              </h3>
              {height.value !== height.base && (
                <button type="button" onClick={height.onReset} className="inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 text-[12px] font-medium text-accent-strong hover:bg-accent-soft">
                  <RotateCcw size={12} /> {height.base} m
                </button>
              )}
            </div>
            <label className="mt-1.5 block">
              <span className="flex items-baseline justify-between text-[12px] text-muted">
                Building height <strong className="text-[14px] font-semibold text-ink">{height.value} m</strong>
              </span>
              <input
                type="range"
                min={3}
                max={60}
                step={1}
                value={height.value}
                onChange={(e) => height.onChange(Number(e.target.value))}
                className="mt-1 w-full accent-[#45977e]"
              />
            </label>
            <p className="text-[11px] leading-snug text-subtle">
              {userDrawn ? 'Saved as this building’s height. ' : 'Scenario only: the recorded height is unchanged. '}
              Use the time bar to see where the shadow falls through the day.
            </p>
          </section>
        )}

        {/* Key numbers first */}
        {design && (
          <section aria-label="Site design" className={site || height ? 'mt-3 border-t border-border pt-3' : undefined}>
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
              <p className="mt-1.5 text-[12px] text-muted">3D model only: no roof geometry, so no panel layout or production.</p>
            )}
          </section>
        )}
        {factory.studio !== 'INTERACTIVE' && !(site && !design) && <p className="mt-2 rounded-lg bg-surface-sunken px-2.5 py-2 text-[12px] text-muted">{factory.studioNote}</p>}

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
          <p className="mt-2 text-[11px] leading-snug text-subtle">
            {factory.provenanceNote}
            {k && ` ${design?.resource?.label ?? ''} Solar access is a geometric sun-path model; no weather, diffuse light or LIDAR.`}
          </p>
        </Fold>
      </div>

      {/* Actions stay visible */}
      <footer className="flex flex-col gap-1.5 border-t border-border px-4 py-3">
        {planned && factory.studio === 'UNAVAILABLE' ? (
          // The proposed building in its 3D surroundings; not connected yet.
          <Button variant="secondary" icon={<View size={15} />} disabled title="The 3D environment is not connected yet">
            View proposed environment · soon
          </Button>
        ) : (
          <Button
            data-tour="open-studio"
            variant={factory.studio === 'INTERACTIVE' ? 'primary' : 'secondary'}
            icon={<Box size={15} />}
            disabled={factory.studio === 'UNAVAILABLE'}
            title={factory.studio === 'UNAVAILABLE' ? 'No building model yet' : undefined}
            onClick={() => navigate('/app/studio')}
          >
            Open Studio{factory.studio === 'INTERACTIVE' ? '' : factory.studio === 'PREVIEW' ? ' (preview)' : ' (unavailable)'}
          </Button>
        )}
        {onEditSite && (
          <Button size="sm" variant="secondary" icon={<PencilRuler size={14} />} onClick={onEditSite}>
            Edit site parameters
          </Button>
        )}
        {(assessable || factory.historyProjectIds.length > 0) && (
          <div className="flex gap-1.5">
            {assessable && (
              <Button
                size="sm"
                variant={userDrawn ? 'secondary' : 'ghost'}
                className="flex-1"
                icon={<ClipboardCheck size={14} />}
                onClick={() => navigate('/app/assessment', { state: { factoryId: factory.id } })}
              >
                {userDrawn ? (planned ? 'Assess solar potential' : 'Start assessment') : 'Assessment'}
              </Button>
            )}
            {factory.historyProjectIds.map((h) => (
              <Button key={h} size="sm" variant="ghost" className="flex-1" icon={<History size={14} />} title="Monitoring history (simulated)" onClick={() => navigate('/app/monitor')}>
                Monitoring
              </Button>
            ))}
          </div>
        )}
        {onRemove && (
          <Button size="sm" variant="ghost" icon={<Trash2 size={14} />} onClick={onRemove}>
            Remove this factory
          </Button>
        )}
      </footer>
    </section>
  );
}

function Row({ k, v, hint, strong }: { k: string; v: string; hint?: string; strong?: boolean }) {
  return (
    <div className="flex items-baseline justify-between gap-3" title={hint}>
      <span className="text-muted">{k}</span>
      <span className={strong ? 'font-semibold tabular-nums text-accent-strong' : 'tabular-nums text-ink'}>{v}</span>
    </div>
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
