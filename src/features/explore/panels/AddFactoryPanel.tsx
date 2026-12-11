/**
 * Right-panel flow for adding a factory in the Site Editor: details, then the
 * site boundary, then the building footprint and height. Map clicks place
 * corners; the page owns the drawing state and validation.
 */
import { Check, Factory as FactoryIcon, Undo2, X } from 'lucide-react';
import { ringAreaM2, type LonLat } from '@/domain/geometry/polygon';
import { Button } from '@/components/ui/Button';
import { TextInput } from '@/components/ui/Field';
import { cn } from '@/components/ui/cn';
import type { UserFactoryType } from '@/domain/sites/userSite';
import { USER_FACTORY_TYPES } from '../data/userSites';

export type AddStep = 'details' | 'boundary' | 'building';

export interface AddFactoryDraft {
  step: AddStep;
  code: string;
  name: string;
  type: UserFactoryType;
  boundary: LonLat[] | null;
  heightM: number;
  /** Set when editing a saved site: its ID and the shapes to start from (open rings). */
  edit?: { id: string; createdAt: string; boundary: LonLat[]; building: LonLat[] | null };
}

interface Props {
  draft: AddFactoryDraft;
  /** Corners placed so far for the current shape. */
  points: LonLat[];
  error: string | null;
  onChange: (patch: Partial<AddFactoryDraft>) => void;
  onNext: () => void;
  onUndo: () => void;
  onFinishBoundary: () => void;
  onSave: (withBuilding: boolean) => void;
  onBack: () => void;
  onCancel: () => void;
}

const STEPS: { id: AddStep; label: string }[] = [
  { id: 'details', label: 'Details' },
  { id: 'boundary', label: 'Site boundary' },
  { id: 'building', label: 'Building' },
];

const fmtArea = (m2: number) => `${Math.round(m2).toLocaleString('en-MY')} m²`;

