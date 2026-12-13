/** Visual-shell constants for factory-a-v2 (see src/assets/models/manifest.json). */
import manifest from '@/assets/models/manifest.json';
import type { Rect } from './layout';

/** Factory A's manifest entry, typed with the calibration fields only it carries. */
export interface FactoryAShellEntry {
  id: string;
  file: string;
  geometryRef: string;
  provenance: { modelTask: string };
  calibration: {
    hallBodyRaw: { x: number[]; z: number[]; groundY: number; roofDeckY: number };
    scale: { x: number; y: number; z: number };
    meshCutHeightM: number;
    annexRectXZ: number[];
  };
}

function isFactoryAShellEntry(m: unknown): m is FactoryAShellEntry {
  if (!m || typeof m !== 'object') return false;
  const obj = m as Record<string, unknown>;
  const cal = obj.calibration as Record<string, unknown> | undefined;
  const prov = obj.provenance as Record<string, unknown> | undefined;
  return (
    obj.id === 'factory-a-v2'
    && typeof obj.file === 'string'
    && typeof obj.geometryRef === 'string'
    && !!prov
    && typeof prov.modelTask === 'string'
    && !!cal
    && typeof cal.meshCutHeightM === 'number'
    && Array.isArray(cal.annexRectXZ)
    && cal.annexRectXZ.length === 4
    && cal.annexRectXZ.every((n) => typeof n === 'number')
  );
}

function toRect(arr: number[]): Rect {
  return [arr[0], arr[1], arr[2], arr[3]];
}

const found = (manifest.models as unknown[]).find(isFactoryAShellEntry);
if (!found) throw new Error('Missing calibrated factory-a-v2 entry in models manifest');

export const FACTORY_A_ENTRY: FactoryAShellEntry = found;

export const FACTORY_A_SHELL = {
  url: found.file,
  geometryRef: found.geometryRef,
  /** Mesh roof was removed above this height; the procedural roof deck starts here. */
  cutHeightM: found.calibration.meshCutHeightM,
  annexRect: toRect(found.calibration.annexRectXZ),
  modelTask: found.provenance.modelTask,
} as const;

/** Parapet above the roof deck (m). */
export const PARAPET_H = 0.6;
export const PARAPET_T = 0.25;
