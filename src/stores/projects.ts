/**
 * Project context (FR-003). Persists only safe demo state: IDs, user-created
 * project shells and UI flags — never documents, bills or finance records.
 */
import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';
import type { ProjectMode, ProjectSummary } from '@/contracts/domain';
import type { LonLat } from '@/domain/geometry/polygon';
import { registerReset, safeStorage, STORAGE_PREFIX } from './reset';

export interface NewProjectInput {
  name: string;
  mode: ProjectMode;
  siteLabel: string;
  polygon?: LonLat[];
  areaM2?: number;
}

export interface UserProject extends ProjectSummary {
  polygon?: LonLat[];
  areaM2?: number;
}

interface ProjectState {
  activeProjectId: string | null;
  scenarioSelections: Record<string, string>;
  userProjects: UserProject[];
  archivedIds: string[];
  readNotificationIds: string[];
  setActive: (id: string | null) => void;
  selectScenario: (projectId: string, scenarioId: string) => void;
  createProject: (input: NewProjectInput, now?: string) => UserProject;
  archive: (id: string) => void;
  unarchive: (id: string) => void;
  markRead: (id: string) => void;
}

const initial = { activeProjectId: null, scenarioSelections: {}, userProjects: [], archivedIds: [], readNotificationIds: [] };

export const useProjects = create<ProjectState>()(
  persist(
    (set, get) => ({
      ...initial,
      setActive: (activeProjectId) => set({ activeProjectId }),
      selectScenario: (projectId, scenarioId) => set((state) => ({ scenarioSelections: { ...state.scenarioSelections, [projectId]: scenarioId } })),
      createProject: (input, now = new Date().toISOString()) => {
        const n = get().userProjects.length + 1;
        const id = `PROJ-U${String(n).padStart(2, '0')}`;
        const project: UserProject = {
          id,
          siteId: `SITE-U${String(n).padStart(2, '0')}`,
          mode: input.mode,
          selectedScenarioId: '',
          status: 'DRAFT',
          name: input.name.trim() || `Untitled ${input.mode === 'FUTURE' ? 'development' : 'site'}`,
          siteLabel: input.siteLabel,
          owner: 'Demo business owner',
          lifecycleStage: input.mode === 'FUTURE' ? 'Planning' : 'Assessment',
          lastUpdated: now,
          evidenceCount: 0,
          blockerCount: 0,
          isDemo: true,
          isUserCreated: true,
          polygon: input.polygon,
          areaM2: input.areaM2,
        };
        set((s) => ({ userProjects: [...s.userProjects, project], activeProjectId: id }));
        return project;
      },
      archive: (id) => set((s) => ({ archivedIds: [...new Set([...s.archivedIds, id])], activeProjectId: s.activeProjectId === id ? null : s.activeProjectId })),
      unarchive: (id) => set((s) => ({ archivedIds: s.archivedIds.filter((x) => x !== id) })),
      markRead: (id) => set((s) => ({ readNotificationIds: [...new Set([...s.readNotificationIds, id])] })),
    }),
    { name: `${STORAGE_PREFIX}p01:projects`, storage: createJSONStorage(() => safeStorage) },
  ),
);

registerReset('p01:projects', () => useProjects.setState({ ...initial }));
