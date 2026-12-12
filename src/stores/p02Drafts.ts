import { create } from 'zustand';
import type { ScenarioDraftInput } from '@/services/contracts/ServiceAdapter';
import { registerReset, currentResetGeneration } from './reset';
import { subscribe } from './events';

export const draftKey = (projectId: string, scenarioId: string) => `${projectId}::${scenarioId}`;
interface DraftRecord { input: ScenarioDraftInput; revision: number; assessmentRevision: number; }
/** Memory only: private finance inputs are never persisted to browser storage. */
export const useP02Drafts = create<{ records: Record<string, DraftRecord>; sequence: number }>(() => ({ records: {}, sequence: 0 }));
export function saveScenarioDraft(projectId: string, scenarioId: string, input: ScenarioDraftInput, minimumRevision = 1): DraftRecord {
  const state = useP02Drafts.getState();
  const record = { input: structuredClone(input), revision: Math.max(minimumRevision, state.sequence + 1, (input.assessmentRevision ?? 1) + 1), assessmentRevision: input.assessmentRevision ?? 0 };
  useP02Drafts.setState({ sequence: record.revision, records: { ...state.records, [draftKey(projectId, scenarioId)]: record } });
  return record;
}
export function clearScenarioDraft(projectId: string, scenarioId: string) {
  const state = useP02Drafts.getState();
  const records = { ...state.records };
  delete records[draftKey(projectId, scenarioId)];
  useP02Drafts.setState({ records, sequence: state.sequence + 1 });
}
export function readScenarioDraft(projectId: string, scenarioId: string): DraftRecord | undefined {
  const record = useP02Drafts.getState().records[draftKey(projectId, scenarioId)];
  return record ? structuredClone(record) : undefined;
}
// New assessment evidence invalidates draft assumptions explicitly; historical fixture snapshots stay untouched.
subscribe(event => {
  if (event.type !== 'ASSESSMENT_INPUT_CHANGED') return;
  const state = useP02Drafts.getState();
  const records = Object.fromEntries(Object.entries(state.records).filter(([key]) => !key.startsWith(`${event.projectId}::`)));
  useP02Drafts.setState({ records, sequence: state.sequence + 1 });
});
registerReset('p02:drafts', () => useP02Drafts.setState({ records: {}, sequence: currentResetGeneration() }));
