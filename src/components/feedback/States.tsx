/**
 * Global UI states (§5.3): loading, empty, error (with request ID + retry),
 * unauthorised, stale. Explicit actions — never blank cards.
 */
import type { ReactNode } from 'react';
import { AlertOctagon, Inbox, Lock, RefreshCw } from 'lucide-react';
import type { ServiceError } from '@/contracts/domain';
import { useT } from '@/i18n';
import { Button } from '../ui/Button';
import { cn } from '../ui/cn';

export function Skeleton({ className }: { className?: string }) {
  return <div className={cn('skeleton rounded-lg', className)} aria-hidden="true" />;
}

export function LoadingBlock({ label, rows = 3 }: { label?: string; rows?: number }) {
  const t = useT();
  return (
    <div role="status" aria-live="polite" className="space-y-2">
      <span className="sr-only">{label ?? t('common.loading')}</span>
      {Array.from({ length: rows }, (_, i) => (
        <Skeleton key={i} className="h-10" />
      ))}
    </div>
  );
}

export function EmptyState({ title, body, action, icon }: { title: string; body?: ReactNode; action?: ReactNode; icon?: ReactNode }) {
  return (
    <div className="flex flex-col items-center justify-center rounded-xl border border-dashed border-border-strong bg-surface-sunken px-6 py-10 text-center">
      <div className="mb-3 text-subtle">{icon ?? <Inbox size={28} />}</div>
      <h3 className="text-sm font-semibold text-ink">{title}</h3>
      {body && <p className="mt-1 max-w-md text-[13px] text-muted">{body}</p>}
      {action && <div className="mt-4">{action}</div>}
    </div>
  );
}

export function ErrorState({ error, onRetry, fallback }: { error: ServiceError; onRetry?: () => void; fallback?: ReactNode }) {
  const t = useT();
  return (
    <div role="alert" className="rounded-xl border border-[#f8c4c4] bg-danger-soft px-4 py-3 text-[13px] text-danger">
      <div className="flex items-start gap-2">
        <AlertOctagon size={16} className="mt-0.5 shrink-0" aria-hidden="true" />
        <div className="min-w-0 flex-1">
          <p className="font-medium">{error.message}</p>
          <p className="mt-0.5 text-xs opacity-80">
            {error.code} · request {error.requestId}
          </p>
          {fallback && <div className="mt-2 text-ink">{fallback}</div>}
        </div>
        {onRetry && error.retryable && (
          <Button size="sm" variant="secondary" onClick={onRetry} icon={<RefreshCw size={13} />}>
            {t('common.retry')}
          </Button>
        )}
      </div>
    </div>
  );
}

export function UnauthorisedState({ action }: { action?: ReactNode }) {
  const t = useT();
  return <EmptyState icon={<Lock size={28} />} title={t('unauth.title')} body={t('unauth.body')} action={action} />;
}
