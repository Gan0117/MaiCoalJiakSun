/**
 * Saved roof layouts ("designs"): quick, named copies of the panel layout so a
 * user can try several arrangements and go back to any of them. Lighter than
 * scenario versions (snapshots.ts): only the panels are kept, no results, and
 * a design can be renamed or deleted.
 */
import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';
import { registerReset, safeStorage, STORAGE_PREFIX } from '@/stores/reset';
import type { PanelLayout } from './layout';

export interface LayoutDesign {
  id: string;
  projectId: string;
  name: string;
  createdAt: string;
  layout: PanelLayout;
  /** Figures at save time, for the list. */
  kwp: number;
  meanAccess: number | null;
}

interface DesignState {
  designs: LayoutDesign[];
  save: (d: Omit<LayoutDesign, 'id' | 'createdAt'>) => LayoutDesign;
  rename: (id: string, name: string) => void;
  remove: (id: string) => void;
}

let seq = 0;

export const useDesigns = create<DesignState>()(
  persist(
    (set) => ({
      designs: [],
      save: (d) => {
        const design: LayoutDesign = { ...d, id: `DSN-${Date.now().toString(36)}-${(++seq).toString(36)}`, createdAt: new Date().toISOString(), layout: structuredClone(d.layout) };
        set((s) => ({ designs: [design, ...s.designs] }));
        return design;
      },
      rename: (id, name) => set((s) => ({ designs: s.designs.map((d) => (d.id === id ? { ...d, name: name.trim() || d.name } : d)) })),
      remove: (id) => set((s) => ({ designs: s.designs.filter((d) => d.id !== id) })),
    }),
    { name: `${STORAGE_PREFIX}studio:designs`, storage: createJSONStorage(() => safeStorage) },
  ),
);

registerReset('studio:designs', () => {
  safeStorage.removeItem('enerpath-studio-designs');
  useDesigns.setState({ designs: [] });
  useDesigns.persist.clearStorage();
});
