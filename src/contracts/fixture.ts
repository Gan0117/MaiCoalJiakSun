/**
 * Shape of the canonical fixture (MAICOALJIAKSUN-FIXTURE-1.0.0) for the sections
 * P01 consumes directly. Other sections stay `unknown` here so that each
 * owning package types its own projection instead of blind-casting the file.
 */
import type { Asset, Blocker, ProjectMode, RuleCheck, ScenarioResult, SiteProfile } from './domain';

export const FIXTURE_VERSION = 'MAICOALJIAKSUN-FIXTURE-1.0.0' as const;
export const FIXTURE_SHA256 = 'b51bf33323adae028a438bd8beb0d46cc63a1923b1152acdfe9083e90f99ea28' as const;

export interface FixtureBill {
  id: string;
  period: string;
  days: number;
  importKwh: number;
  maximumDemandKw: number;
  energyComponentRm: number;
  otherChargesFrozenRm: number;
  totalRm: number;
  accountNumber: string;
  tariffLabel: string;
  quality: string;
}

export interface FixtureProject {
  id: string;
  siteId: string;
  mode: ProjectMode;
  selectedScenarioId: string;
  status: string;
}

export interface FixtureGeometry {
  id: string;
  units: string;
  axis: string;
  building: { width: number; depth: number; height: number; origin: [number, number, number] };
  usableRoofRectXZ: [number, number, number, number];
  roofY: number;
  panelWidthM: number;
  panelLengthM: number;
  pitchX: number;
  pitchZ: number;
  columns: number;
  rows: number;
  maxPanels: number;
  placementFormula: string;
  obstacleRectsXZ: [number, number, number, number][];
  testDrag: { validCenter: [number, number, number]; invalidCenter: [number, number, number] };
  notes: string;
}

export interface FixtureGeometryFuture {
  id: string;
  buildingWidthM: number;
  buildingDepthM: number;
  heightM: number;
  usableRoofRectXZ: [number, number, number, number];
  roofY: number;
  panelWidthM: number;
  panelLengthM: number;
  pitchX: number;
  pitchZ: number;
  columns: number;
  rows: number;
  maxPanelsByGrid: number;
  scenarioPanelCount: number;
  sitePlotRectXZ: [number, number, number, number];
  neighbourProposed: { origin: [number, number, number]; width: number; depth: number; height: number };
  neighbourRelocated: { origin: [number, number, number]; width: number; depth: number; height: number };
  shadingModel: string;
}

export interface FixtureSiteContext {
  directTnbAccount: boolean | null;
  multiTenant: boolean | null;
  existingSolarProgramme?: string | null;
  generatorCustomer?: boolean | null;
  supplyVoltage?: string;
  actualEngineeringVerified: boolean;
  leaseEnd?: string | null;
  implementationDate?: string;
  commissioningDate?: string;
}

export interface FixtureFutureDemandCase {
  demandKwh: number;
  declaredMdKwAssumed: number;
  capacityKwp: number;
  acCapacityKw: number;
  potentialGenerationKwh: number;
  selfUseKwh: number;
  surplusKwh: number;
  renewableSharePct: number;
  grossAvoidedRm: number;
  capitalRm: number;
  status: string;
}

export interface FixtureSource {
  id: string;
  url: string;
  type: string;
  notes: string;
}

export interface CanonicalFixture {
  fixtureVersion: typeof FIXTURE_VERSION;
  asOf: string;
  notice: string;
  publicReferences: {
    company: { name: string; address: string; industry: string; source: string; notParticipant: boolean };
    existingPark: { name: string; irdaListed: boolean; centerLonLat: [number, number]; coordinateKind: string; source: string };
    futurePark: {
      name: string;
      centerLonLat: [number, number];
      coordinateKind: string;
      source: string;
      flagship: string;
      notActualPlot: boolean;
    };
  };
  sites: SiteProfile[];
  projects: FixtureProject[];
  siteContext: Record<string, FixtureSiteContext>;
  tariffVersion: { id: string; official: boolean; avoidableRate: number; otherMonthly: number; mdSavings: number };
  bills: FixtureBill[];
  ocr: { documentId: string; fields: FixtureBill; status: string; confidence: number | null; sourceLabel: string };
  geometry: FixtureGeometry;
  geometryFuture: FixtureGeometryFuture;
  assets: Asset[];
  futureDemandCases: FixtureFutureDemandCase[];
  scenarioResults: ScenarioResult[];
  ruleChecks: RuleCheck[];
  blockers: Blocker[];
  top3: { id: string; rank: number; label: string; screening: string; reason: string }[];
  roadmap: { id: string; title: string; status: string }[];
  consent: { id: string; default: string; shareRegional: boolean; minGroupSize: number };
  demoEvents: Record<string, Record<string, unknown>>;
  mapDefaults: {
    centerLonLat: [number, number];
    zoom: number;
    siteAZoom: number;
    siteBZoom: number;
    offlineFallback: string;
    mapAttributionRequired: boolean;
  };
  sources: FixtureSource[];
  [section: string]: unknown;
}
