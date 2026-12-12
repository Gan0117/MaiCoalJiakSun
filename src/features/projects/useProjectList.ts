/**
 * Public project context for all packages: canonical demo projects from the
 * adapter plus user-created shells, excluding archived ones.
 */
import { useMemo } from 'react';
import type { ProjectSummary } from '@/contracts/domain';
import { useAsync } from '@/hooks/useAsync';
import { services } from '@/services';
import { useProjects } from '@/stores/projects';
import { useSession } from '@/stores/session';

const BUSINESS = new Set(['BUSINESS', 'APPROVER', 'DEVELOPER']);

export function useProjectList(includeArchived = false) {
  const role = useSession((s) => s.role);
  const userProjects = useProjects((s) => s.userProjects);
  const archivedIds = useProjects((s) => s.archivedIds);
  const q = useAsync((_signal) => services.listProjects({ role }), [role], BUSINESS.has(role));

  const projects = useMemo<ProjectSummary[]>(() => {
    const all = [...(q.data ?? []), ...userProjects];
    return includeArchived ? all.map((p) => ({ ...p, archived: archivedIds.includes(p.id) })) : all.filter((p) => !archivedIds.includes(p.id));
  }, [q.data, userProjects, archivedIds, includeArchived]);

  return { projects, status: BUSINESS.has(role) ? q.status : ('success' as const), error: q.error, reload: q.reload };
}

export function useActiveProject() {
  const activeId = useProjects((s) => s.activeProjectId);
  const { projects, status } = useProjectList();
  return { project: projects.find((p) => p.id === activeId) ?? null, status, projects };
}
