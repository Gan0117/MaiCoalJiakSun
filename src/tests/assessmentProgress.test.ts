import { describe, expect, it } from 'vitest';
import { overallProgress, qualityCoverage, rankQuestions, stepProgress } from '@/domain/assessment/progress';
import type { Answers } from '@/domain/assessment/fields';

const user = (value: string | number | null, unknown = false) => ({ value, unknown, origin: 'USER' as const, quality: unknown ? ('MISSING' as const) : ('ASSUMED' as const), sourceLabel: 'test' });

describe('assessment progress (FR-010/017/018/020)', () => {
  it('asks for consent and lease only when the site is rented', () => {
    const owned: Answers = { ownership: user('OWNED') };
    const rented: Answers = { ownership: user('RENTED') };
    const keys = (a: Answers) => rankQuestions('EXISTING', a).map((q) => q.def.key);
    expect(keys(owned)).not.toContain('consent');
    expect(keys(rented)).toEqual(expect.arrayContaining(['consent', 'leaseEnd']));
  });

  it('counts an explicit unknown as answered but as missing evidence', () => {
    const a: Answers = { annualDemandKwh: user(null, true) };
    const ops = stepProgress('operations', 'EXISTING', a);
    expect(ops.missingRequired.map((d) => d.key)).not.toContain('annualDemandKwh');
    expect(qualityCoverage('EXISTING', a).MISSING).toBeGreaterThan(0);
  });

  it('future development does not require a bill or demand figure', () => {
    const p = overallProgress('FUTURE', {});
    const keys = p.steps.flatMap((s) => s.missingRequired.map((d) => d.key));
    expect(keys).not.toContain('annualDemandKwh');
    expect(keys).toContain('proposedAreaM2');
  });
});
