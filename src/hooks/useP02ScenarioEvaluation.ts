import { useEffect } from 'react';
import type { EvaluateRequest } from '@/services/contracts/ServiceAdapter';
import { evaluateSharedScenario, scenarioEvaluationKey, useP02Evaluation } from '@/stores/p02Evaluation';

/** React view of the shared P02 revision cache; callers supply typed inputs. */
export function useP02ScenarioEvaluation(request: EvaluateRequest | null, retrySequence = 0) {
  const key = request ? scenarioEvaluationKey(request) : null;
  const requestValue = request ? JSON.stringify(request) : '';
  const record = useP02Evaluation((state) => (key ? state.records[key] : undefined));
  const resetSequence = useP02Evaluation((state) => state.resetSequence);

  useEffect(() => {
    if (!request) return;
    const controller = new AbortController();
    void evaluateSharedScenario(request, controller.signal);
    return () => controller.abort();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, requestValue, resetSequence, retrySequence]);

  return record ?? { status: 'idle' as const, response: null, error: null, stale: false, requestId: null };
}
