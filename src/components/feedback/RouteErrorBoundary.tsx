/**
 * Route-level error boundary (NFR-014): prevents chunk-load or runtime failures
 * from collapsing the entire application into a blank screen.
 */
import { isRouteErrorResponse, useLocation, useRouteError } from 'react-router-dom';
import { AlertOctagon, Home, RefreshCw } from 'lucide-react';
import { Button, ButtonLink } from '@/components/ui/Button';

export function RouteErrorBoundary() {
  const err = useRouteError();
  const { pathname } = useLocation();
  const isSharedRoute = pathname.startsWith('/shared/');
  let title = 'Something went wrong loading this view';
  let detail = 'An unexpected error occurred while rendering this page.';

  if (isRouteErrorResponse(err)) {
    title = `${err.status} · ${err.statusText || 'Route error'}`;
    detail = typeof err.data === 'string' && err.data ? err.data : detail;
  } else if (err instanceof Error && err.message) {
    detail = err.message;
  }

  return (
    <div role="alert" className="grid min-h-[320px] place-items-center p-6">
      <div className="w-full max-w-md rounded-xl border border-[#f8c4c4] bg-danger-soft/50 p-6 text-center">
        <div className="mx-auto mb-3 grid h-10 w-10 place-items-center rounded-full bg-danger-soft text-danger">
          <AlertOctagon size={20} aria-hidden="true" />
        </div>
        <h1 className="text-base font-semibold text-ink">{title}</h1>
        <p className="mt-1.5 text-[13px] text-muted">{detail}</p>
        <div className="mt-5 flex flex-wrap justify-center gap-2">
          <Button
            variant="primary"
            size="sm"
            icon={<RefreshCw size={14} />}
            onClick={() => window.location.reload()}
          >
            Reload page
          </Button>
          {!isSharedRoute && (
            <ButtonLink to="/app/explore" variant="secondary" size="sm" icon={<Home size={14} />}>
              Go to Factory Map
            </ButtonLink>
          )}
        </div>
      </div>
    </div>
  );
}
