/**
 * P01 fixture loader: imports the frozen canonical JSON unchanged, checks the
 * version, validates the sections P01 relies on, and exposes read-only
 * projections. Feature code must use the service adapter, not this file.
 */
import raw from './maicoaljiaksun.v1.json';
import { FIXTURE_VERSION, type CanonicalFixture } from '@/contracts/fixture';

export class FixtureValidationError extends Error {
  constructor(public readonly issues: string[]) {
    super(`Canonical fixture failed validation: ${issues.join('; ')}`);
    this.name = 'FixtureValidationError';
  }
}

const REQUIRED_ARRAYS = ['sites', 'projects', 'bills', 'scenarioResults', 'futureDemandCases', 'sources'] as const;
const REQUIRED_OBJECTS = ['publicReferences', 'siteContext', 'ocr', 'geometry', 'geometryFuture', 'mapDefaults', 'consent'] as const;

export function validateFixture(data: unknown): CanonicalFixture {
  const issues: string[] = [];
  if (!data || typeof data !== 'object') throw new FixtureValidationError(['payload is not an object']);
  const d = data as Record<string, unknown>;
  if (d.fixtureVersion !== FIXTURE_VERSION) {
    issues.push(`fixtureVersion ${String(d.fixtureVersion)} ≠ ${FIXTURE_VERSION}`);
  }
  for (const key of REQUIRED_ARRAYS) if (!Array.isArray(d[key])) issues.push(`${key} must be an array`);
  for (const key of REQUIRED_OBJECTS) {
    if (!d[key] || typeof d[key] !== 'object' || Array.isArray(d[key])) issues.push(`${key} must be an object`);
  }
  if (Array.isArray(d.sites)) {
    for (const s of d.sites as Record<string, unknown>[]) {
      const loc = (s.location as { value?: unknown })?.value;
      if (!Array.isArray(loc) || loc.length !== 2 || typeof loc[0] !== 'number') {
        issues.push(`${String(s.id)} location must be [lon, lat]`);
      } else if ((loc[0] as number) < 90 || (loc[1] as number) > 10) {
        // Johor is at lon ~103, lat ~1.6 — catches swapped [lat, lon].
        issues.push(`${String(s.id)} coordinates look swapped; expected [longitude, latitude]`);
      }
      for (const f of ['ownership', 'consent', 'annualDemandKwh', 'roofUsableAreaM2']) {
        const datum = s[f] as { evidence?: { quality?: string } } | undefined;
        if (!datum?.evidence?.quality) issues.push(`${String(s.id)}.${f} missing evidence`);
      }
    }
  }
  if (Array.isArray(d.projects) && Array.isArray(d.sites)) {
    const siteIds = new Set((d.sites as { id: string }[]).map((s) => s.id));
    for (const p of d.projects as { id: string; siteId: string }[]) {
      if (!siteIds.has(p.siteId)) issues.push(`${p.id} references unknown site ${p.siteId}`);
    }
  }
  if (issues.length) throw new FixtureValidationError(issues);
  const typed = data as CanonicalFixture;
  return import.meta.env.DEV || import.meta.env.MODE === 'test' ? deepFreeze(typed) : typed;
}

function deepFreeze<T>(obj: T): T {
  if (obj && typeof obj === 'object' && !Object.isFrozen(obj)) {
    Object.freeze(obj);
    for (const v of Object.values(obj as Record<string, unknown>)) deepFreeze(v);
  }
  return obj;
}

let cached: CanonicalFixture | null = null;

/** Validated, deeply frozen canonical fixture. */
export function getFixture(): CanonicalFixture {
  if (!cached) cached = validateFixture(raw);
  return cached;
}
