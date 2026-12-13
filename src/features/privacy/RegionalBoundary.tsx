import { Navigate, useLocation } from 'react-router-dom';
import type { ReactNode } from 'react';
import { useSession } from '@/stores/session';

// Keep private page loaders unmounted while previewing the analyst role.
export function RegionalBoundary({ children }: { children: ReactNode }) {
  const role = useSession(s => s.role);
  const { pathname } = useLocation();
  const allowed = /^\/regional(?:\/|$)|^\/app\/(privacy|reports)\/?$/i.test(pathname);
  return role === 'REGIONAL' && !allowed ? <Navigate to="/regional" replace /> : children;
}
