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

const entries = manifest.models as unknown as ReadonlyEntry[];

export const FACTORY_SHELLS: FactoryShell[] = entries
  .filter((m) => m.viewer === 'readonly' && m.factoryId && m.dimensionsM)
  .map((m) => ({
    id: m.id,
    factoryId: m.factoryId!,
    label: m.label ?? m.id,
    url: m.file,
    lengthM: m.dimensionsM!.length,
    widthM: m.dimensionsM!.width,
    heightM: m.dimensionsM!.height,
    modelTask: m.provenance.modelTask,
    note: m.role,
  }));

export function shellForFactory(factoryId: string | null | undefined): FactoryShell | null {
  return FACTORY_SHELLS.find((s) => s.factoryId === factoryId) ?? null;
}
