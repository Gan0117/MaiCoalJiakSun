import type { PolicyVersionRecord, PolicyVerificationState } from '@/domain/policy/evaluation';

export type PolicyDraftStatus = 'DRAFT' | 'IN_REVIEW' | 'ACCEPTED' | 'REJECTED' | 'PUBLISHED_DEMO';
export type PolicyHistoryAction = 'DRAFT_CREATED' | 'ROLLBACK_DRAFT_CREATED' | 'TEST_PASSED' | 'TEST_FAILED' | 'SUBMITTED_FOR_REVIEW' | 'REVIEW_ACCEPTED' | 'REVIEW_REJECTED' | 'DEMO_PUBLISHED';

export interface PolicyTestOutcome {
  testId: string;
  passed: boolean;
  detail: string;
  testedBy: string;
  at: string;
}

export interface PolicyHistoryEntry {
  action: PolicyHistoryAction;
  actorId: string;
  at: string;
  detail: string;
}

export interface PolicyDraft {
  draftId: string;
  baseVersionId: string;
  authorId: string;
  version: PolicyVersionRecord;
  status: PolicyDraftStatus;
  requiredTestIds: string[];
  testOutcomes: PolicyTestOutcome[];
  reviewerId: string | null;
  reviewNotes: string | null;
  publishedAt: string | null;
  history: PolicyHistoryEntry[];
}

export interface PolicyVersionDiff {
  field: keyof PolicyVersionRecord;
  before: string;
  after: string;
}

export interface PolicyImpactScenario {
  scenarioId: string;
  revision: number;
  policyVersionIds: string[];
}

export interface StalePolicyImpact {
  scenarioId: string;
  historicalRevision: number;
  priorPolicyVersionId: string;
  successorPolicyVersionId: string;
  stale: true;
  historicalEvaluationPreserved: true;
}

function copyVersion(version: PolicyVersionRecord, id: string, verificationState: PolicyVerificationState, patch: Partial<Omit<PolicyVersionRecord, 'id' | 'verificationState'>> = {}): PolicyVersionRecord {
  return {
    ...version,
    ...patch,
    id,
    ruleSetId: version.ruleSetId ?? version.id,
    verificationState,
    ruleSummaries: [...(patch.ruleSummaries ?? version.ruleSummaries)],
  };
}

function history(action: PolicyHistoryAction, actorId: string, at: string, detail: string): PolicyHistoryEntry {
  return { action, actorId, at, detail };
}

function requireEditable(draft: PolicyDraft): void {
  if (draft.status !== 'DRAFT') throw new Error(`Policy draft is not editable from ${draft.status}.`);
}

function hasAllRequiredTestsPassed(draft: PolicyDraft): boolean {
  return draft.requiredTestIds.every((testId) => draft.testOutcomes.find((outcome) => outcome.testId === testId)?.passed === true);
}

export function createPolicyDraft(
  base: PolicyVersionRecord,
  newVersionId: string,
  authorId: string,
  requiredTestIds: string[],
  changes: Partial<Omit<PolicyVersionRecord, 'id' | 'verificationState'>> = {},
  at = new Date().toISOString(),
): PolicyDraft {
  if (!newVersionId.trim() || newVersionId === base.id) throw new RangeError('A policy draft requires a new, distinct version id.');
  if (!authorId.trim()) throw new RangeError('A policy draft requires an author id.');
  if (new Set(requiredTestIds).size !== requiredTestIds.length || requiredTestIds.some((id) => !id.trim())) {
    throw new RangeError('Required policy test ids must be non-empty and unique.');
  }
  return {
    draftId: `DRAFT-${newVersionId}`,
    baseVersionId: base.id,
    authorId,
    version: copyVersion(base, newVersionId, 'DRAFT', changes),
    status: 'DRAFT',
    requiredTestIds: [...requiredTestIds],
    testOutcomes: [],
    reviewerId: null,
    reviewNotes: null,
    publishedAt: null,
    history: [history('DRAFT_CREATED', authorId, at, `Draft created from ${base.id}; source verification remains pending.`)],
  };
}

export function comparePolicyVersions(before: PolicyVersionRecord, after: PolicyVersionRecord): PolicyVersionDiff[] {
  const fields: (keyof PolicyVersionRecord)[] = [
    'id', 'programme', 'authority', 'jurisdiction', 'sourceUrl', 'sourceId', 'effectiveFrom', 'effectiveTo', 'published', 'verificationState', 'ruleSummaries',
  ];
  return fields.flatMap((field) => {
    const prior = before[field];
    const next = after[field];
    if (JSON.stringify(prior) === JSON.stringify(next)) return [];
    return [{
      field,
      before: Array.isArray(prior) ? prior.join('\n') : prior === null ? '—' : String(prior),
      after: Array.isArray(next) ? next.join('\n') : next === null ? '—' : String(next),
    }];
  });
}

