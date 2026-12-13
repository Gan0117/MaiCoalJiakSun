/**
 * Application shell: compact top bar, slide-in navigation drawer and a
 * blank white workspace that feature pages render into.
 */
import { useEffect, useRef, useState } from 'react';
import { Outlet, useLocation } from 'react-router-dom';
import { X } from 'lucide-react';
import { useT } from '@/i18n';
import { CopilotLauncher } from '@/features/copilot/CopilotLauncher';
import { GuidedTour } from './GuidedTour';
import { Sidebar } from './Sidebar';
import { TopBar } from './TopBar';

export function AppShell() {
  const t = useT();
  const { pathname } = useLocation();
  const [drawer, setDrawer] = useState(false);
  const panel = useRef<HTMLElement>(null);

  useEffect(() => setDrawer(false), [pathname]);
  useEffect(() => {
    if (!drawer) return;
    panel.current?.querySelector<HTMLElement>('a, button')?.focus();
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && setDrawer(false);
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [drawer]);

  return (
    <div className="flex h-full flex-col bg-canvas">
      <a href="#main" className="sr-only focus:not-sr-only focus:fixed focus:left-3 focus:top-3 focus:z-[200] focus:rounded-lg focus:bg-ink focus:px-3 focus:py-2 focus:text-white">
        {t('a11y.skip')}
      </a>

      <TopBar onMenu={() => setDrawer(true)} />

      {drawer && (
        <div className="fixed inset-0 z-[90]" role="dialog" aria-modal="true" aria-label={t('nav.open')}>
          <div className="absolute inset-0 bg-ink/40" onClick={() => setDrawer(false)} />
          <aside ref={panel} className="absolute inset-y-0 left-0 w-[272px] max-w-[85vw] bg-surface shadow-[var(--shadow-pop)]">
            <button type="button" onClick={() => setDrawer(false)} aria-label={t('nav.close')} className="absolute right-2 top-3 z-10 grid h-8 w-8 place-items-center rounded-lg text-muted hover:bg-surface-sunken">
              <X size={17} />
            </button>
            <Sidebar onNavigate={() => setDrawer(false)} />
          </aside>
        </div>
      )}

      <main id="main" className="relative min-h-0 flex-1 overflow-y-auto bg-surface">
        <Outlet />
      </main>

      <CopilotLauncher />
      <GuidedTour />
    </div>
  );
}
