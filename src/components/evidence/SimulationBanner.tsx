import type { ReactNode } from 'react';
import { FlaskConical, TriangleAlert, WifiOff } from 'lucide-react';
import { cn } from '../ui/cn';
import { InfoTip } from '../ui/InfoTip';

/** SimulationBanner (§5.2) — mock / estimated / conditional / offline notice. */
export function SimulationBanner({
  kind = 'demo',
  children,
  className,
  action,
  title,
}: {
  kind?: 'demo' | 'warning' | 'offline' | 'conditional';
  /** Short status line. When given, the children become the (i) explanation. */
  title?: ReactNode;
  children?: ReactNode;
  className?: string;
  action?: ReactNode;
}) {
  const style = {
    demo: 'border-[#d9cffc] bg-sim-soft text-sim',
    warning: 'border-[#f6dd98] bg-warning-soft text-warning',
    offline: 'border-border-strong bg-surface-sunken text-ink',
    conditional: 'border-[#bcd3fb] bg-info-soft text-info',
  }[kind];
  const Icon = kind === 'offline' ? WifiOff : kind === 'demo' ? FlaskConical : TriangleAlert;
  return (
    <div role={kind === 'warning' ? 'alert' : 'status'} className={cn('flex flex-wrap items-center gap-x-2.5 gap-y-2 rounded-xl border px-3.5 py-2 text-[13px]', style, className)}>
      <Icon size={16} className="shrink-0" aria-hidden="true" />
      {title ? (
        <div className="flex min-w-0 flex-1 items-center gap-1.5 font-medium">
          <span className="min-w-0">{title}</span>
          {children && <InfoTip className="text-current opacity-70 hover:opacity-100">{children}</InfoTip>}
        </div>
      ) : (
        <div className="min-w-0 flex-1">{children}</div>
      )}
      {action}
    </div>
  );
}
