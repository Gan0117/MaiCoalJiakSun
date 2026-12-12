/**
 * Right-hand "selected site" panel for map features that are not one of the
 * enterprise factories, and for user-drawn sites: site facts with evidence,
 * public reference cards (never presented as participants), missing
 * evidence, and the call to action into assessment.
 */
import { useNavigate } from 'react-router-dom';
import { ArrowRight, Building2, CircleAlert, LandPlot, MapPin, Trash2, X } from 'lucide-react';
import type { DrawnSite } from '@/stores/gis';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { EvidenceBadge, simulatedGeometryInfo } from '@/components/evidence/EvidenceBadge';
import type { MapFeature } from '../data/mapFeatures';
import { SITE_DETAILS } from '../data/sites';

const UNKNOWN = 'Unknown';

function Row({ label, value, badge }: { label: string; value: string; badge?: React.ReactNode }) {
  return (
    <div className="flex items-center justify-between gap-3 py-1.5 text-[13px]">
      <span className="text-muted">{label}</span>
      <span className="flex items-center gap-1.5 text-right font-medium text-ink">
        {value}
        {badge}
      </span>
    </div>
  );
}

export function SitePanel({
  feature,
  drawn,
  onClose,
  onCreateFromDrawn,
  onRemoveDrawn,
}: {
  feature: MapFeature | null;
  drawn: DrawnSite | null;
  onClose: () => void;
  onCreateFromDrawn: (d: DrawnSite) => void;
  onRemoveDrawn: (id: string) => void;
}) {
  const navigate = useNavigate();
  const site = feature?.siteId ? (SITE_DETAILS[feature.siteId] ?? null) : null;

  if (drawn) {
    return (
      <PanelShell title={drawn.label} eyebrow="User-drawn site" icon={<MapPin size={16} />} onClose={onClose}>
        <Row
          label="Area (planar estimate)"
          value={`${drawn.areaM2.toLocaleString()} m²`}
          badge={<EvidenceBadge compact evidence={{ quality: 'ESTIMATED', origin: 'USER', sourceLabel: 'Drawn on map by user', limitations: ['Planar approximation; not a cadastral survey.'] }} />}
        />
        <Row label="Vertices" value={String(drawn.ring.length - 1)} />
        <p className="mt-2 text-xs text-muted">Ownership, zoning and flood status are unknown until you provide documents or an authorised GIS source.</p>
        <div className="mt-4 flex flex-col gap-2">
          <Button variant="primary" icon={<ArrowRight size={15} />} onClick={() => onCreateFromDrawn(drawn)}>
            Create project from this site
          </Button>
          <Button variant="ghost" icon={<Trash2 size={15} />} onClick={() => onRemoveDrawn(drawn.id)}>
            Remove drawn site
          </Button>
        </div>
      </PanelShell>
    );
  }

  if (!feature) {
    return (
      <PanelShell title="Selected site" eyebrow="Explore" icon={<MapPin size={16} />}>
        <p className="text-[13px] text-muted">No site selected.</p>
        <ul className="mt-3 space-y-1.5 text-xs text-subtle">
          <li>• Click a green building (existing factory) or amber plot (future development).</li>
          <li>• Use the pencil tool to draw your own site boundary.</li>
          <li>• Hold the multi-select tool to compare several sites.</li>
        </ul>
      </PanelShell>
    );
  }

  const isFuture = feature.mode === 'FUTURE' || feature.layer === 'development-plots' || feature.layer === 'proposed-developments';
  const Icon = isFuture ? LandPlot : Building2;

  return (
    <PanelShell title={feature.name} eyebrow={isFuture ? 'Future development plot' : 'Existing building'} icon={<Icon size={16} />} onClose={onClose}>
      <div className="mb-3 flex flex-wrap gap-1.5">
        <Badge tone="sim">Geometry {feature.geometryStatus.toLowerCase()}</Badge>
        <Badge tone={isFuture ? 'info' : 'accent'}>{isFuture ? 'Future development' : 'Existing business'}</Badge>
      </div>

      <Row
        label="Footprint / plot area"
        value={feature.areaM2 == null ? UNKNOWN : `${feature.areaM2.toLocaleString()} m²`}
        badge={<EvidenceBadge compact evidence={simulatedGeometryInfo(feature.sourceLabel)} />}
      />
      {feature.heightM != null && <Row label="Height" value={`${feature.heightM.toLocaleString()} m`} badge={<EvidenceBadge compact evidence={simulatedGeometryInfo(feature.sourceLabel)} />} />}
      {Object.entries(feature.props)
        .slice(0, 3)
        .map(([k, v]) => (
          <Row key={k} label={k} value={v == null ? UNKNOWN : String(v)} />
        ))}

      {site && (
        <>
          <div className="mt-3 border-t border-border pt-3">
            <Row
              label="Roof usable area"
              value={site.roofUsableAreaM2.value == null ? UNKNOWN : `${site.roofUsableAreaM2.value.toLocaleString()} m²`}
              badge={<EvidenceBadge compact evidence={site.roofUsableAreaM2.evidence} />}
            />
            <Row label="Industry" value={site.industry.value ?? UNKNOWN} badge={<EvidenceBadge compact evidence={site.industry.evidence} />} />
            <Row label="Ownership" value={site.ownership.value ?? UNKNOWN} badge={<EvidenceBadge compact evidence={site.ownership.evidence} />} />
            <p className="mt-1 text-xs text-subtle">{site.relatedAuthority}</p>
          </div>

          <div className="mt-3 space-y-2">
            {site.publicReferences.map((r) => (
              <div key={r.name} className="rounded-xl border border-border bg-surface-sunken p-3">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[13px] font-semibold text-ink">{r.name}</span>
                  <Badge tone="neutral">Public reference</Badge>
                </div>
                <p className="mt-1 text-xs text-muted">{r.detail}</p>
                <p className="mt-1 text-[11px] text-subtle">
                  {r.source} · {r.disclaimer}
                </p>
              </div>
            ))}
          </div>

          {site.missingEvidence.length > 0 && (
            <div className="mt-3 rounded-xl border border-[#f6dd98] bg-warning-soft p-3">
              <div className="flex items-center gap-1.5 text-xs font-semibold text-warning">
                <CircleAlert size={14} /> Missing evidence
              </div>
              <ul className="mt-1.5 space-y-1 text-xs text-ink">
                {site.missingEvidence.map((m) => (
                  <li key={m}>• {m}</li>
                ))}
              </ul>
            </div>
          )}
        </>
      )}

      <div className="mt-4 flex flex-col gap-2">
        {feature.projectId && (
          <Button variant="primary" icon={<ArrowRight size={15} />} onClick={() => navigate('/app/assessment')}>
            {isFuture ? 'Assess as future development' : 'Start assessment'}
          </Button>
        )}
        {isFuture && <p className="text-[11px] text-subtle">Future mode never requires an electricity bill.</p>}
      </div>
    </PanelShell>
  );
}

function PanelShell({ title, eyebrow, icon, onClose, children }: { title: string; eyebrow: string; icon: React.ReactNode; onClose?: () => void; children: React.ReactNode }) {
  return (
    <section aria-label="Selected site" className="flex max-h-full flex-col overflow-hidden rounded-[var(--radius-card)] border border-border bg-surface shadow-pop xl:rounded-none xl:border-0 xl:shadow-none">
      <header className="flex items-start gap-2.5 border-b border-border px-4 py-3">
        <span className="mt-0.5 grid h-8 w-8 shrink-0 place-items-center rounded-lg bg-accent-soft text-accent-strong">{icon}</span>
        <div className="min-w-0 flex-1">
          <div className="text-[11px] font-medium uppercase tracking-wide text-subtle">{eyebrow}</div>
          <h2 className="truncate text-sm font-semibold text-ink">{title}</h2>
        </div>
        {onClose && (
          <button type="button" aria-label="Close panel" onClick={onClose} className="rounded-md p-1 text-subtle hover:bg-surface-sunken hover:text-ink">
            <X size={16} />
          </button>
        )}
      </header>
      <div className="min-h-0 flex-1 overflow-y-auto px-4 py-3">{children}</div>
    </section>
  );
}
