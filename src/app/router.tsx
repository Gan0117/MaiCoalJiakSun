/**
 * Route table. Each page is its own lazily loaded file under src/features,
 * so feature owners work in their own folder without touching this file.
 */
import { lazy, Suspense, type ComponentType, type LazyExoticComponent } from 'react';
import { createBrowserRouter, Navigate, type RouteObject } from 'react-router-dom';
import { RegionalBoundary } from '@/features/privacy/RegionalBoundary';
import { AppShell } from '@/components/layout/AppShell';
import { LoadingBlock } from '@/components/feedback/States';
import { RouteErrorBoundary } from '@/components/feedback/RouteErrorBoundary';
import NotFoundPage from '@/features/not-found/NotFoundPage';
import ProjectContext from '@/features/project/ProjectContext';
import StartRedirect from './StartRedirect';
import { HOME_PATH, NAV_ITEMS } from './navigation';

const FactoryStudioRoute = lazy(() =>
  import('@/features/enterprise/FactoryStudio').then((m) => ({ default: m.FactoryStudioRoute })),
);
const StudioSlot = lazy(() =>
  import('@/features/enterprise/FactoryStudio').then((m) => ({ default: m.StudioSlot })),
);

const PAGES: Record<string, LazyExoticComponent<ComponentType>> = {
  explore: lazy(() => import('@/features/explore/FactoryMapPage')),
  assessment: lazy(() => import('@/features/assessment/AssessmentPage')),
  studio: lazy(() => import('@/features/studio/EnergyStudioPage')),
  policy: lazy(() => import('@/features/policy/PolicyCentrePage')),
  finance: lazy(() => import('@/features/finance/FinanceHubPage')),
  adoption: lazy(() => import('@/features/adoption/AdoptionPage')),
  monitor: lazy(() => import('@/features/monitor/EnergyMonitorPage')),
  reports: lazy(() => import('@/features/reports/ReportsPage')),
  privacy: lazy(() => import('@/features/privacy/PrivacyPage')),
  regional: lazy(() => import('@/features/regional/RegionalOverviewPage')),
};

const DemoLauncherPage = lazy(() => import('@/features/landing/DemoLauncherPage'));
const EvidenceReviewPage = lazy(() => import('@/features/assessment/EvidenceReviewPage'));
const DiagnosisReviewPage = lazy(() => import('@/features/monitor/DiagnosisReviewPage'));
const SharedProposalPage = lazy(() => import('@/features/shared/SharedProposalPage'));
const PolicyAdminListPage = lazy(() =>
  import('@/features/policy-admin/PolicyAdminPage').then((m) => ({ default: m.PolicyAdminListPage })),
);
const PolicyAdminDetailPage = lazy(() =>
  import('@/features/policy-admin/PolicyAdminPage').then((m) => ({ default: m.PolicyAdminDetailPage })),
);

/** Every navigation entry must have a page; fail loudly during development. */
for (const item of NAV_ITEMS) {
  if (!PAGES[item.key]) throw new Error(`No page registered for nav item "${item.key}"`);
}

const routeFallback = (
  <div className="p-6">
    <LoadingBlock rows={4} />
  </div>
);

export const routes: RouteObject[] = [
  { path: '/', errorElement: <RouteErrorBoundary />, element: <StartRedirect /> },
  { path: '/demo', errorElement: <RouteErrorBoundary />, element: <Suspense fallback={routeFallback}><DemoLauncherPage /></Suspense> },
  // Isolated bare layout for external stakeholders: no sidebar, Copilot, or Reset Demo.
  {
    path: '/shared/:shareId',
    errorElement: <RouteErrorBoundary />,
    element: (
      <div className="min-h-full bg-canvas">
        <Suspense fallback={routeFallback}>
          <RegionalBoundary><SharedProposalPage /></RegionalBoundary>
        </Suspense>
      </div>
    ),
  },
  {
    element: <RegionalBoundary><AppShell /></RegionalBoundary>,
    errorElement: <RouteErrorBoundary />,
    children: [
      { path: '/app', element: <Navigate to={HOME_PATH} replace /> },
      ...['map', 'interventions', 'development'].map(tab => ({
        path: '/regional/' + tab,
        element: <Suspense fallback={routeFallback}><PAGES.regional /></Suspense>,
      })),
      ...NAV_ITEMS.map((item) => {
        const PageComponent = PAGES[item.key];
        return {
          path: item.path,
          element: (
            <Suspense fallback={routeFallback}>
              <PageComponent />
            </Suspense>
          ),
        };
      }),
      { path: '/app/factories/:factoryId/studio', element: <div className="solar-workspace h-full"><Suspense fallback={routeFallback}><FactoryStudioRoute /></Suspense></div> },
      { path: '/app/projects', element: <Navigate to={HOME_PATH} replace /> },
      { path: '/app/assessment/review', element: <Suspense fallback={routeFallback}><EvidenceReviewPage /></Suspense> },
      {
        path: '/app/projects/:projectId',
        element: <ProjectContext />,
        errorElement: <RouteErrorBoundary />,
        children: [
          { path: 'assessment', element: <Suspense fallback={routeFallback}><PAGES.assessment /></Suspense> },
          { path: 'assessment/review', element: <Suspense fallback={routeFallback}><EvidenceReviewPage /></Suspense> },
          { path: 'studio', element: <div className="solar-workspace h-full"><Suspense fallback={routeFallback}><StudioSlot /></Suspense></div> },
          { path: 'policy', element: <Suspense fallback={routeFallback}><PAGES.policy /></Suspense> },
          { path: 'finance', element: <Suspense fallback={routeFallback}><PAGES.finance /></Suspense> },
          { path: 'adoption', element: <Suspense fallback={routeFallback}><PAGES.adoption /></Suspense> },
          { path: 'monitor', element: <Suspense fallback={routeFallback}><PAGES.monitor /></Suspense> },
          { path: 'monitor/review/:eventId', element: <Suspense fallback={routeFallback}><DiagnosisReviewPage /></Suspense> },
          { path: 'reports', element: <Suspense fallback={routeFallback}><PAGES.reports /></Suspense> },
        ],
      },
      { path: '/admin/policies', element: <Suspense fallback={routeFallback}><PolicyAdminListPage /></Suspense> },
      { path: '/admin/policies/:id', element: <Suspense fallback={routeFallback}><PolicyAdminDetailPage /></Suspense> },
      { path: '*', element: <NotFoundPage /> },
    ],
  },
];

export const router = createBrowserRouter(routes);
