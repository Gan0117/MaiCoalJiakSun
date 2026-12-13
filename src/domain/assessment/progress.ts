/**
 * Wizard progress, adaptive question ranking and evidence coverage
 * (FR-010, FR-017, FR-018, FR-020). Pure functions so the wizard, the
 * overview and tests share one definition of "complete".
 */
import type { DataQuality, ProjectMode, SiteProfile } from '@/contracts/domain';
import { type Answer, type Answers, type FieldDef, type StepId, FIELD_DEFS, STEPS, fieldsForStep, isAnswered, isApplicable } from './fields';

const FORM_STEPS: StepId[] = ['site', 'operations', 'finance', 'goals'];

/** Seed answers from the site profile, keeping each value's evidence. */
export function seedAnswersFromSite(site: SiteProfile | null, now: string): Answers {
  const out: Answers = {};
  if (!site) return out;
  const rec = site as unknown as Record<string, unknown>;
  for (const def of FIELD_DEFS) {
    const d = rec[def.key] as { value: unknown; evidence?: { quality: DataQuality; origin: Answer['origin']; sourceLabel: string; sourceUrl?: string } } | undefined;
    if (!d || typeof d !== 'object' || !('evidence' in d) || !d.evidence) continue;
    const v = d.value;
    const value = v === null || v === undefined ? null : typeof v === 'object' ? null : (v as string | number | boolean);
    out[def.key] = {
      value,
      unknown: false,
      origin: d.evidence.origin,
      quality: value === null ? 'MISSING' : d.evidence.quality,
      sourceLabel: d.evidence.sourceLabel,
      sourceUrl: d.evidence.sourceUrl,
      updatedAt: now,
    };
  }
  return out;
}

export interface StepProgress {
  step: StepId;
  required: number;
  requiredDone: number;
  optional: number;
  optionalDone: number;
  missingRequired: FieldDef[];
}

export function stepProgress(step: StepId, mode: ProjectMode, answers: Answers): StepProgress {
  const defs = fieldsForStep(step, mode, answers);
  const req = defs.filter((d) => d.requiredFor.includes(mode));
  const opt = defs.filter((d) => !d.requiredFor.includes(mode));
  const missingRequired = req.filter((d) => !isAnswered(answers[d.key]));
  return {
    step,
    required: req.length,
    requiredDone: req.length - missingRequired.length,
    optional: opt.length,
    optionalDone: opt.filter((d) => isAnswered(answers[d.key])).length,
    missingRequired,
  };
}

/** Required answers (or explicit unknowns) across every form step. */
export function overallProgress(mode: ProjectMode, answers: Answers) {
  const steps = FORM_STEPS.map((s) => stepProgress(s, mode, answers));
  const required = steps.reduce((n, s) => n + s.required, 0);
  const done = steps.reduce((n, s) => n + s.requiredDone, 0);
  return { steps, required, done, complete: required > 0 && done === required };
}

export interface RankedQuestion {
  def: FieldDef;
  reason: string;
  affectedPathways: string[];
}

/** Missing high-impact questions first, in the canonical order (FR-017). */
export function rankQuestions(mode: ProjectMode, answers: Answers): RankedQuestion[] {
  const impactRank = { HIGH: 0, MEDIUM: 1, LOW: 2 } as const;
  return FIELD_DEFS.filter((d) => d.questionReason && isApplicable(d, mode, answers) && !isAnswered(answers[d.key]))
    .sort((a, b) => impactRank[a.impact] - impactRank[b.impact] || (a.questionOrder ?? 999) - (b.questionOrder ?? 999))
    .map((def) => ({ def, reason: def.questionReason!, affectedPathways: def.affectedPathways ?? [] }));
}

/** Count of applicable answers by data quality, unanswered counted as MISSING (FR-020). */
export function qualityCoverage(mode: ProjectMode, answers: Answers): Record<DataQuality, number> {
  const out: Record<DataQuality, number> = { VERIFIED: 0, ESTIMATED: 0, ASSUMED: 0, MISSING: 0 };
  for (const d of FIELD_DEFS) {
    if (!isApplicable(d, mode, answers)) continue;
    const a = answers[d.key];
    out[isAnswered(a) && !a!.unknown ? a!.quality : 'MISSING'] += 1;
  }
  return out;
}

export const STEP_ORDER: StepId[] = STEPS.map((s) => s.id);
export { FORM_STEPS };
