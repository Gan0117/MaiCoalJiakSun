/**
 * Lightweight Copilot trigger button rendered in AppShell; the full CopilotDrawer
 * (with studioStore & P04 dependencies) is lazily loaded only on first open.
 */
import { lazy, Suspense, useEffect, useState } from 'react';
import { useLocation } from 'react-router-dom';
import { Sparkles } from 'lucide-react';
import { useT } from '@/i18n';
import { useP04Copilot } from '@/stores/p04Copilot';
import { useProjects } from '@/stores/projects';
import { useSession } from '@/stores/session';
import { cn } from '@/components/ui/cn';

const LazyCopilotDrawer = lazy(() =>
  import('./CopilotDrawer').then((m) => ({ default: m.CopilotDrawer })),
);

export function CopilotLauncher() {
  const t = useT();
  const { pathname } = useLocation();
  const role = useSession((s) => s.role);
  const activeProjectId = useProjects((s) => s.activeProjectId);
  const drawerOpen = useP04Copilot((s) => s.drawerOpen);
  const threads = useP04Copilot((s) => s.threads);
  const openDrawer = useP04Copilot((s) => s.openDrawer);
  const [hasOpened, setHasOpened] = useState(drawerOpen);

  useEffect(() => {
    if (drawerOpen) setHasOpened(true);
  }, [drawerOpen]);

  const routeProjectId = pathname.match(/^\/app\/projects\/([^/]+)/)?.[1] ?? null;
  const threadKey = role === 'REGIONAL' ? 'REGIONAL-AGGREGATE' : (routeProjectId ?? activeProjectId ?? 'PROJ-A');
  const messageCount = (threads[threadKey] ?? []).length;
  // Workspace pages keep action buttons at the bottom of their side panels.
  const isStudioRoute = pathname.includes('/studio') || pathname.startsWith('/app/explore');

  return (
    <>
      <button
        type="button"
        onClick={() => {
          setHasOpened(true);
          openDrawer();
        }}
        aria-label={t('copilot.open')}
        aria-hidden={drawerOpen}
        tabIndex={drawerOpen ? -1 : 0}
        data-testid="copilot-trigger"
        className={cn(
          'fixed right-4 z-[85] inline-flex items-center gap-2 rounded-full border border-border-strong bg-ink p-3 sm:px-4 sm:py-2.5 text-[13px] font-medium text-white shadow-[var(--shadow-pop)] transition-transform hover:scale-[1.02] hover:bg-black focus:outline-none focus-visible:ring-2 focus-visible:ring-accent',
          isStudioRoute ? 'bottom-24' : 'bottom-5',
          drawerOpen && 'hidden',
        )}
      >
        <Sparkles size={15} className="text-accent" aria-hidden="true" />
        <span className="hidden sm:inline">{t('copilot.title')}</span>
        {messageCount > 0 && (
          <span className="ml-0.5 rounded-full bg-accent px-1.5 py-0.5 text-[10px] font-bold text-accent-ink">
            {messageCount}
          </span>
        )}
      </button>
      {hasOpened && (
        <Suspense fallback={null}>
          <LazyCopilotDrawer hideTrigger />
        </Suspense>
      )}
    </>
  );
}
