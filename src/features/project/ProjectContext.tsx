/**
 * Resolves /app/projects/:projectId to its ProjectSummary and hands it to
 * nested project pages (such as the Energy Studio) through outlet context.
 */
import { Outlet, useParams } from 'react-router-dom';
import { LoadingBlock } from '@/components/feedback/States';
import NotFoundPage from '@/features/not-found/NotFoundPage';
import { useProjectList } from '@/features/projects/useProjectList';

export default function ProjectContext() {
  const { projectId } = useParams();
  const { projects, status } = useProjectList();
  const project = projects.find((p) => p.id === projectId);
  if (project) return <Outlet context={project} />;
  if (status === 'loading' || status === 'idle') return <LoadingBlock rows={4} />;
  return <NotFoundPage />;
}
