import type { FixtureGeometryFuture } from '@/contracts/fixture';

export type RectXZ = [minX: number, minZ: number, maxX: number, maxZ: number];

/** Canonical local roof coordinates are metres: x east, y up, z south. */
export interface PanelLayoutGeometry {
  id: string;
  units: 'metres' | string;
  usableRoofRectXZ: RectXZ;
  roofY: number;
  panelWidthM: number;
  panelLengthM: number;
  pitchX: number;
  pitchZ: number;
  columns: number;
  rows: number;
  obstacleRectsXZ?: RectXZ[];
}
export interface PanelPlacement {
  id: string;
  x: number;
  y: number;
  z: number;
  rotationDeg?: number;
}

export type LayoutConflictKind = 'OUT_OF_BOUNDS' | 'OBSTACLE_INTERSECTION' | 'PANEL_OVERLAP' | 'DUPLICATE_ID' | 'ROOF_AREA_CAPACITY';

export interface LayoutConflict {
  kind: LayoutConflictKind;
  panelIds: string[];
  geometryRef: string;
  detail: string;
}

export interface PanelLayoutValidation {
  geometryRef: string;
  valid: boolean;
  checkedPanels: number;
  conflicts: LayoutConflict[];
}

export interface PanelGridCapacity {
  maxPanels: number;
  capacityKwp: number;
}

/** Adapts the canonical future-development record to the shared local-metre roof validator. */
export function adaptFutureGeometry(geometry: FixtureGeometryFuture): PanelLayoutGeometry {
  return {
    id: geometry.id,
    units: 'metres',
    usableRoofRectXZ: [...geometry.usableRoofRectXZ],
    roofY: geometry.roofY,
    panelWidthM: geometry.panelWidthM,
    panelLengthM: geometry.panelLengthM,
    pitchX: geometry.pitchX,
    pitchZ: geometry.pitchZ,
    columns: geometry.columns,
    rows: geometry.rows,
    obstacleRectsXZ: [],
  };
}

function assertGeometry(geometry: PanelLayoutGeometry): void {
  const [minX, minZ, maxX, maxZ] = geometry.usableRoofRectXZ;
  if (geometry.units !== 'metres' || ![minX, minZ, maxX, maxZ, geometry.roofY, geometry.panelWidthM, geometry.panelLengthM, geometry.pitchX, geometry.pitchZ].every(Number.isFinite)) {
    throw new RangeError('Roof geometry must use finite metre-based dimensions.');
  }
  if (maxX <= minX || maxZ <= minZ || geometry.panelWidthM <= 0 || geometry.panelLengthM <= 0 || geometry.pitchX <= 0 || geometry.pitchZ <= 0) {
    throw new RangeError('Roof bounds, panel dimensions and panel pitches must be positive.');
  }
  if (!Number.isInteger(geometry.columns) || geometry.columns < 1 || !Number.isInteger(geometry.rows) || geometry.rows < 1) {
    throw new RangeError('Panel grid columns and rows must be positive whole numbers.');
  }
}

function bounds(geometry: PanelLayoutGeometry, panel: PanelPlacement): RectXZ {
  const rotation = panel.rotationDeg ?? 0;
  if (!Number.isFinite(rotation) || Math.abs(rotation / 90 - Math.round(rotation / 90)) > 1e-8) {
    throw new RangeError(`Panel ${panel.id} rotation must be a multiple of 90 degrees.`);
  }
  const quarterTurn = Math.abs(Math.round(rotation / 90)) % 2 === 1;
  const width = quarterTurn ? geometry.panelLengthM : geometry.panelWidthM;
  const length = quarterTurn ? geometry.panelWidthM : geometry.panelLengthM;
  return [panel.x - width / 2, panel.z - length / 2, panel.x + width / 2, panel.z + length / 2];
}

function intersects(a: RectXZ, b: RectXZ): boolean {
  const epsilon = 1e-8;
  return a[0] < b[2] - epsilon && a[2] > b[0] + epsilon && a[1] < b[3] - epsilon && a[3] > b[1] + epsilon;
}