export function recordPolicyTestOutcome(
  draft: PolicyDraft,
  testId: string,
  passed: boolean,
  detail: string,
  testedBy: string,
  at: string,
): PolicyDraft {
  requireEditable(draft);
  if (!draft.requiredTestIds.includes(testId)) throw new RangeError(`Test ${testId} is not required by this draft.`);
  if (!testedBy.trim() || !detail.trim()) throw new RangeError('Test result requires a tester and an evidence note.');
  const outcome = { testId, passed, detail, testedBy, at };
  const testOutcomes = [...draft.testOutcomes.filter((item) => item.testId !== testId), outcome];
  return {
    ...draft,
    testOutcomes,
    history: [...draft.history, history(passed ? 'TEST_PASSED' : 'TEST_FAILED', testedBy, at, `${testId}: ${detail}`)],
  };
}

export function submitPolicyDraftForReview(draft: PolicyDraft, actorId: string, at: string): PolicyDraft {
  requireEditable(draft);
  if (!hasAllRequiredTestsPassed(draft)) throw new Error('All required tests must pass before review submission.');
  if (!actorId.trim()) throw new RangeError('Review submission requires an actor id.');
  return {
    ...draft,
    status: 'IN_REVIEW',
    history: [...draft.history, history('SUBMITTED_FOR_REVIEW', actorId, at, 'Required policy tests passed; reviewer decision is pending.')],
  };
}

export function reviewPolicyDraft(
  draft: PolicyDraft,
  decision: { decision: 'ACCEPT' | 'REJECT'; reviewerId: string; notes: string; at: string },
): PolicyDraft {
  if (decision.decision === 'ACCEPT' && !hasAllRequiredTestsPassed(draft)) {
    throw new Error('All required tests must pass before policy acceptance.');
  }
  if (draft.status !== 'IN_REVIEW') throw new Error('Policy draft must be submitted for review before a reviewer decision.');
  if (decision.reviewerId === draft.authorId) throw new Error('Policy review requires a different user from the draft author.');
  if (!decision.notes.trim()) throw new RangeError('Reviewer notes are required.');
  const accepted = decision.decision === 'ACCEPT';
  return {
    ...draft,
    status: accepted ? 'ACCEPTED' : 'REJECTED',
    reviewerId: decision.reviewerId,
    reviewNotes: decision.notes,
    history: [...draft.history, history(accepted ? 'REVIEW_ACCEPTED' : 'REVIEW_REJECTED', decision.reviewerId, decision.at, decision.notes)],
  };
}

export function publishPolicyDraft(draft: PolicyDraft, actorId: string, at: string): PolicyDraft {
  if (draft.status !== 'ACCEPTED') throw new Error('Only an accepted policy draft can be demo-published.');
  if (!hasAllRequiredTestsPassed(draft)) throw new Error('All required tests must pass before demo publication.');
  if (!actorId.trim()) throw new RangeError('Demo publication requires an actor id.');
  return {
    ...draft,
    status: 'PUBLISHED_DEMO',
    version: copyVersion(draft.version, draft.version.id, 'DEMO_HYPOTHETICAL'),
    publishedAt: at,
    history: [...draft.history, history('DEMO_PUBLISHED', actorId, at, 'Published to this prototype only; no government or utility publication is implied.')],
  };
}

/** Starts a new review-gated successor using historical rule content as its draft source. */
export function createPolicyRollbackDraft(
  current: PolicyVersionRecord,
  historical: PolicyVersionRecord,
  successorVersionId: string,
  authorId: string,
  requiredTestIds: string[],
  at = new Date().toISOString(),
): PolicyDraft {
  const draft = createPolicyDraft(historical, successorVersionId, authorId, requiredTestIds, {
    effectiveFrom: null,
    effectiveTo: null,
    published: null,
  }, at);
  return {
    ...draft,
    baseVersionId: current.id,
    history: [history('ROLLBACK_DRAFT_CREATED', authorId, at, `New successor draft ${successorVersionId} restores rule content from ${historical.id}; current ${current.id} remains unchanged.`)],
  };
}

/** Identifies evaluations that reference a superseded policy version; snapshots remain untouched. */
export function markPolicyImpactStale(
  scenarios: PolicyImpactScenario[],
  priorPolicyVersionId: string,
  successorPolicyVersionId: string,
): StalePolicyImpact[] {
  if (priorPolicyVersionId === successorPolicyVersionId) throw new RangeError('A successor must have a different policy version id.');
  return scenarios.filter((scenario) => scenario.policyVersionIds.includes(priorPolicyVersionId)).map((scenario) => ({
    scenarioId: scenario.scenarioId,
    historicalRevision: scenario.revision,
    priorPolicyVersionId,
    successorPolicyVersionId,
    stale: true,
    historicalEvaluationPreserved: true,
  }));
}
