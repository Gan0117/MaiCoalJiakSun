import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';
import type { PolicyDraft } from '@/domain/policy/versions';
import { registerReset, safeStorage, STORAGE_PREFIX } from './reset';

interface PolicyAdminState {
  drafts: PolicyDraft[];
  addDraft: (draft: PolicyDraft) => void;
  updateDraft: (draft: PolicyDraft) => void;
  clear: () => void;
}

export const useP02PolicyAdmin = create<PolicyAdminState>()(persist(
  (set, get) => ({
    drafts: [],
    addDraft: (draft) => {
      if (get().drafts.some((item) => item.draftId === draft.draftId || item.version.id === draft.version.id)) throw new RangeError('Policy draft or version ID already exists.');
      set((state) => ({ drafts: [...state.drafts, draft] }));
    },
    updateDraft: (draft) => set((state) => ({ drafts: state.drafts.map((item) => item.draftId === draft.draftId ? draft : item) })),
    clear: () => set({ drafts: [] }),
  }),
  { name: `${STORAGE_PREFIX}p02:policy-admin`, storage: createJSONStorage(() => safeStorage), partialize: (state) => ({ drafts: state.drafts }) },
));

export function readPolicyAdminDrafts(): PolicyDraft[] {
  return useP02PolicyAdmin.getState().drafts.map((draft) => ({
    ...draft,
    version: { ...draft.version, ruleSummaries: [...draft.version.ruleSummaries] },
    requiredTestIds: [...draft.requiredTestIds],
    testOutcomes: draft.testOutcomes.map((outcome) => ({ ...outcome })),
    history: draft.history.map((entry) => ({ ...entry })),
  }));
}

export function getPublishedPolicyAdminVersions(): PolicyDraft['version'][] {
  return useP02PolicyAdmin.getState().drafts.filter((draft) => draft.status === 'PUBLISHED_DEMO').map((draft) => ({ ...draft.version, ruleSummaries: [...draft.version.ruleSummaries] }));
}

export function findPolicyAdminDraft(draftId: string): PolicyDraft | null {
  return readPolicyAdminDrafts().find((draft) => draft.draftId === draftId) ?? null;
}

registerReset('p02:policy-admin', () => useP02PolicyAdmin.getState().clear());
