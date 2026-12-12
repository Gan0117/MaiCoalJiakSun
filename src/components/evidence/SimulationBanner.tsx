import type { ReactNode } from 'react';
import { FlaskConical, TriangleAlert, WifiOff } from 'lucide-react';
import { cn } from '../ui/cn';

/** SimulationBanner (§5.2) — mock / estimated / conditional / offline notice. */
export function SimulationBanner({
  kind = 'demo',
  children,
  className,
  action,
}: {
  kind?: 'demo' | 'warning' | 'offline' | 'conditional';
  children: ReactNode;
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
    <div role={kind === 'warning' ? 'alert' : 'status'} className={cn('flex items-start gap-2.5 rounded-xl border px-3.5 py-2.5 text-[13px]', style, className)}>
      <Icon size={16} className="mt-0.5 shrink-0" aria-hidden="true" />
      <div className="min-w-0 flex-1">{children}</div>
      {action}
    </div>
  );
}
