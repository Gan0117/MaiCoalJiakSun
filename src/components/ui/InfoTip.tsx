/**
 * Small (i) button that reveals an explanation on hover, focus or tap.
 * Pages show titles only; any "what does this mean" text lives here so the
 * screen stays clean. The bubble renders in a portal so cards and scroll
 * containers never clip it.
 */
import { useCallback, useEffect, useId, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { Info } from 'lucide-react';
import { cn } from './cn';

const BUBBLE_WIDTH = 280;

export function InfoTip({
  children,
  label = 'More information',
  className,
  size = 14,
}: {
  /** The explanation. Plain text or short inline content. */
  children: ReactNode;
  /** Accessible name of the button. */
  label?: string;
  className?: string;
  size?: number;
}) {
  const id = useId();
  const btn = useRef<HTMLButtonElement>(null);
  const [open, setOpen] = useState(false);
  const [pinned, setPinned] = useState(false);
  const [pos, setPos] = useState<{ top: number; left: number; above: boolean } | null>(null);

  const place = useCallback(() => {
    const r = btn.current?.getBoundingClientRect();
    if (!r) return;
    const vw = window.innerWidth;
    const width = Math.min(BUBBLE_WIDTH, vw - 16);
    const left = Math.max(8, Math.min(r.left + r.width / 2 - width / 2, vw - width - 8));
    const above = r.bottom + 160 > window.innerHeight && r.top > 160;
    setPos({ top: above ? r.top - 8 : r.bottom + 8, left, above });
  }, []);

  useLayoutEffect(() => {
    if (open) place();
  }, [open, place]);

  useEffect(() => {
    if (!open) return;
    const close = () => { setOpen(false); setPinned(false); };
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && close();
    const onDown = (e: PointerEvent) => {
      if (btn.current && !btn.current.contains(e.target as Node)) close();
    };
    window.addEventListener('scroll', place, true);
    window.addEventListener('resize', place);
    document.addEventListener('keydown', onKey);
    document.addEventListener('pointerdown', onDown);
    return () => {
      window.removeEventListener('scroll', place, true);
      window.removeEventListener('resize', place);
      document.removeEventListener('keydown', onKey);
      document.removeEventListener('pointerdown', onDown);
    };
  }, [open, place]);

  return (
    <>
      <button
        ref={btn}
        type="button"
        aria-label={label}
        aria-describedby={open ? id : undefined}
        aria-expanded={open}
        onClick={(e) => {
          e.stopPropagation();
          e.preventDefault();
          setPinned((p) => !p);
          setOpen((o) => !(o && pinned));
        }}
        onMouseEnter={() => setOpen(true)}
        onMouseLeave={() => !pinned && setOpen(false)}
        onFocus={() => setOpen(true)}
        onBlur={() => !pinned && setOpen(false)}
        className={cn(
          'inline-grid shrink-0 place-items-center rounded-full align-middle text-subtle transition-colors hover:text-accent focus-visible:text-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/40',
          className,
        )}
        style={{ width: size + 6, height: size + 6 }}
      >
        <Info size={size} aria-hidden />
      </button>
      {open && pos && createPortal(
        <div
          id={id}
          role="tooltip"
          className="pointer-events-none fixed z-[300] rounded-lg bg-ink px-3 py-2 text-left text-[12.5px] font-normal normal-case leading-[18px] tracking-normal text-white shadow-[var(--shadow-pop)]"
          style={{
            top: pos.top,
            left: pos.left,
            width: Math.min(BUBBLE_WIDTH, window.innerWidth - 16),
            transform: pos.above ? 'translateY(-100%)' : undefined,
          }}
        >
          {children}
        </div>,
        document.body,
      )}
    </>
  );
}

/** A heading with its explanation tucked behind an (i). */
export function TitleWithInfo({ children, info, className }: { children: ReactNode; info?: ReactNode; className?: string }) {
  if (!info) return <>{children}</>;
  return (
    <span className={cn('inline-flex items-center gap-1.5', className)}>
      <span>{children}</span>
      <InfoTip>{info}</InfoTip>
    </span>
  );
}
