/**
 * Account-scoped factory list for the single enterprise workspace, plus the
 * factory that owns the active project (so PROJ-C resolves to Factory 01).
 */
import { useMemo } from 'react';
import { factoriesForAccount, factoryForProject, type Factory } from '@/domain/enterprise/factories';
import { useProjects } from '@/stores/projects';
import { useSession } from '@/stores/session';

export function useFactories(): Factory[] {
  const role = useSession((s) => s.role);
  return useMemo(() => factoriesForAccount(role), [role]);
}

export function useActiveFactory(): Factory | null {
  const factories = useFactories();
  const activeProjectId = useProjects((s) => s.activeProjectId);
  return useMemo(() => factoryForProject(factories, activeProjectId), [factories, activeProjectId]);
}
