import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';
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
        return { receipt, history: [{ id: state.history.length + 1, at, action: 'granted', receipt }, ...state.history] };
      }),
      revoke: () => set((state) => {
        if (!state.receipt) return state;
        const event: ConsentEvent = {
          id: state.history.length + 1, at: new Date().toISOString(), action: 'revoked', receipt: state.receipt,
        };
        return { receipt: null, history: [event, ...state.history] };
      }),
    }),
    {
      name: 'maicoaljiaksun:p05:privacy-demo:v1',
      storage: createJSONStorage(() => localStorage),
      partialize: ({ receipt, history }) => ({ receipt, history }),
    },
  ),
);
