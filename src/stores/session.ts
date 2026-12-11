/**
 * UI session preferences persisted per browser (interface language).
 */
import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';

export type Lang = 'en' | 'ms';

interface SessionState {
  lang: Lang;
  setLang: (lang: Lang) => void;
}

export const useSession = create<SessionState>()(
  persist(
    (set) => ({
      lang: 'en',
      setLang: (lang) => set({ lang }),
    }),
    {
      name: 'maicoaljiaksun:session',
      storage: createJSONStorage(() => localStorage),
    },
  ),
);
