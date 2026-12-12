/**
 * Demo reset registry (FR-109, NFR-035). Each feature owner registers a
 * handler; resetDemo() runs them all, clears namespaced demo storage and
 * bumps the reset generation so stale async responses can be discarded.
 */
import { emit, clearEventLog } from './events';

export const STORAGE_PREFIX = 'maicoaljiaksun:';

type ResetHandler = () => void;
const handlers = new Map<string, ResetHandler>();
let generation = 0;

export function registerReset(owner: string, handler: ResetHandler): () => void {
  handlers.set(owner, handler);
  return () => handlers.delete(owner);
}

export function currentResetGeneration(): number {
  return generation;
}

export function resetDemo(): number {
  generation += 1;
  for (const h of handlers.values()) h();
  try {
    const keys: string[] = [];
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i);
      if (k?.startsWith(STORAGE_PREFIX)) keys.push(k);
    }
    keys.forEach((k) => localStorage.removeItem(k));
  } catch {
    /* storage unavailable — in-memory reset still applied */
  }
  clearEventLog();
  emit({ type: 'DEMO_RESET', generation });
  return generation;
}

/** Safe storage wrapper: storage may be blocked (private mode, previews). */
export const safeStorage = {
  getItem: (k: string) => {
    try {
      return localStorage.getItem(k);
    } catch {
      return null;
    }
  },
  setItem: (k: string, v: string) => {
    try {
      localStorage.setItem(k, v);
    } catch {
      /* ignore */
    }
  },
  removeItem: (k: string) => {
    try {
      localStorage.removeItem(k);
    } catch {
      /* ignore */
    }
  },
};
