/**
 * Building view (image-2 style): left tool panel, 3D model, right
 * properties panel. Read-only foundation for P03 Energy Studio — editing,
 * drag-placement and shading simulation belong to P03.
 */
import { lazy, Suspense, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { ArrowLeft, Box, Eye, Grid3x3, Layers3, Move3d, PanelTop, ScanLine, SquareDashed, Sun, TriangleAlert } from 'lucide-react';
import { services } from '@/services';
import { useAsync } from '@/hooks/useAsync';
import { useSession } from '@/stores/session';
import { useProjects } from '@/stores/projects';
import { useFormat } from '@/i18n';
import { Button } from '@/components/ui/Button';
import { EvidenceBadge } from '@/components/evidence/EvidenceBadge';
import { datumInfo, simulatedGeometryInfo } from '@/components/evidence/evidenceInfo';
import { ErrorState, Skeleton } from '@/components/feedback/States';
import { cn } from '@/components/ui/cn';
import { useProjectList } from '@/features/projects/useProjectList';
import { useFactories } from '@/features/enterprise/useFactories';
import { factoryForProject } from '@/domain/enterprise/factories';
import { roofRectAreaM2, toSceneModel, type CameraPreset, type SceneToggles } from './buildingModel';

const Building3D = lazy(() => import('./Building3D'));

function hasWebGL(): boolean {
  try {
    const c = document.createElement('canvas');
    return !!(c.getContext('webgl2') || c.getContext('webgl'));
  } catch {
    return false;
  }
}

export default function BuildingView({ siteId, onClose, embedded = false }: { siteId: string; onClose?: () => void; embedded?: boolean }) {
  const f = useFormat();
  const navigate = useNavigate();
  const role = useSession((s) => s.role);
  const setActive = useProjects((s) => s.setActive);
  const { projects } = useProjectList();
  const geo = useAsync((_s) => services.getSiteGeometry(siteId), [siteId]);
  const site = useAsync((_s) => services.getSite(siteId, { role }), [siteId, role]);
  const [toggles, setToggles] = useState<SceneToggles>({ roofArea: true, panels: true, obstacles: true, neighbour: true });
  const [preset, setPreset] = useState<CameraPreset>('iso');
  const [nonce, setNonce] = useState(0);
  const webgl = useMemo(hasWebGL, []);
  const model = useMemo(() => (geo.data ? toSceneModel(geo.data) : null), [geo.data]);
  const project = projects.find((p) => p.siteId === siteId && !p.isUserCreated);
  // Only offer the jump when it leads somewhere new: preview-only factories already sit on their Studio page.
  const studioFactory = factoryForProject(useFactories(), project?.id);
  const canOpenStudio = !!project && (!studioFactory || studioFactory.studio === 'INTERACTIVE');

  const capacityKwp = geo.data && model ? (model.panelCount * geo.data.moduleW) / 1000 : null;
  const geomEvidence = simulatedGeometryInfo(geo.data?.kind === 'FUTURE' ? 'GEOM-B synthetic future building' : 'GEOM-A synthetic building');

  const tools: { key: keyof SceneToggles; label: string; icon: React.ReactNode; show: boolean }[] = [
    { key: 'roofArea', label: 'Usable roof area', icon: <SquareDashed size={16} />, show: true },
    { key: 'panels', label: 'Proposed PV panels', icon: <Grid3x3 size={16} />, show: true },
    { key: 'obstacles', label: 'Roof obstacles', icon: <TriangleAlert size={16} />, show: geo.data?.kind === 'EXISTING' },
    { key: 'neighbour', label: 'Neighbour block (shading)', icon: <Sun size={16} />, show: geo.data?.kind === 'FUTURE' },
  ];

  return (
    <div className={cn('z-30 flex flex-col bg-canvas', embedded ? 'relative h-full min-h-[480px]' : 'absolute inset-0')} role="dialog" aria-label="Building view">
      {/* Header */}
      <header className="flex items-center gap-3 border-b border-border bg-surface px-4 py-2.5">
        {onClose && (
          <Button size="sm" variant="ghost" icon={<ArrowLeft size={15} />} onClick={onClose}>
            Back to map
          </Button>
        )}
        <div className="min-w-0 flex-1">
          <div className="text-[11px] uppercase tracking-wide text-subtle">Building view</div>
          <h2 className="truncate text-sm font-semibold text-ink">{site.data?.site.name ?? 'Loading site…'}</h2>
        </div>
        <span className="hidden shrink-0 whitespace-nowrap text-xs text-subtle sm:inline">Synthetic geometry · read-only preview</span>
      </header>

      <div className="flex min-h-0 flex-1 max-md:flex-col max-md:overflow-y-auto">
        {/* Left tool panel */}
        <aside className="w-[220px] shrink-0 overflow-y-auto border-r border-border bg-surface p-3 max-md:w-full max-md:overflow-visible max-md:border-b max-md:border-r-0">
          <div className="mb-2 flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wide text-subtle">
            <Layers3 size={13} /> Layers
          </div>
          <div className="space-y-1">
            {tools
              .filter((x) => x.show)
              .map((x) => (
                <button
                  key={x.key}
                  type="button"
                  aria-pressed={toggles[x.key]}
                  onClick={() => setToggles((s) => ({ ...s, [x.key]: !s[x.key] }))}
                  className={cn(
                    'flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-left text-[13px] transition-colors',
                    toggles[x.key] ? 'bg-accent-soft font-medium text-accent-strong' : 'text-muted hover:bg-surface-sunken',
                  )}
                >
                  {x.icon}
                  <span className="flex-1">{x.label}</span>
                  <Eye size={13} className={toggles[x.key] ? 'opacity-100' : 'opacity-30'} />
                </button>
              ))}
          </div>

          <div className="mb-2 mt-5 flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wide text-subtle">
            <Move3d size={13} /> Camera
          </div>
          <div className="grid grid-cols-3 gap-1">
            {(
              [
                ['iso', 'Iso', <Box size={15} key="i" />],
                ['top', 'Top', <PanelTop size={15} key="t" />],
                ['front', 'Front', <ScanLine size={15} key="f" />],
              ] as const
            ).map(([k, label, icon]) => (
              <button
                key={k}
                type="button"
                aria-pressed={preset === k}
                onClick={() => (setPreset(k), setNonce((n) => n + 1))}
                className={cn('flex flex-col items-center gap-1 rounded-lg py-2 text-[11px]', preset === k ? 'bg-ink text-white' : 'bg-surface-sunken text-muted hover:text-ink')}
              >
                {icon}
                {label}
              </button>
            ))}
          </div>
          <p className="mt-3 text-[11px] leading-snug text-subtle">Drag to orbit · scroll to zoom · right-drag to pan.</p>

          {canOpenStudio && (
            <div className="mt-5 rounded-xl border border-dashed border-border-strong p-3 text-[12px] text-muted">
              Layout editing and shading analysis are available in <strong className="text-ink">Energy Studio</strong>.
            </div>
          )}
        </aside>

        {/* 3D canvas */}
        <div className="relative min-h-[320px] min-w-0 flex-1 max-md:shrink-0">
          {geo.status === 'error' ? (
            <div className="grid h-full place-items-center p-6">
              <ErrorState error={geo.error} onRetry={geo.reload} />
            </div>
          ) : !model ? (
            <div className="grid h-full place-items-center">
              <Skeleton className="h-64 w-[80%]" />
            </div>
          ) : !webgl ? (
            <div className="grid h-full place-items-center p-6 text-center text-sm text-muted">
              3D preview needs WebGL, which is unavailable in this browser. The properties on the right remain accurate.
            </div>
          ) : (
            <Suspense fallback={<Skeleton className="absolute inset-6" />}>
              <Building3D model={model} toggles={toggles} preset={preset} nonce={nonce} />
            </Suspense>
          )}
          {model && (
            <div className="pointer-events-none absolute bottom-3 left-3 flex flex-wrap gap-1.5">
              <span className="rounded-full bg-surface/90 px-2.5 py-1 text-[11px] text-ink shadow-card">
                {f.number(model.width)} × {f.number(model.depth)} × {f.number(model.height)} m
              </span>
              <span className="rounded-full bg-surface/90 px-2.5 py-1 text-[11px] text-ink shadow-card">{f.number(model.panelCount)} panels</span>
            </div>
          )}
        </div>

        {/* Right properties panel */}
        <aside className="w-[300px] shrink-0 overflow-y-auto border-l border-border bg-surface p-4 max-md:w-full max-md:overflow-visible max-md:border-l-0 max-md:border-t">
          <h3 className="text-[11px] font-semibold uppercase tracking-wide text-subtle">Properties</h3>
          {model && geo.data ? (
            <dl className="mt-2 divide-y divide-border text-[13px]">
              <Prop label="Building footprint" value={`${f.number(model.width * model.depth)} m²`} badge={<EvidenceBadge compact evidence={geomEvidence} />} />
              <Prop label="Height" value={`${f.number(model.height)} m`} badge={<EvidenceBadge compact evidence={geomEvidence} />} />
              <Prop label="Usable roof rectangle" value={`${f.number(roofRectAreaM2(model))} m²`} badge={<EvidenceBadge compact evidence={geomEvidence} />} />
              {site.data && (
                <Prop
                  label="Roof usable (site profile)"
                  value={site.data.site.roofUsableAreaM2.value == null ? 'Unknown' : `${f.number(site.data.site.roofUsableAreaM2.value)} m²`}
                  badge={<EvidenceBadge compact evidence={datumInfo(site.data.site.roofUsableAreaM2)} />}
                />
              )}
              <Prop label="Proposed panels" value={f.number(model.panelCount)} />
              <Prop label="Module rating" value={`${f.number(geo.data.moduleW)} W`} badge={<EvidenceBadge compact evidence={{ quality: 'ASSUMED', origin: 'DEMO', sourceLabel: 'ASSUME-01 canonical assumptions' }} />} />
              <Prop label="Indicative capacity" value={capacityKwp == null ? 'Unknown' : `${f.number(capacityKwp)} kWp`} badge={<EvidenceBadge compact evidence={{ quality: 'ESTIMATED', origin: 'MODEL', sourceLabel: 'panels × module W ÷ 1000 (selected scenario)' }} />} />
              <Prop label="Panel grid" value={`${model.columns} columns · pitch ${model.pitchX} × ${model.pitchZ} m`} />
              {geo.data.kind === 'EXISTING' && <Prop label="Obstacles" value={`${model.obstacles.length} · ${geo.data.obstacleLabel}`} />}
              {geo.data.kind === 'FUTURE' && model.neighbour && <Prop label="Neighbour block" value={`${model.neighbour.width}×${model.neighbour.depth}×${model.neighbour.height} m`} />}
            </dl>
          ) : (
            <Skeleton className="mt-3 h-40" />
          )}
          <p className="mt-3 text-[11px] leading-snug text-subtle">
            Synthetic demo geometry. Not a structural, electrical or shading study; a professional site survey is required before procurement.
          </p>
          {project && !canOpenStudio && (
            <p className="mt-4 rounded-lg bg-surface-sunken px-3 py-2 text-[12px] leading-snug text-muted">
              Energy Studio editing is not available for {studioFactory?.code ?? 'this factory'} yet: it has no engineering roof geometry, so this read-only preview is its Studio.
            </p>
          )}
          {canOpenStudio && project && (
            <Button
              className="mt-4 w-full"
              variant="primary"
              onClick={() => {
                setActive(project.id);
                navigate(`/app/projects/${project.id}/studio`);
              }}
            >
              Open in Energy Studio
            </Button>
          )}
        </aside>
      </div>
    </div>
  );
}

function Prop({ label, value, badge }: { label: string; value: string; badge?: React.ReactNode }) {
  return (
    <div className="flex items-center justify-between gap-2 py-2">
      <dt className="text-muted">{label}</dt>
      <dd className="flex items-center gap-1.5 text-right font-medium text-ink">
        {value}
        {badge}
      </dd>
    </div>
  );
}
