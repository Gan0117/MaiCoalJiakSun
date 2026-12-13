import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';
import { emit } from '@/stores/events';
import { registerReset, safeStorage, STORAGE_PREFIX } from '@/stores/reset';
import { createConsentReceipt, type ConsentReceipt, type ContributionField } from './consent';

interface ConsentEvent {
  id: number;
  action: 'granted' | 'revoked';
  at: string;
  receipt: ConsentReceipt;
}

interface PrivacyState {
  receipt: ConsentReceipt | null;
  history: ConsentEvent[];
  grant: (fields: readonly ContributionField[]) => void;
  revoke: () => void;
}

export const usePrivacy = create<PrivacyState>()(
  persist(
    (set) => ({
      receipt: null,
      history: [],
      grant: (fields) => set((state) => {
        if (state.receipt) return state;
        const at = new Date().toISOString();
        const receipt = createConsentReceipt(fields, at);
        emit({ type: 'CONSENT_CHANGED', projectId: 'REGIONAL-AGGREGATE' });
        return { receipt, history: [{ id: state.history.length + 1, at, action: 'granted', receipt }, ...state.history] };
      }),
      revoke: () => set((state) => {
        if (!state.receipt) return state;
        const at = new Date().toISOString();
        const event: ConsentEvent = {
          id: state.history.length + 1, at, action: 'revoked', receipt: state.receipt,
        };
        emit({ type: 'REGIONAL_CONSENT_REVOKED', at });
        return { receipt: null, history: [event, ...state.history] };
      }),
    }),
    {
      name: `${STORAGE_PREFIX}p05:privacy-demo:v1`,
      storage: createJSONStorage(() => safeStorage),
      partialize: ({ receipt, history }) => ({ receipt, history }),
    },
  ),
);

registerReset('p05:privacy', () => {
  usePrivacy.setState({ receipt: null, history: [] });
  usePrivacy.persist.clearStorage();
});
