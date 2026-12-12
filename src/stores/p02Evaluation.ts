import { create } from 'zustand';
import type { EvaluateRequest, EvaluateResponse } from '@/services/contracts/ServiceAdapter';
import { services } from '@/services';
import { toServiceError } from '@/services/errors';
import type { ServiceError } from '@/contracts/domain';
import { emit, subscribe } from './events';
import { currentResetGeneration, registerReset } from './reset';

export type SharedEvaluationState =
  | { status: 'idle'; response: null; error: null; stale: boolean; requestId: null }
  | { status: 'loading'; response: EvaluateResponse | null; error: null; stale: boolean; requestId: string }
  | { status: 'success'; response: EvaluateResponse; error: null; stale: boolean; requestId: string }
  | { status: 'error'; response: EvaluateResponse | null; error: ServiceError; stale: boolean; requestId: string };

interface P02EvaluationStore {
  records: Record<string, SharedEvaluationState>;
  resetSequence: number;
}

const initialState: P02EvaluationStore = { records: {}, resetSequence: 0 };
export const useP02Evaluation = create<P02EvaluationStore>(() => initialState);
let requestCounter = 0;
const latestByScenario = new Map<string, string>();
const pending = new Map<string, AbortController>();

export function scenarioEvaluationKey(request: Pick<EvaluateRequest, 'projectId' | 'scenarioId' | 'revision' | 'inputHash'>): string {
  return [request.projectId, request.scenarioId, request.revision, request.inputHash].join('::');
}

function logicalKey(request: Pick<EvaluateRequest, 'projectId' | 'scenarioId'>): string {
  return `${request.projectId}::${request.scenarioId}`;
}

export function hashScenarioInputs(input: unknown): string {
  const value = JSON.stringify(input);
  let hash = 2166136261;
  for (let index = 0; index < value.length; index += 1) {
    hash ^= value.charCodeAt(index);
    hash = Math.imul(hash, 16777619);
  }
  return `P02-${(hash >>> 0).toString(16).padStart(8, '0')}`;
}

/** Shared asynchronous evaluation with request, revision, identity and reset-generation guards. */
export async function evaluateSharedScenario(inputRequest: EvaluateRequest, signal?: AbortSignal): Promise<EvaluateResponse | null> {
  if (signal?.aborted) return null;
  const request = structuredClone(inputRequest);
  const key = scenarioEvaluationKey(request);
  const routeKey = logicalKey(request);
  const requestId = `P02-${++requestCounter}`;
  const generation = currentResetGeneration();
  const controller = new AbortController();
  const previous = pending.get(routeKey);
  previous?.abort();
  pending.set(routeKey, controller);
  const onAbort = () => controller.abort();
  signal?.addEventListener('abort', onAbort, { once: true });
  latestByScenario.set(routeKey, requestId);
  useP02Evaluation.setState((state) => ({
    records: {
      ...state.records,
      [key]: { status: 'loading', response: state.records[key]?.response ?? null, error: null, stale: false, requestId },
    },
  }));
  try {
    const response = await services.evaluateScenario(request, controller.signal);
    const isCurrent = latestByScenario.get(routeKey) === requestId && currentResetGeneration() === generation && !controller.signal.aborted;
    const matches = response.projectId === request.projectId && response.scenarioId === request.scenarioId && response.revision === request.revision && response.inputHash === request.inputHash;
    if (!isCurrent || !matches) return null;
    useP02Evaluation.setState((state) => ({ records: { ...state.records, [key]: { status: 'success', response, error: null, stale: false, requestId } } }));
    emit({ type: 'SCENARIO_EVALUATED', projectId: request.projectId, scenarioId: request.scenarioId, revision: request.revision });
    return response;
  } catch (error) {
    const isCurrent = latestByScenario.get(routeKey) === requestId && currentResetGeneration() === generation;
    if (!isCurrent || controller.signal.aborted) return null;
    useP02Evaluation.setState((state) => ({ records: { ...state.records, [key]: { status: 'error', response: null, error: toServiceError(error), stale: false, requestId } } }));
    return null;
  } finally {
    signal?.removeEventListener('abort', onAbort);
    if (pending.get(routeKey) === controller) pending.delete(routeKey);
  }
}

subscribe((event) => {
  if (event.type !== 'ASSESSMENT_INPUT_CHANGED' && event.type !== 'POLICY_VERSION_PUBLISHED') return;
  useP02Evaluation.setState((state) => {
    const records = { ...state.records };
    for (const [key, record] of Object.entries(records)) {
      const affected = event.type === 'ASSESSMENT_INPUT_CHANGED' ? record.response?.projectId === event.projectId : record.response?.evaluation?.scenarioInput.policyVersionIds.includes(event.priorVersionId);
      if (affected && record.status === 'success') records[key] = { ...record, stale: true };
    }
    return { records };
  });
});

function resetP02Evaluation() {
  for (const controller of pending.values()) controller.abort();
  pending.clear();
  latestByScenario.clear();
  useP02Evaluation.setState((state) => ({ records: {}, resetSequence: state.resetSequence + 1 }));
}

registerReset('p02:evaluation', resetP02Evaluation);
