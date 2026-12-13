/**
 * Memory-only Zustand store for the Contextual AI Copilot Drawer (§6.11,
 * FR-091, FR-092, FR-093, NFR-022).
 * Per-project conversation threads, drawer open state, and confirmation-gated
 * pending tool-action previews. Registered with registerReset().
 */
import { create } from 'zustand';
import type { Role, ScenarioResult } from '@/contracts/domain';
import type { CopilotMessage, CopilotToolAction } from '@/contracts/p04';
import { services } from '@/services';
import { toServiceError } from '@/services/errors';
import { currentResetGeneration, registerReset } from './reset';

export interface SendCopilotRequest {
  prompt: string;
  projectId: string;
  scenarioId: string;
  panel: string;
  role: Role;
  scenarioResult?: ScenarioResult | null;
}

interface P04CopilotState {
  drawerOpen: boolean;
  threads: Record<string, CopilotMessage[]>;
  pendingAction: { projectId: string; messageId: string; action: CopilotToolAction } | null;
  loading: boolean;
  error: string | null;
  openDrawer: () => void;
  closeDrawer: () => void;
  toggleDrawer: () => void;
  sendMessage: (req: SendCopilotRequest) => Promise<CopilotMessage | null>;
  confirmPendingAction: (projectId: string, messageId: string) => CopilotToolAction | null;
  dismissPendingAction: (projectId: string, messageId: string) => void;
  clearThread: (projectId: string) => void;
}

let userMsgSeq = 0;

export const useP04Copilot = create<P04CopilotState>((set, get) => ({
  drawerOpen: false,
  threads: {},
  pendingAction: null,
  loading: false,
  error: null,

  openDrawer: () => set({ drawerOpen: true }),
  closeDrawer: () => set({ drawerOpen: false }),
  toggleDrawer: () => set((s) => ({ drawerOpen: !s.drawerOpen })),

  async sendMessage(req) {
    const trimmed = req.prompt.trim();
    if (!trimmed) return null;
    const gen = currentResetGeneration();
    const threadKey = req.role === 'REGIONAL' ? 'REGIONAL-AGGREGATE' : req.projectId;
    userMsgSeq += 1;

    const userMessage: CopilotMessage = {
      id: `USR-${Date.now()}-${userMsgSeq}`,
      projectId: threadKey,
      role: 'user',
      content: trimmed,
      createdAt: new Date().toISOString(),
      isScriptedDemo: false,
      contextChips: {
        projectId: threadKey,
        scenarioId: req.role === 'REGIONAL' ? 'AGGREGATE' : req.scenarioId,
        panel: req.panel,
        dataTimestamp: new Date().toISOString(),
      },
      citations: [],
    };

    set((state) => ({
      loading: true,
      error: null,
      threads: {
        ...state.threads,
        [threadKey]: [...(state.threads[threadKey] ?? []), userMessage],
      },
    }));

    try {
      const reply = await services.sendCopilotMessage({ ...req, prompt: trimmed });
      if (currentResetGeneration() !== gen) return null;
      set((state) => ({
        loading: false,
        threads: {
          ...state.threads,
          [threadKey]: [...(state.threads[threadKey] ?? []), reply],
        },
        pendingAction:
          reply.proposedAction && reply.proposedAction.requiresConfirmation
            ? { projectId: threadKey, messageId: reply.id, action: reply.proposedAction }
            : state.pendingAction,
      }));
      return reply;
    } catch (err) {
      if (currentResetGeneration() !== gen) return null;
      set({ loading: false, error: toServiceError(err).message });
      return null;
    }
  },

  confirmPendingAction(projectId, messageId) {
    const thread = get().threads[projectId] ?? [];
    const target = thread.find((m) => m.id === messageId);
    if (!target?.proposedAction) return null;
    const confirmed: CopilotToolAction = { ...target.proposedAction, status: 'CONFIRMED' };
    set((state) => ({
      threads: {
        ...state.threads,
        [projectId]: (state.threads[projectId] ?? []).map((m) =>
          m.id === messageId ? { ...m, proposedAction: confirmed } : m,
        ),
      },
      pendingAction: state.pendingAction?.messageId === messageId ? null : state.pendingAction,
    }));
    return confirmed;
  },

  dismissPendingAction(projectId, messageId) {
    set((state) => ({
      threads: {
        ...state.threads,
        [projectId]: (state.threads[projectId] ?? []).map((m) =>
          m.id === messageId && m.proposedAction
            ? { ...m, proposedAction: { ...m.proposedAction, status: 'DISMISSED' } }
            : m,
        ),
      },
      pendingAction: state.pendingAction?.messageId === messageId ? null : state.pendingAction,
    }));
  },

  clearThread(projectId) {
    set((state) => {
      const threads = { ...state.threads };
      delete threads[projectId];
      return {
        threads,
        pendingAction: state.pendingAction?.projectId === projectId ? null : state.pendingAction,
        error: null,
      };
    });
  },
}));

registerReset('p04:copilot', () => {
  useP04Copilot.setState({ drawerOpen: false, threads: {}, pendingAction: null, loading: false, error: null });
});
