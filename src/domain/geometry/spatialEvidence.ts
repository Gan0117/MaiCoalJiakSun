import type { DataQuality } from '@/contracts/domain';
import type { PanelLayoutValidation } from '@/domain/geometry/layout';

export type SpatialEvidenceKind = 'BUILDING' | 'SHADOW' | 'LAND_USE' | 'FLOOD' | 'ZONING' | 'HAZARD' | 'ACCESS';
export type SpatialEvidenceState = 'CONFLICT' | 'NO_CONFLICT' | 'UNKNOWN';
export type SpatialLayerStatus = 'CONFLICT' | 'REVIEW' | 'UNKNOWN' | 'NO_CONFLICT_REPORTED';
export type SpatialCommitmentEffect = 'BLOCK' | 'REVIEW' | 'NONE';

export interface SpatialEvidenceLayer {
  id: string;
  kind: SpatialEvidenceKind;
  dataState: SpatialEvidenceState;
  quality: DataQuality;
  sourceLabel: string;
  evidenceIds: string[];
}

export interface SpatialLayerEvaluation extends SpatialEvidenceLayer {
  status: SpatialLayerStatus;
  basis: 'VERIFIED' | 'ASSUMED' | 'ESTIMATED' | 'UNAVAILABLE';
  commitmentEffect: SpatialCommitmentEffect;
  explanation: string;
}

export interface SpatialEvidenceResult {
  status: 'CONFLICT' | 'REVIEW' | 'UNKNOWN' | 'NO_CONFLICT_REPORTED';
  layoutValid: boolean | null;
  layers: SpatialLayerEvaluation[];
  unknownLayerKinds: SpatialEvidenceKind[];
  limitations: string[];
}

function evaluateLayer(layer: SpatialEvidenceLayer): SpatialLayerEvaluation {
  if (layer.dataState === 'UNKNOWN' || layer.quality === 'MISSING') {
    return {
      ...layer,
      status: 'UNKNOWN',
      basis: 'UNAVAILABLE',
      commitmentEffect: 'REVIEW',
      explanation: `${layer.kind} evidence is unavailable; no safe or clear-site conclusion is made.`,
    };
  }
  if (layer.quality !== 'VERIFIED') {
    return {
      ...layer,
      status: 'REVIEW',
      basis: layer.quality === 'ASSUMED' ? 'ASSUMED' : 'ESTIMATED',
      commitmentEffect: 'REVIEW',
      explanation: `${layer.kind} result is based on ${layer.quality.toLowerCase()} evidence and needs human verification.`,
    };
  }
  return layer.dataState === 'CONFLICT'
    ? {
      ...layer,
      status: 'CONFLICT',
      basis: 'VERIFIED',
      commitmentEffect: 'BLOCK',
      explanation: `Verified ${layer.kind.toLowerCase()} evidence reports a conflict.`,
    }
    : {
      ...layer,
      status: 'NO_CONFLICT_REPORTED',
      basis: 'VERIFIED',
      commitmentEffect: 'NONE',
      explanation: `No ${layer.kind.toLowerCase()} conflict is reported in this verified layer only.`,
    };
}

/** Combines metre-layout findings with external evidence without treating missing layers as safe. */
export function evaluateSpatialEvidence(
  layout: PanelLayoutValidation | null,
  evidenceLayers: SpatialEvidenceLayer[],
): SpatialEvidenceResult {
  const layers = evidenceLayers.map(evaluateLayer);
  if (layout === null) {
    layers.push({
      id: 'LAYOUT-UNAVAILABLE',
      kind: 'BUILDING',
      dataState: 'UNKNOWN',
      quality: 'MISSING',
      sourceLabel: 'No proposed layout supplied',
      evidenceIds: [],
      status: 'UNKNOWN',
      basis: 'UNAVAILABLE',
      commitmentEffect: 'REVIEW',
      explanation: 'No proposed layout was supplied for bounds or obstacle checks.',
    });
  } else if (!layout.valid) {
    layers.push({
      id: 'DRAFT-LAYOUT-CONFLICT',
      kind: 'BUILDING',
      dataState: 'CONFLICT',
      quality: 'VERIFIED',
      sourceLabel: `Local geometry validation for ${layout.geometryRef}`,
      evidenceIds: [],
      status: 'CONFLICT',
      basis: 'VERIFIED',
      commitmentEffect: 'BLOCK',
      explanation: `${layout.conflicts.length} draft panel-layout conflict(s) were found in local metre geometry.`,
    });
  }

  const status: SpatialEvidenceResult['status'] = layers.some((layer) => layer.status === 'CONFLICT')
    ? 'CONFLICT'
    : layers.some((layer) => layer.status === 'UNKNOWN')
      ? 'UNKNOWN'
      : layers.some((layer) => layer.status === 'REVIEW')
        ? 'REVIEW'
        : evidenceLayers.length > 0 && layout?.valid === true
          ? 'NO_CONFLICT_REPORTED'
          : 'UNKNOWN';
  const unknownLayerKinds = [...new Set(layers.filter((layer) => layer.status === 'UNKNOWN').map((layer) => layer.kind))];
  return {
    status,
    layoutValid: layout?.valid ?? null,
    layers,
    unknownLayerKinds,
    limitations: [
      'NO_CONFLICT_REPORTED applies only to the supplied verified layers; it does not certify the site or replace professional review.',
      'Canonical future-development shadow multipliers are assumed scenarios, not ray tracing. No verified flood or zoning layer is supplied.',
    ],
  };
}
