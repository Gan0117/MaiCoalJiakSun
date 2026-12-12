/**
 * Accessible dropdown menu: button + popover with menu items. Escape and
 * outside click close it; arrow keys move between items; focus returns to
 * the trigger on close.
 */
import { useEffect, useId, useRef, useState, type ReactNode } from 'react';
import { cn } from './cn';

export function Menu({
  trigger,
  label,
  children,
  align = 'end',
  side = 'down',
  width = 'w-64',
  triggerClassName,
  dataTour,
}: {
  trigger: ReactNode;
  label: string;
  children: (close: () => void) => ReactNode;
  align?: 'start' | 'end';
  side?: 'up' | 'down';
  width?: string;
  triggerClassName?: string;
  dataTour?: string;
}) {
  const [open, setOpen] = useState(false);
  const id = useId();
  const root = useRef<HTMLDivElement>(null);
  const btn = useRef<HTMLButtonElement>(null);
  const panel = useRef<HTMLDivElement>(null);

  const close = (refocus = true) => {
    setOpen(false);
    if (refocus) btn.current?.focus();
  };

  useEffect(() => {
    if (!open) return;
    const items = () => Array.from(panel.current?.querySelectorAll<HTMLElement>('[role^="menuitem"]:not([disabled])') ?? []);
    items()[0]?.focus();
    const onDoc = (e: MouseEvent) => root.current && !root.current.contains(e.target as Node) && close(false);
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        close();
      } else if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
        e.preventDefault();
        const list = items();
        const i = list.indexOf(document.activeElement as HTMLElement);
        const next = e.key === 'ArrowDown' ? (i + 1) % list.length : (i - 1 + list.length) % list.length;
        list[next]?.focus();
      } else if (e.key === 'Tab') close(false);
    };
    document.addEventListener('mousedown', onDoc);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDoc);
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);

  return (
    <div ref={root} className="relative">
      <button
        ref={btn}
        type="button"
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls={open ? id : undefined}
        aria-label={label}
        data-tour={dataTour}
        onClick={() => setOpen((v) => !v)}
        className={triggerClassName}
      >
        {trigger}
      </button>
      {open && (
        <div
          ref={panel}
          id={id}
          role="menu"
          aria-label={label}
          className={cn('absolute z-[120] overflow-hidden rounded-md border border-border bg-surface py-1.5 shadow-[var(--shadow-pop)]', side === 'up' ? 'bottom-full mb-px' : 'top-full mt-1.5', width, align === 'end' ? 'right-0' : 'left-0')}
        >
          {children(() => close())}
        </div>
      )}
    </div>
  );
}

export function MenuItem({
  icon,
  children,
  hint,
  onSelect,
  checked,
  danger,
}: {
  icon?: ReactNode;
  children: ReactNode;
  hint?: ReactNode;
  onSelect: () => void;
  checked?: boolean;
  danger?: boolean;
}) {
  return (
    <button
      type="button"
      role={checked === undefined ? 'menuitem' : 'menuitemradio'}
      aria-checked={checked}
      onClick={onSelect}
      className={cn(
        'flex w-full items-center gap-2.5 px-3 py-2 text-left text-[13px] outline-none hover:bg-surface-sunken focus-visible:bg-surface-sunken',
        danger ? 'text-danger' : 'text-ink',
      )}
    >
      {icon && <span className="grid min-w-4 shrink-0 place-items-center text-subtle">{icon}</span>}
      <span className="min-w-0 flex-1">
        <span className={cn('block truncate', checked && 'font-medium')}>{children}</span>
        {hint && <span className="block truncate text-xs text-muted">{hint}</span>}
      </span>
      {checked && <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-accent-strong" aria-hidden="true" />}
    </button>
  );
}

export function MenuLabel({ children }: { children: ReactNode }) {
  return <div className="px-3 pb-1 pt-2 text-[11px] font-medium uppercase tracking-wider text-subtle">{children}</div>;
}

export function MenuSeparator() {
  return <div role="separator" className="my-1.5 h-px bg-border" />;
}