export function AddFactoryPanel({ draft, points, error, onChange, onNext, onUndo, onFinishBoundary, onSave, onBack, onCancel }: Props) {
  const at = STEPS.findIndex((s) => s.id === draft.step);
  const area = points.length >= 3 ? ringAreaM2([...points, points[0]]) : null;
  const planned = draft.type === 'PLANNED';

  return (
    <section aria-label="Add factory" className="solar-factory-card flex max-h-full flex-col overflow-hidden rounded-[var(--radius-card)] border border-border bg-surface shadow-pop">
      <header className="flex items-start gap-2.5 border-b border-border px-4 py-3">
        <span className="mt-0.5 grid h-8 w-8 shrink-0 place-items-center rounded-lg bg-accent-soft text-accent-strong">
          <FactoryIcon size={16} />
        </span>
        <div className="min-w-0 flex-1">
          <h2 className="truncate text-[15px] font-semibold leading-tight text-ink">{draft.edit ? 'Edit' : 'Add'} {draft.code}</h2>
          <p className="mt-0.5 text-[12px] text-muted">Define the site on the map</p>
        </div>
        <button type="button" aria-label="Cancel adding a factory" onClick={onCancel} className="rounded-md p-1 text-subtle hover:bg-surface-sunken hover:text-ink">
          <X size={16} />
        </button>
      </header>

      {/* Step indicator */}
      <ol className="flex gap-1 border-b border-border px-4 py-2.5" aria-label="Steps">
        {STEPS.map((s, i) => (
          <li key={s.id} aria-current={i === at ? 'step' : undefined} className="flex min-w-0 flex-1 flex-col gap-1">
            <span className={cn('h-1 rounded-full', i <= at ? 'bg-accent' : 'bg-border')} />
            <span className={cn('truncate text-[11px]', i === at ? 'font-semibold text-ink' : 'text-subtle')}>
              {i + 1}. {s.label}
            </span>
          </li>
        ))}
      </ol>

      <div className="min-h-0 flex-1 overflow-y-auto px-4 py-3 text-[13px]">
        {draft.step === 'details' && (
          <div className="space-y-3">
            <TextInput label="Factory name" placeholder={`e.g. ${draft.code}, Senai`} value={draft.name} onChange={(e) => onChange({ name: e.target.value })} />
            <fieldset>
              <legend className="mb-1.5 text-[12px] font-medium text-ink">Type</legend>
              <div className="space-y-1.5">
                {USER_FACTORY_TYPES.map((t) => (
                  <label
                    key={t.id}
                    className={cn(
                      'flex cursor-pointer items-start gap-2.5 rounded-md border px-2.5 py-2',
                      draft.type === t.id ? 'border-accent bg-accent-soft' : 'border-border hover:bg-surface-sunken',
                    )}
                  >
                    <input type="radio" name="factory-type" className="mt-0.5 accent-[#2c7a14]" checked={draft.type === t.id} onChange={() => onChange({ type: t.id })} />
                    <span>
                      <span className="block text-[13px] text-ink">{t.label}</span>
                      <span className="block text-[11.5px] text-muted">{t.hint}</span>
                    </span>
                  </label>
                ))}
              </div>
            </fieldset>
          </div>
        )}

        {draft.step === 'boundary' && (
          <div>
            <p className="text-ink">Click the map to place the corners of the whole site, then press Finish or double-click.</p>
            <Measure points={points.length} area={area} />
          </div>
        )}

        {draft.step === 'building' && (
          <div className="space-y-3">
            <p className="text-ink">
              {planned ? 'Draw where the planned building will stand, inside the site boundary.' : 'Trace the building outline inside the site boundary.'}
            </p>
            <Measure points={points.length} area={area} />
            {draft.boundary && <p className="text-[12px] text-muted">Site area {fmtArea(ringAreaM2(draft.boundary))}</p>}
            <TextInput
              label="Building height (m)"
              type="number"
              min={3}
              max={200}
              step={0.5}
              value={draft.heightM}
              hint={planned ? 'From the design brief, or an estimate. You can change it later.' : 'Measured or estimated eaves height.'}
              onChange={(e) => onChange({ heightM: Number(e.target.value) || 0 })}
            />
          </div>
        )}

        {error && (
          <p role="alert" className="mt-3 rounded-md bg-[#fdecea] px-2.5 py-2 text-[12px] text-[#a32d2d]">
            {error}
          </p>
        )}
        <p className="mt-3 text-[11px] leading-snug text-subtle">Drawn shapes are your own estimate, not a surveyed or official boundary.</p>
      </div>

      <footer className="flex flex-col gap-1.5 border-t border-border px-4 py-3">
        {draft.step === 'details' && (
          <Button variant="primary" onClick={onNext}>
            Next: draw the site
          </Button>
        )}
        {draft.step === 'boundary' && (
          <div className="flex gap-1.5">
            <Button variant="ghost" icon={<Undo2 size={14} />} disabled={!points.length} onClick={onUndo}>
              Undo
            </Button>
            <Button variant="primary" className="flex-1" icon={<Check size={15} />} disabled={points.length < 3} onClick={onFinishBoundary}>
              Finish boundary
            </Button>
          </div>
        )}
        {draft.step === 'building' && (
          <>
            <div className="flex gap-1.5">
              <Button variant="ghost" icon={<Undo2 size={14} />} disabled={!points.length} onClick={onUndo}>
                Undo
              </Button>
              <Button variant="primary" className="flex-1" icon={<Check size={15} />} disabled={points.length < 3} onClick={() => onSave(true)}>
                Save factory
              </Button>
            </div>
            {planned && (
              <Button size="sm" variant="ghost" onClick={() => onSave(false)}>
                Save without a building yet
              </Button>
            )}
          </>
        )}
        {draft.step !== 'details' && (
          <button type="button" onClick={onBack} className="text-[12px] font-medium text-muted hover:text-ink">
            Back
          </button>
        )}
      </footer>
    </section>
  );
}

function Measure({ points, area }: { points: number; area: number | null }) {
  return (
    <dl className="mt-2 grid grid-cols-2 gap-1.5">
      <div className="rounded-md bg-surface-sunken px-2.5 py-1.5">
        <dt className="text-[11px] text-subtle">Corners</dt>
        <dd className="text-[14px] font-semibold text-ink">{points}</dd>
      </div>
      <div className="rounded-md bg-surface-sunken px-2.5 py-1.5">
        <dt className="text-[11px] text-subtle">Area</dt>
        <dd className="text-[14px] font-semibold text-ink">{area == null ? '—' : fmtArea(area)}</dd>
      </div>
    </dl>
  );
}
