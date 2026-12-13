import type { ReactNode } from 'react';
import { cn } from './cn';
import { InfoTip } from './InfoTip';

export function Card({ className, children }: { className?: string; children: ReactNode }) {
  return (
    <section className={cn('rounded-[var(--radius-card)] border border-border bg-surface shadow-[var(--shadow-card)]', className)}>
      {children}
    </section>
  );
}

export function CardHeader({
  title,
  subtitle,
  detail,
  action,
  className,
}: {
  title: ReactNode;
  /** Explanation: shown behind an (i), never as body text. */
  subtitle?: ReactNode;
  /** Short factual line (counts, figures) shown under the title. */
  detail?: ReactNode;
  action?: ReactNode;
  className?: string;
}) {
  return (
    <div className={cn('flex flex-wrap items-start justify-between gap-3 border-b border-border px-4 py-3 sm:px-5', className)}>
      <div className="min-w-0 flex-1 basis-[14rem]">
        {/* Explanations stay behind the (i) so the card shows its title only. */}
        <h2 className="flex items-center gap-1.5 text-[15px] font-semibold leading-5 text-ink">
          <span className="min-w-0">{title}</span>
          {subtitle && <InfoTip>{subtitle}</InfoTip>}
        </h2>
        {detail && <div className="mt-0.5 text-[12.5px] leading-4 text-muted">{detail}</div>}
      </div>
      {action && <div className="flex shrink-0 flex-wrap items-center gap-2">{action}</div>}
    </div>
  );
}

export function CardBody({ className, children }: { className?: string; children: ReactNode }) {
  return <div className={cn('px-4 py-4 sm:px-5', className)}>{children}</div>;
}

export function PageHeader({
  title,
  subtitle,
  detail,
  meta,
  actions,
}: {
  title: ReactNode;
  /** Explanation: shown behind an (i), never as body text. */
  subtitle?: ReactNode;
  /** Short factual line (counts, names) shown under the title. */
  detail?: ReactNode;
  meta?: ReactNode;
  actions?: ReactNode;
}) {
  return (
    <header className="mb-6 flex flex-col gap-3 sm:flex-row sm:flex-wrap sm:items-start sm:justify-between sm:gap-4">
      <div className="min-w-0 flex-1">
        {meta && <div className="mb-1.5 flex flex-wrap items-center gap-2">{meta}</div>}
        <h1 className="flex items-center gap-2 text-xl font-bold tracking-tight text-ink sm:text-2xl">
          <span className="min-w-0">{title}</span>
          {subtitle && <InfoTip size={16}>{subtitle}</InfoTip>}
        </h1>
        {detail && <p className="mt-1 text-[13.5px] leading-5 text-muted">{detail}</p>}
      </div>
      {actions && <div className="flex min-w-0 max-w-full flex-wrap items-center gap-2 sm:shrink-0">{actions}</div>}
    </header>
  );
}