/** Emits the canonical column/row formula as a draft panel layout. */
export function generatePanelGrid(geometry: PanelLayoutGeometry, panelCount: number, idPrefix = 'PV'): PanelPlacement[] {
  assertGeometry(geometry);
  if (!Number.isInteger(panelCount) || panelCount < 0 || panelCount > geometry.columns * geometry.rows) {
    throw new RangeError(`Panel count must be a whole number from 0 to ${geometry.columns * geometry.rows}.`);
  }
  const [minX, minZ] = geometry.usableRoofRectXZ;
  return Array.from({ length: panelCount }, (_, index) => {
    const column = index % geometry.columns;
    const row = Math.floor(index / geometry.columns);
    return {
      id: `${idPrefix}-${index + 1}`,
      x: minX + (column + 0.5) * geometry.pitchX,
      y: geometry.roofY + 0.15,
      z: minZ + (row + 0.5) * geometry.pitchZ,
      rotationDeg: 0,
    };
  });
}

export function calculatePanelGridCapacity(geometry: PanelLayoutGeometry, moduleRatingW: number): PanelGridCapacity {
  assertGeometry(geometry);
  if (!Number.isFinite(moduleRatingW) || moduleRatingW <= 0) throw new RangeError('Module rating must be finite and greater than zero watts.');
  const maxPanels = geometry.columns * geometry.rows;
  return { maxPanels, capacityKwp: (maxPanels * moduleRatingW) / 1000 };
}

/** Checks physical panel rectangles against the safe roof bounds, obstacles and one another. */
export function validatePanelLayout(geometry: PanelLayoutGeometry, placements: PanelPlacement[]): PanelLayoutValidation {
  assertGeometry(geometry);
  const [minX, minZ, maxX, maxZ] = geometry.usableRoofRectXZ;
  const safeRoof: RectXZ = [minX, minZ, maxX, maxZ];
  const conflicts: LayoutConflict[] = [];
  const ids = new Set<string>();
  const rectangles = placements.map((panel) => {
    if (!panel.id.trim() || ![panel.x, panel.y, panel.z].every(Number.isFinite)) {
      throw new RangeError('Each panel requires an id and finite local metre coordinates.');
    }
    if (ids.has(panel.id)) conflicts.push({ kind: 'DUPLICATE_ID', panelIds: [panel.id], geometryRef: geometry.id, detail: 'Panel ids must be unique within one proposed layout.' });
    ids.add(panel.id);
    const rectangle = bounds(geometry, panel);
    if (rectangle[0] < safeRoof[0] || rectangle[1] < safeRoof[1] || rectangle[2] > safeRoof[2] || rectangle[3] > safeRoof[3]) {
      conflicts.push({ kind: 'OUT_OF_BOUNDS', panelIds: [panel.id], geometryRef: geometry.id, detail: `Panel ${panel.id} crosses the safe roof bounds.` });
    }
    for (const obstacle of geometry.obstacleRectsXZ ?? []) {
      if (intersects(rectangle, obstacle)) {
        conflicts.push({ kind: 'OBSTACLE_INTERSECTION', panelIds: [panel.id], geometryRef: geometry.id, detail: `Panel ${panel.id} intersects obstacle ${obstacle.join(', ')}.` });
      }
    }
    return { id: panel.id, rectangle };
  });

  for (let i = 0; i < rectangles.length; i += 1) {
    for (let j = i + 1; j < rectangles.length; j += 1) {
      if (intersects(rectangles[i].rectangle, rectangles[j].rectangle)) {
        conflicts.push({ kind: 'PANEL_OVERLAP', panelIds: [rectangles[i].id, rectangles[j].id], geometryRef: geometry.id, detail: `Panels ${rectangles[i].id} and ${rectangles[j].id} overlap.` });
      }
    }
  }
  return { geometryRef: geometry.id, valid: conflicts.length === 0, checkedPanels: placements.length, conflicts };
}
