/**
 * Offline schematic map. Used when the live basemap cannot load: factories
 * are drawn as pins at their relative positions on a plain grid, so the user
 * can still pick a factory without any map tiles.
 */
import { useMemo } from 'react';
import { factoryBounds, STATE_LABEL, type Factory } from '@/domain/enterprise/factories';
import { cn } from '@/components/ui/cn';

export function MapCanvasPlaceholder({
  factories,
  matching,
  selectedId,
  onSelect,
}: {
  factories: Factory[];
  matching: Factory[];
  selectedId: string | null;
  onSelect: (f: Factory) => void;
}) {
  const box = useMemo(() => factoryBounds(factories, 0.02), [factories]);
  const visible = useMemo(() => new Set(matching.map((f) => f.id)), [matching]);
  const pos = (f: Factory) => {
    if (!box) return { left: '50%', top: '50%' };
    const [[w, s], [e, n]] = box;
    // Keep pins in the open middle of the canvas, clear of the side panels.
    const x = 35 + ((f.anchor[0] - w) / (e - w || 1)) * 30;
    const y = 30 + ((n - f.anchor[1]) / (n - s || 1)) * 45;
    return { left: `${x}%`, top: `${y}%` };
  };

  return (
    <div className="absolute inset-0 overflow-hidden bg-[#eef1f4]" role="group" aria-label="Offline schematic map">
      <svg className="absolute inset-0 h-full w-full" aria-hidden="true">
        <defs>
          <pattern id="schematic-grid" width="48" height="48" patternUnits="userSpaceOnUse">
            <path d="M48 0H0V48" fill="none" stroke="#dde2e8" strokeWidth="1" />
          </pattern>
        </defs>
        <rect width="100%" height="100%" fill="url(#schematic-grid)" />
      </svg>
      {factories.map((f) => {
        const active = f.id === selectedId;
        return (
          <button
            key={f.id}
            type="button"
            onClick={() => onSelect(f)}
            aria-pressed={active}
            aria-label={`${f.name}, ${STATE_LABEL[f.state]}`}
            className={cn(
              'absolute flex -translate-x-1/2 -translate-y-full flex-col items-center gap-1 transition-opacity',
              !visible.has(f.id) && 'opacity-30',
            )}
            style={pos(f)}
          >
            <span
              className={cn(
                'whitespace-nowrap rounded-md border px-2 py-0.5 text-[12px] font-semibold shadow-[var(--shadow-card)]',
                active ? 'border-accent bg-accent text-white' : 'border-border bg-surface text-ink',
              )}
            >
              {f.code}
            </span>
            <span className={cn('h-3 w-3 rounded-full border-2 border-white shadow', active ? 'bg-accent' : 'bg-[#64748b]')} />
          </button>
        );
      })}
    </div>
  );
}
