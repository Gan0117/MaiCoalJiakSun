/**
 * Route table. Each page is its own lazily loaded file under src/features,
 * so feature owners work in their own folder without touching this file.
 */
import { lazy, Suspense, type ComponentType, type LazyExoticComponent } from 'react';
import { createBrowserRouter, Navigate, type RouteObject } from 'react-router-dom';
import { AppShell } from '@/components/layout/AppShell';
import NotFoundPage from '@/features/not-found/NotFoundPage';
import { FactoryStudioRoute, StudioSlot } from '@/features/enterprise/FactoryStudio';
import ProjectContext from '@/features/project/ProjectContext';
import { HOME_PATH, NAV_ITEMS } from './navigation';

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
};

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

export const routes: RouteObject[] = [
  { path: '/', element: <Navigate to={HOME_PATH} replace /> },
  // Isolated bare layout for external stakeholders: no sidebar, Copilot, or Reset Demo.
  {
    path: '/shared/:shareId',
    element: (
      <div className="min-h-full bg-canvas">
        <Suspense fallback={null}>
          <SharedProposalPage />
        </Suspense>
      </div>
    ),
  },
  {
    element: <AppShell />,
    children: [
      { path: '/app', element: <Navigate to={HOME_PATH} replace /> },
      ...NAV_ITEMS.map((item) => {
        const PageComponent = PAGES[item.key];
        return {
          path: item.path,
          element: (
            <Suspense fallback={null}>
              <PageComponent />
            </Suspense>
          ),
        };
      }),
      { path: '/app/factories/:factoryId/studio', element: <div className="solar-workspace h-full"><Suspense fallback={null}><FactoryStudioRoute /></Suspense></div> },
      {
        path: '/app/projects/:projectId',
        element: <ProjectContext />,
        children: [
          { path: 'studio', element: <div className="solar-workspace h-full"><Suspense fallback={null}><StudioSlot /></Suspense></div> },
          { path: 'policy', element: <Suspense fallback={null}><PAGES.policy /></Suspense> },
          { path: 'finance', element: <Suspense fallback={null}><PAGES.finance /></Suspense> },
          { path: 'adoption', element: <Suspense fallback={null}><PAGES.adoption /></Suspense> },
          { path: 'monitor', element: <Suspense fallback={null}><PAGES.monitor /></Suspense> },
          { path: 'monitor/review/:eventId', element: <Suspense fallback={null}><DiagnosisReviewPage /></Suspense> },
          { path: 'reports', element: <Suspense fallback={null}><PAGES.reports /></Suspense> },
        ],
      },
      { path: '/admin/policies', element: <Suspense fallback={null}><PolicyAdminListPage /></Suspense> },
      { path: '/admin/policies/:id', element: <Suspense fallback={null}><PolicyAdminDetailPage /></Suspense> },
      { path: '*', element: <NotFoundPage /> },
    ],
  },
];

export const router = createBrowserRouter(routes);
