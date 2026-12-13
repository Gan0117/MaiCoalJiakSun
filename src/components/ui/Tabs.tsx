import { useRef, type ReactNode } from 'react';
import { cn } from './cn';

/** Accessible tabs with arrow-key navigation. */
export function Tabs<T extends string>({
  value,
  onChange,
  tabs,
  label,
  className,
  equalWidth = false,
}: {
  value: T;
  onChange: (v: T) => void;
  tabs: { value: T; label: ReactNode; count?: number }[];
  label: string;
  className?: string;
  equalWidth?: boolean;
}) {
  const refs = useRef<(HTMLButtonElement | null)[]>([]);
  return (
    <div role="tablist" aria-label={label} className={cn('flex overflow-x-auto border-b border-border [scrollbar-width:none]', equalWidth ? 'gap-0' : 'gap-1', className)}>
      {tabs.map((t, i) => (
        <button
          key={t.value}
          ref={(el) => {
            refs.current[i] = el;
          }}
          role="tab"
          type="button"
          aria-selected={value === t.value}
          tabIndex={value === t.value ? 0 : -1}
          onClick={() => onChange(t.value)}
          onKeyDown={(e) => {
            if (e.key !== 'ArrowRight' && e.key !== 'ArrowLeft') return;
            const next = (i + (e.key === 'ArrowRight' ? 1 : -1) + tabs.length) % tabs.length;
            refs.current[next]?.focus();
            onChange(tabs[next].value);
          }}
          className={cn(
            '-mb-px inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap border-b-2 px-3 py-2 text-[13px] font-medium transition-colors',
            equalWidth && 'min-w-0 flex-1 basis-0 justify-center whitespace-normal',
            value === t.value ? 'border-accent-strong text-ink' : 'border-transparent text-muted hover:text-ink',
          )}
        >
          {t.label}
          {t.count !== undefined && <span className="rounded bg-surface-sunken px-1.5 text-[11px] text-muted">{t.count}</span>}
        </button>
      ))}
    </div>
  );
}
