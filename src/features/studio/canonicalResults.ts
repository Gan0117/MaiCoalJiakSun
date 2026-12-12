/**
 * Canonical (unedited) fixture results per pathway, used by the pathway cards
 * and the Results panel so rankings and deltas read against the recommended design.
 */
import type { ScenarioResult } from '@/contracts/domain';
import { useAsync } from '@/hooks/useAsync';
import { services } from '@/services';
import { GOLDEN_INPUT_HASH } from '@/services/contracts/ServiceAdapter';

export type CanonicalResults = Record<string, ScenarioResult | null>;

/** Canonical fixture results for the baseline and each pathway (read-only, not the shared draft store). */
export function useCanonicalResults(projectId: string, ids: string[]) {
  const key = ids.join(',');
  return useAsync(async () => {
    const out: CanonicalResults = {};
    await Promise.all(['P-BASE', ...ids].map(async (id) => {
      const r = await services.evaluateScenario({ projectId, scenarioId: id, revision: 0, inputHash: GOLDEN_INPUT_HASH }).catch(() => null);
      out[id] = r?.result ?? null;
    }));
    return out;
  }, [projectId, key]);
}
