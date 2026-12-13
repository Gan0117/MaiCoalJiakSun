import { useEffect } from 'react';
import { useOutletContext } from 'react-router-dom';
import type { ProjectSummary } from '@/contracts/domain';
import { useProjectList } from '@/features/projects/useProjectList';
import { useProjects } from '@/stores/projects';

/**
 * Resolves the active ProjectSummary whether rendered under /app/projects/:projectId
 * (via Outlet context) or top-level /app/policy & /app/finance routes (via useProjects).
 */
export function useP02Project() {
  const outletProject = useOutletContext<ProjectSummary | undefined>();
  const { projects, status, error, reload } = useProjectList();
  const activeId = useProjects((s) => s.activeProjectId);
  const setActive = useProjects((s) => s.setActive);
  const scenarioSelections = useProjects((s) => s.scenarioSelections);
  const selectScenario = useProjects((s) => s.selectScenario);

  const resolved = outletProject ?? projects.find((p) => p.id === activeId) ?? projects[0] ?? null;

  useEffect(() => {
    if (!outletProject && !activeId && projects[0]) {
      setActive(projects[0].id);
    }
  }, [outletProject, activeId, projects, setActive]);

  const scenarioId = resolved ? scenarioSelections[resolved.id] ?? resolved.selectedScenarioId : '';

  return {
    project: resolved,
    scenarioId,
    projects,
    status: outletProject ? ('success' as const) : status,
    error,
    reload,
    setActive,
    selectScenario,
  };
}
