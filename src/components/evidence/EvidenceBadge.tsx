/**
 * EvidenceBadge (§5.2): Verified / Estimated / Assumed / Missing with
 * source, date and verification detail on click (FR-020, NFR-017/018).
 */
import { useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { BadgeCheck, CircleDashed, CircleHelp, ExternalLink, Gauge } from 'lucide-react';
import type { DataOrigin, DataQuality } from '@/contracts/domain';
import { useT } from '@/i18n';
import { cn } from '../ui/cn';

const STYLE: Record<DataQuality, { cls: string; Icon: typeof BadgeCheck }> = {
  VERIFIED: { cls: 'bg-success-soft text-success border-[#bbf0cc]', Icon: BadgeCheck },
  ESTIMATED: { cls: 'bg-info-soft text-info border-[#bcd3fb]', Icon: Gauge },
  ASSUMED: { cls: 'bg-warning-soft text-warning border-[#f6dd98]', Icon: CircleDashed },
  MISSING: { cls: 'bg-danger-soft text-danger border-[#f8c4c4]', Icon: CircleHelp },
};

export interface EvidenceInfo {
  quality: DataQuality;
  origin?: DataOrigin;
  sourceLabel: string;
  sourceUrl?: string;
  date?: string;
  limitations?: string[];
  original?: { value: unknown; sourceLabel: string } | null;
}

export function EvidenceBadge({ evidence, compact = false }: { evidence: EvidenceInfo; compact?: boolean }) {
  const t = useT();
  const [open, setOpen] = useState(false);
  const id = useId();
  const ref = useRef<HTMLSpanElement>(null);
  const popRef = useRef<HTMLSpanElement>(null);
  const [pos, setPos] = useState<{ left: number; top: number } | null>(null);
  const { cls, Icon } = STYLE[evidence.quality];

  useEffect(() => {
    if (!open) return;
    const onDoc = (e: MouseEvent) => {
      const t = e.target as Node;
      if (ref.current && !ref.current.contains(t) && !popRef.current?.contains(t)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false);
    const onMove = () => setOpen(false);
    document.addEventListener('mousedown', onDoc);
    document.addEventListener('keydown', onKey);
    window.addEventListener('resize', onMove);
    window.addEventListener('scroll', onMove, true);
    return () => {
      window.removeEventListener('resize', onMove);
      window.removeEventListener('scroll', onMove, true);
      document.removeEventListener('mousedown', onDoc);
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);

  // The popover lives in a portal so scrolling panels never clip it; keep it inside the window.
  useLayoutEffect(() => {
    if (!open) { setPos(null); return; }
    const b = ref.current?.getBoundingClientRect();
    const p = popRef.current;
    if (!b || !p) return;
    const m = 8;
    const w = p.offsetWidth;
    const h = p.offsetHeight;
    const left = Math.max(m, Math.min(window.innerWidth - w - m, b.left));
    const below = b.bottom + 4;
    const top = below + h + m <= window.innerHeight ? below : Math.max(m, b.top - h - 4);
    setPos({ left, top });
  }, [open]);

  return (
    <span ref={ref} className="relative inline-flex">
      <button
        type="button"
        aria-expanded={open}
        aria-controls={id}
        onClick={() => setOpen((v) => !v)}
        className={cn('inline-flex items-center gap-1 rounded-md border px-1.5 py-0.5 text-[11px] font-medium leading-4', cls)}
        title={`${t(`quality.${evidence.quality}` as const)} — ${evidence.sourceLabel}`}
      >
        <Icon size={12} aria-hidden="true" />
        {!compact && t(`quality.${evidence.quality}` as const)}
        {compact && <span className="sr-only">{t(`quality.${evidence.quality}` as const)}</span>}
      </button>
      {open && createPortal(
        <span
          ref={popRef}
          id={id}
          style={{ left: pos?.left ?? 0, top: pos?.top ?? 0, visibility: pos ? 'visible' : 'hidden' }}
          role="dialog"
          aria-label="Evidence detail"
          className="fixed z-[1000] w-72 max-w-[calc(100vw-16px)] rounded-xl border border-border bg-surface p-3 text-left text-xs text-ink shadow-[var(--shadow-pop)]"
        >
          <span className="mb-1 block font-semibold">{t(`quality.${evidence.quality}` as const)}{evidence.origin ? ` · ${evidence.origin}` : ''}</span>
          <span className="block text-muted">{evidence.sourceLabel}</span>
          {evidence.date && <span className="mt-1 block text-subtle">Date: {evidence.date}</span>}
          {evidence.original && (
            <span className="mt-2 block rounded-md bg-surface-sunken p-2">
              Original: <strong>{String(evidence.original.value ?? '—')}</strong>
              <span className="block text-subtle">{evidence.original.sourceLabel}</span>
            </span>
          )}
          {evidence.limitations?.map((l) => (
            <span key={l} className="mt-1 block text-warning">
              ⚠ {l}
            </span>
          ))}
          {evidence.sourceUrl && (
            <a href={evidence.sourceUrl} target="_blank" rel="noreferrer noopener" className="mt-2 inline-flex items-center gap-1 text-accent-strong underline">
              View source <ExternalLink size={11} />
            </a>
          )}
        </span>,
        document.body,
      )}
    </span>
  );
}
