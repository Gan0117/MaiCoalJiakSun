/**
 * Entry point for `/`. There is no landing page: a first-time visitor goes
 * straight into the guided demo, and once they have finished (or closed) it,
 * the app opens directly on the workspace (Factory map, or Regional for IRDA).
 */
import { useEffect } from 'react';
import { Navigate } from 'react-router-dom';
import { useSession } from '@/stores/session';
import { useProjects } from '@/stores/projects';
import { HOME_PATH, homeForRole } from './navigation';

export default function StartRedirect() {
  const tourSeen = useSession((s) => s.tourSeen);
  const role = useSession((s) => s.role);
  const startTour = useSession((s) => s.startTour);
  const setActive = useProjects((s) => s.setActive);
  const firstVisit = !tourSeen;

  useEffect(() => {
    if (!firstVisit) return;
    setActive('PROJ-A');
    startTour();
  }, [firstVisit, setActive, startTour]);

  return <Navigate to={firstVisit ? HOME_PATH : homeForRole(role)} replace />;
}
