/**
 * Assessment drafts per project (FR-010–020). Save-and-resume via safe demo
 * persistence. Uploaded user files are NEVER persisted (NFR-022): only demo
 * extraction results (synthetic) and answer provenance are stored.
 */
import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';
import type { AcquisitionTask, ExtractedField, ProjectMode } from '@/contracts/domain';
import type { FixtureBill } from '@/contracts/fixture';
import { type Answers, type AnswerValue, type StepId, unknownAnswer, userAnswer } from '@/domain/assessment/fields';
import type { ConflictResolution } from '@/domain/assessment/conflicts';
import { emit } from './events';
import { registerReset, safeStorage, STORAGE_PREFIX } from './reset';

export interface DemoExtraction {
  documentId: string;
  label: string;
  adapter: 'MOCK' | 'VERIFIED';
  fields: ExtractedField[];
  confirmed: boolean;
  confirmedAt?: string;
}

export interface AssessmentDraft {
  projectId: string;
  mode: ProjectMode;
  revision: number;
  currentStep: StepId;
  completedSteps: StepId[];
  answers: Answers;
  quickScan: boolean;
  extraction: DemoExtraction | null;
  billHistory: FixtureBill[];
  conflictResolutions: Record<string, ConflictResolution>;
  tasks: AcquisitionTask[];
  updatedAt: string;
}

interface AssessmentState {
  drafts: Record<string, AssessmentDraft>;
  initDraft: (projectId: string, mode: ProjectMode, seed: Answers) => void;
  setMode: (projectId: string, mode: ProjectMode) => void;
  setAnswer: (projectId: string, key: string, value: AnswerValue) => void;
  markUnknown: (projectId: string, key: string) => void;
  setStep: (projectId: string, step: StepId) => void;
  completeStep: (projectId: string, step: StepId) => void;
  setQuickScan: (projectId: string, v: boolean) => void;
  setExtraction: (projectId: string, e: DemoExtraction | null, bills?: FixtureBill[]) => void;
  correctField: (projectId: string, key: string, value: string | number | null) => void;
  confirmExtraction: (projectId: string) => void;
  resolveConflict: (projectId: string, key: string, choice: ConflictResolution, documentValue: number, documentSource: string) => void;
  setTasks: (projectId: string, tasks: AcquisitionTask[]) => void;
  upsertTask: (projectId: string, task: AcquisitionTask) => void;
  overrideTask: (projectId: string, taskId: string, value: string, reason: string) => void;
  discardDraft: (projectId: string) => void;
}

const now = () => new Date().toISOString();

function bump(d: AssessmentDraft, field: string): AssessmentDraft {
  const next = { ...d, revision: d.revision + 1, updatedAt: now() };
  emit({ type: 'ASSESSMENT_INPUT_CHANGED', projectId: d.projectId, field, revision: next.revision });
  return next;
}

