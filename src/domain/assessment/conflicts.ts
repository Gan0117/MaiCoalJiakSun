/**
 * Conflict detection between extracted document values and manually supplied
 * answers (FR-019). Conflicts stay flagged until the user picks a value.
 */
import type { BillSummary } from './bills';
import type { Answers } from './fields';

export type ConflictResolution = 'DOCUMENT' | 'MANUAL';

export interface InputConflict {
  key: string;
  label: string;
  unit: string;
  documentValue: number;
  documentSource: string;
  manualValue: number;
  manualSource: string;
  resolution: ConflictResolution | null;
}

/** Relative tolerance below which values are treated as consistent. */
const TOLERANCE = 0.005;

function differs(a: number, b: number): boolean {
  const scale = Math.max(Math.abs(a), Math.abs(b), 1);
  return Math.abs(a - b) / scale > TOLERANCE;
}

export function detectConflicts(
  answers: Answers,
  bills: BillSummary | null,
  resolutions: Record<string, ConflictResolution | undefined>,
): InputConflict[] {
  const out: InputConflict[] = [];
  if (!bills || bills.count === 0) return out;
  const pairs: { key: string; label: string; unit: string; doc: number | null; source: string }[] = [
    { key: 'annualDemandKwh', label: 'Annual electricity demand', unit: 'kWh', doc: bills.annualImportKwh, source: `Sum of ${bills.count} confirmed bills` },
    { key: 'maxDemandKw', label: 'Maximum demand (12-month mean)', unit: 'kW', doc: bills.meanMaximumDemandKw, source: `Mean MD of ${bills.count} bills` },
  ];
  for (const p of pairs) {
    const a = answers[p.key];
    if (p.doc === null || !a || a.unknown || typeof a.value !== 'number') continue;
    if (differs(p.doc, a.value)) {
      out.push({
        key: p.key,
        label: p.label,
        unit: p.unit,
        documentValue: p.doc,
        documentSource: p.source,
        manualValue: a.value,
        manualSource: a.sourceLabel,
        resolution: resolutions[p.key] ?? null,
      });
    }
  }
  return out;
}
