import { useMemo } from 'react';
import type { AssessmentDraft } from '@/stores/assessment';
import { useP02PolicyAdmin } from '@/stores/p02PolicyAdmin';
import { draftKey, saveScenarioDraft, useP02Drafts } from '@/stores/p02Drafts';
import { services } from '@/services';
import { GOLDEN_INPUT_HASH, type EvaluateRequest, type ScenarioDraftInput } from '@/services/contracts/ServiceAdapter';
import { applyAssessmentDraft } from '@/services/p02/assessmentMapping';
import { hashScenarioInputs } from '@/stores/p02Evaluation';
import { useAsync } from './useAsync';
import { useP02ScenarioEvaluation } from './useP02ScenarioEvaluation';

function isEdited(draft: AssessmentDraft): boolean {
  return (
    Object.values(draft.answers).some((answer) => answer.origin === 'USER' || answer.original !== undefined) ||
    Boolean(draft.extraction?.fields.some((field) => field.correctedValue !== undefined)) ||
    draft.tasks.some((task) => Boolean(task.override)) ||
    draft.quickScan
  );
}

/**
 * Resolves the active ScenarioDraftInput (local counterfactual > shared draft >
 * assessment-mapped > canonical fixture) and keeps evaluation synchronised.
 */
export function useP02ScenarioDraft(
  projectId: string,
  scenarioId: string,
  assessmentDraft?: AssessmentDraft,
  override?: ScenarioDraftInput,
  revisionBump = 0,
) {
  const base = useAsync(
    async () => ({
      projectId,
      scenarioId,
      input: await services.getScenarioDraft(projectId, scenarioId),
      futureCases: await services.getFutureDemandCases(projectId),
    }),
    [projectId, scenarioId],
    Boolean(projectId && scenarioId),
  );

  const policyDrafts = useP02PolicyAdmin((state) => state.drafts);
  const shared = useP02Drafts((state) => state.records[draftKey(projectId, scenarioId)]);
  const matches = base.status === 'success' && base.data.projectId === projectId && base.data.scenarioId === scenarioId;
  const canonical = matches ? base.data.input : null;
  const editedAssessment = Boolean(assessmentDraft && isEdited(assessmentDraft));
  const mapped = canonical && assessmentDraft ? applyAssessmentDraft(canonical, assessmentDraft, matches ? base.data.futureCases : []) : canonical;

  const local =
    override && (!override.identity || (override.identity.projectId === projectId && override.identity.scenarioId === scenarioId))
      ? override
      : undefined;

  const scenarioInput = local ?? shared?.input ?? mapped;
  const revision = Math.max(1, assessmentDraft?.revision ?? 1, shared?.revision ?? 0) + (local ? revisionBump : 0);
  const inputHash = !override && !shared && !editedAssessment ? GOLDEN_INPUT_HASH : scenarioInput ? hashScenarioInputs(scenarioInput) : 'MISSING';
  const serializedInput = scenarioInput ? JSON.stringify(scenarioInput) : '';

  const request = useMemo<EvaluateRequest | null>(
    () =>
      scenarioInput
        ? {
            projectId,
            scenarioId,
            revision,
            inputHash,
            scenarioInput: inputHash === GOLDEN_INPUT_HASH ? undefined : scenarioInput,
          }
        : null,
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [projectId, scenarioId, revision, inputHash, serializedInput],
  );

  const evaluation = useP02ScenarioEvaluation(request, revisionBump);
  const underlying = shared?.input ?? mapped;
  const policyUpdates = policyDrafts.filter((draft) => draft.status === 'PUBLISHED_DEMO' && underlying?.policyVersionIds.includes(draft.baseVersionId));

  function applyPolicyUpdates() {
    if (!underlying) return;
    const input = structuredClone(underlying);
    for (const update of policyUpdates) {
      input.policyVersionIds = input.policyVersionIds.map((id) => (id === update.baseVersionId ? update.version.id : id));
    }
    saveScenarioDraft(projectId, scenarioId, input);
  }

  return {
    policyUpdates,
    applyPolicyUpdates,
    base,
    scenarioInput,
    request,
    evaluation,
    edited: Boolean(override || shared || editedAssessment),
  };
}