export const useAssessment = create<AssessmentState>()(
  persist(
    (set, get) => {
      const update = (projectId: string, fn: (d: AssessmentDraft) => AssessmentDraft) => {
        const d = get().drafts[projectId];
        if (!d) return;
        set((s) => ({ drafts: { ...s.drafts, [projectId]: fn(d) } }));
      };
      return {
        drafts: {},
        initDraft: (projectId, mode, seed) => {
          if (get().drafts[projectId]) return;
          set((s) => ({
            drafts: {
              ...s.drafts,
              [projectId]: {
                projectId,
                mode,
                revision: 1,
                currentStep: 'site',
                completedSteps: [],
                answers: seed,
                quickScan: false,
                extraction: null,
                billHistory: [],
                conflictResolutions: {},
                tasks: [],
                updatedAt: now(),
              },
            },
          }));
        },
        setMode: (projectId, mode) => update(projectId, (d) => bump({ ...d, mode, completedSteps: [] }, 'mode')),
        setAnswer: (projectId, key, value) =>
          update(projectId, (d) => bump({ ...d, answers: { ...d.answers, [key]: userAnswer(d.answers[key], value, now()) } }, key)),
        markUnknown: (projectId, key) =>
          update(projectId, (d) => bump({ ...d, answers: { ...d.answers, [key]: unknownAnswer(d.answers[key], now()) } }, key)),
        setStep: (projectId, step) => update(projectId, (d) => ({ ...d, currentStep: step })),
        completeStep: (projectId, step) =>
          update(projectId, (d) => ({ ...d, completedSteps: [...new Set([...d.completedSteps, step])], updatedAt: now() })),
        setQuickScan: (projectId, quickScan) => update(projectId, (d) => bump({ ...d, quickScan }, 'quickScan')),
        setExtraction: (projectId, extraction, bills) =>
          update(projectId, (d) => bump({ ...d, extraction, billHistory: bills ?? d.billHistory }, 'extraction')),
        correctField: (projectId, key, value) =>
          update(projectId, (d) => {
            if (!d.extraction) return d;
            const fields = d.extraction.fields.map((f) =>
              f.key === key ? { ...f, correctedValue: value, status: value === null ? ('UNKNOWN' as const) : ('CORRECTED' as const) } : f,
            );
            return bump({ ...d, extraction: { ...d.extraction, fields, confirmed: false } }, `bill.${key}`);
          }),
        confirmExtraction: (projectId) =>
          update(projectId, (d) => {
            if (!d.extraction) return d;
            const fields = d.extraction.fields.map((f) => (f.status === 'REVIEW_REQUIRED' ? { ...f, status: 'CONFIRMED' as const } : f));
            return bump({ ...d, extraction: { ...d.extraction, fields, confirmed: true, confirmedAt: now() } }, 'bill.confirmed');
          }),
        resolveConflict: (projectId, key, choice, documentValue, documentSource) =>
          update(projectId, (d) => {
            const answers = { ...d.answers };
            if (choice === 'DOCUMENT') {
              const prev = answers[key];
              answers[key] = {
                value: documentValue,
                unknown: false,
                origin: 'DOCUMENT',
                quality: 'ASSUMED',
                sourceLabel: `${documentSource} (synthetic demo document)`,
                original: prev?.original ?? (prev ? { value: prev.value, origin: prev.origin, quality: prev.quality, sourceLabel: prev.sourceLabel } : undefined),
                updatedAt: now(),
              };
            }
            return bump({ ...d, answers, conflictResolutions: { ...d.conflictResolutions, [key]: choice } }, `conflict.${key}`);
          }),
        setTasks: (projectId, tasks) => update(projectId, (d) => ({ ...d, tasks })),
        upsertTask: (projectId, task) =>
          update(projectId, (d) => ({ ...d, tasks: d.tasks.some((t) => t.id === task.id) ? d.tasks.map((t) => (t.id === task.id ? { ...task, override: t.override } : t)) : [...d.tasks, task] })),
        overrideTask: (projectId, taskId, value, reason) =>
          update(projectId, (d) =>
            bump(
              {
                ...d,
                tasks: d.tasks.map((t) =>
                  t.id === taskId ? { ...t, status: 'NEEDS_REVIEW', quality: 'ASSUMED', override: { value, reason, origin: 'USER', at: now() } } : t,
                ),
              },
              `task.${taskId}`,
            ),
          ),
        discardDraft: (projectId) =>
          set((s) => {
            const drafts = { ...s.drafts };
            delete drafts[projectId];
            return { drafts };
          }),
      };
    },
    {
      name: `${STORAGE_PREFIX}p01:assessment`,
      storage: createJSONStorage(() => safeStorage),
      version: 1,
      // NFR-022: Keep raw OCR bill extraction, bill history, and private financial answers in memory only.
      partialize: (state) => ({
        drafts: Object.fromEntries(
          Object.entries(state.drafts).map(([id, d]) => {
            const safeAnswers = { ...d.answers };
            for (const key of ['availableCashRm', 'reserveRm', 'budgetRm', 'annualDemandKwh', 'maxDemandKw', 'monthlyBillRm']) {
              delete safeAnswers[key];
            }
            return [id, { ...d, answers: safeAnswers, extraction: null, billHistory: [] }];
          }),
        ),
      }),
    },
  ),
);

registerReset('p01:assessment', () => {
  useAssessment.setState({ drafts: {} });
  useAssessment.persist.clearStorage();
});
