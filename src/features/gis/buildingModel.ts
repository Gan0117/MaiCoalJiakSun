/** Pure 3D building model helpers (no three.js import; safe for tests). */
import type { SiteGeometry } from '@/services/contracts/ServiceAdapter';

export type CameraPreset = 'iso' | 'top' | 'front';

export interface SceneToggles {
  roofArea: boolean;
  panels: boolean;
  obstacles: boolean;
  neighbour: boolean;
}

export interface SceneModel {
  geometryId: string;
  width: number;
  depth: number;
  height: number;
  roofRect: [number, number, number, number];
  roofY: number;
  panelW: number;
  panelL: number;
  pitchX: number;
  pitchZ: number;
  columns: number;
  panelCount: number;
  obstacles: [number, number, number, number][];
  plot: [number, number, number, number] | null;
  neighbour: { origin: [number, number, number]; width: number; depth: number; height: number } | null;
}

export function toSceneModel(g: SiteGeometry): SceneModel {
  if (g.kind === 'EXISTING') {
    const x = g.geometry;
    return {
      geometryId: x.id,
      width: x.building.width,
      depth: x.building.depth,
      height: x.building.height,
      roofRect: x.usableRoofRectXZ,
      roofY: x.roofY,
      panelW: x.panelWidthM,
      panelL: x.panelLengthM,
      pitchX: x.pitchX,
      pitchZ: x.pitchZ,
      columns: x.columns,
      panelCount: g.proposedPanelCount,
      obstacles: x.obstacleRectsXZ,
      plot: null,
      neighbour: null,
    };
  }
  const x = g.geometry;
  return {
    geometryId: x.id,
    width: x.buildingWidthM,
    depth: x.buildingDepthM,
    height: x.heightM,
    roofRect: x.usableRoofRectXZ,
    roofY: x.roofY,
    panelW: x.panelWidthM,
    panelL: x.panelLengthM,
    pitchX: x.pitchX,
    pitchZ: x.pitchZ,
    columns: x.columns,
    panelCount: g.proposedPanelCount,
    obstacles: [],
    plot: x.sitePlotRectXZ,
    neighbour: x.neighbourProposed,
  };
}

/** Panel centres from the canonical placement formula (exported for tests). */
export function panelCentres(m: SceneModel): [number, number, number][] {
  const out: [number, number, number][] = [];
  for (let i = 0; i < m.panelCount; i++) {
    const col = i % m.columns;
    const row = Math.floor(i / m.columns);
    out.push([m.roofRect[0] + (col + 0.5) * m.pitchX, m.roofY + 0.15, m.roofRect[1] + (row + 0.5) * m.pitchZ]);
  }
  return out;
}

/** Usable roof area of the rectangle (m²). */
export const roofRectAreaM2 = (m: SceneModel) => (m.roofRect[2] - m.roofRect[0]) * (m.roofRect[3] - m.roofRect[1]);
