/**
 * Demo session context (FR-001, FR-108). Role switching is a labelled
 * prototype simulation — never production security (§2).
 */
import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';
import type { Role } from '@/contracts/domain';
import { registerReset, safeStorage, STORAGE_PREFIX } from './reset';

export type Lang = 'en' | 'ms';

interface SessionState {
  role: Role;
  lang: Lang;
  /** User toggled the schematic offline map (FR-008 demo). */
  forceOfflineMap: boolean;
  tourActive: boolean;
  tourStep: number;
  /** The guided tour has been started or dismissed once in this browser. */
  tourSeen: boolean;
  /** Icon-only desktop sidebar. */
  sidebarCollapsed: boolean;
  /** Prototype data notice dismissed for this browser. */
  noticeDismissed: boolean;
  setSidebarCollapsed: (v: boolean) => void;
  dismissNotice: () => void;
  setRole: (r: Role) => void;
  setLang: (l: Lang) => void;
  setForceOfflineMap: (v: boolean) => void;
  startTour: () => void;
  setTourStep: (n: number) => void;
  endTour: () => void;
}

const initial = {
  role: 'BUSINESS' as Role,
  lang: 'en' as Lang,
  forceOfflineMap: import.meta.env.VITE_FORCE_OFFLINE_MAP === '1',
  tourActive: false,
  tourStep: 0,
  tourSeen: false,
  sidebarCollapsed: false,
  noticeDismissed: false,
};

export const useSession = create<SessionState>()(
  persist(
    (set) => ({
      ...initial,
      setRole: (role) => set({ role }),
      setLang: (lang) => set({ lang }),
      setForceOfflineMap: (forceOfflineMap) => set({ forceOfflineMap }),
      // The tour walks the factory owner's journey, so it runs in that role. It
      // only counts as seen once it is finished or closed (endTour), so a
      // first-time visitor who reloads mid-tour gets it again.
      startTour: () => set({ tourActive: true, tourStep: 0, role: 'BUSINESS' }),
      setTourStep: (tourStep) => set({ tourStep }),
      endTour: () => set({ tourActive: false, tourSeen: true }),
      setSidebarCollapsed: (sidebarCollapsed) => set({ sidebarCollapsed }),
      dismissNotice: () => set({ noticeDismissed: true }),
    }),
    {
      name: `${STORAGE_PREFIX}session`,
      storage: createJSONStorage(() => safeStorage),
      partialize: (s) => ({ role: s.role, lang: s.lang, forceOfflineMap: s.forceOfflineMap, sidebarCollapsed: s.sidebarCollapsed, noticeDismissed: s.noticeDismissed, tourSeen: s.tourSeen }),
    },
  ),
);

registerReset('p01:session', () => useSession.setState({ ...initial, lang: useSession.getState().lang }));

export const ROLE_LABELS: Record<Role, string> = {
  BUSINESS: 'Business Owner / Energy Manager',
  APPROVER: 'Business Approver',
  DEVELOPER: 'Developer / Park Operator',
  LANDLORD: 'Landlord',
  PROVIDER: 'EPC / RE Provider',
  FINANCE: 'Finance Partner',
  POLICY_ADMIN: 'Policy Administrator',
  REGIONAL: 'IRDA Regional Analyst',
};
