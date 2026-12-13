/** Read-only Hi3D visual shells per factory (see src/assets/models/manifest.json). */
import manifest from '@/assets/models/manifest.json';

export interface FactoryShell {
  id: string;
  factoryId: string;
  label: string;
  url: string;
  lengthM: number;
  widthM: number;
  heightM: number;
  modelTask: string;
  note: string;
}

interface ReadonlyEntry {
  id: string;
  file: string;
  factoryId?: string;
  viewer?: string;
  label?: string;
  dimensionsM?: { length: number; width: number; height: number };
  provenance: { modelTask: string };
  role: string;
}

function isReadonlyEntry(m: unknown): m is Required<Pick<ReadonlyEntry, 'id' | 'file' | 'factoryId' | 'viewer' | 'dimensionsM' | 'provenance' | 'role'>> & ReadonlyEntry {
  if (!m || typeof m !== 'object') return false;
  const obj = m as Record<string, unknown>;
  const dim = obj.dimensionsM as Record<string, unknown> | undefined;
  const prov = obj.provenance as Record<string, unknown> | undefined;
  return (
    obj.viewer === 'readonly'
    && typeof obj.id === 'string'
    && typeof obj.file === 'string'
    && typeof obj.factoryId === 'string'
    && typeof obj.role === 'string'
    && !!dim
    && typeof dim.length === 'number'
    && typeof dim.width === 'number'
    && typeof dim.height === 'number'
    && !!prov
    && typeof prov.modelTask === 'string'
  );
}

export const FACTORY_SHELLS: FactoryShell[] = (manifest.models as unknown[])
  .filter(isReadonlyEntry)
  .map((m) => ({
    id: m.id,
    factoryId: m.factoryId,
    label: m.label ?? m.id,
    url: m.file,
    lengthM: m.dimensionsM.length,
    widthM: m.dimensionsM.width,
    heightM: m.dimensionsM.height,
    modelTask: m.provenance.modelTask,
    note: m.role,
  }));

export function shellForFactory(factoryId: string | null | undefined): FactoryShell | null {
  return FACTORY_SHELLS.find((s) => s.factoryId === factoryId) ?? null;
}
