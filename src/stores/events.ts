/**
 * Cross-screen event bus (§9.4). P01 emits ASSESSMENT_INPUT_CHANGED and
 * DEMO_RESET; other packages subscribe through the same module.
 */
import type { AppEvent } from '@/contracts/domain';

type Listener = (e: AppEvent) => void;

const listeners = new Set<Listener>();
export interface LoggedEvent {
  at: string;
  event: AppEvent;
}
const log: LoggedEvent[] = [];
const MAX_LOG = 50;

export function emit(event: AppEvent) {
  log.unshift({ at: new Date().toISOString(), event });
  if (log.length > MAX_LOG) log.length = MAX_LOG;
  for (const l of [...listeners]) l(event);
}

export function subscribe(listener: Listener): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function recentEvents(): readonly LoggedEvent[] {
  return log;
}

export function clearEventLog() {
  log.length = 0;
}
