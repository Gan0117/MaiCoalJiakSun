/**
 * Rooftop design summary per factory: panel count, size, production, demand
 * offset and monthly production vs usage.
 *
 * Panel counts and the mean solar access are the canonical proposal values
 * derived by the 3D roof design model (GEOM-A / GEOM-B layouts, geometric
 * sun-path access). Until this app's 3D environment computes them from roof
 * geometry, they are kept here as fixed inputs. Production uses the assumed
 * uniform specific yield; usage spreads the synthetic annual demand by days.
 */
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'] as const;
const DAYS = [31, 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];

export interface SiteResource {
  /** kWh per kWp per year (assumed, uniform). */
  annualSpecificYield: number;
  /** kWh per kWp for each month; sums to annualSpecificYield. */
  monthlySpecificYield: number[];
  /** Synthetic annual site demand in kWh. */
  annualDemandKwh: number;
  label: string;
}

export interface MonthlyEnergy {
  month: string;
  productionKwh: number;
  usageKwh: number;
}

export interface DesignKpis {
  panels: number;
  kwp: number;
  annualKwh: number;
  /** Share of annual demand covered by production (0..1+). */
  offset: number;
  monthly: MonthlyEnergy[];
}

export interface SiteDesign {
  factoryId: string;
  /** Mean modelled solar access under the panels (0..1). */
  access: number | null;
  kpis: DesignKpis | null;
  panelSource: string | null;
  resource: SiteResource | null;
}

const MONTHLY_YIELD = [115, 110, 125, 118, 115, 105, 112, 118, 112, 112, 102, 106];
const RESOURCE_LABEL = 'Assumed uniform specific yield and synthetic annual demand (canonical fixture); not measured irradiance or metered load.';
const MODULE_W = 500;

export function designKpis(panels: number, moduleW: number, r: SiteResource, shadeFactor = 1): DesignKpis {
  const kwp = (panels * moduleW) / 1000;
  const annualKwh = kwp * r.annualSpecificYield * shadeFactor;
  return {
    panels,
    kwp,
    annualKwh,
    offset: r.annualDemandKwh > 0 ? annualKwh / r.annualDemandKwh : 0,
    monthly: MONTHS.map((month, i) => ({
      month,
      productionKwh: kwp * (r.monthlySpecificYield[i] ?? 0) * shadeFactor,
      usageKwh: (r.annualDemandKwh * DAYS[i]) / 365,
    })),
  };
}

function resource(annualDemandKwh: number): SiteResource {
  return { annualSpecificYield: 1350, monthlySpecificYield: MONTHLY_YIELD, annualDemandKwh, label: RESOURCE_LABEL };
}

function design(factoryId: string, panels: number, access: number, demandKwh: number, geom: 'GEOM-A' | 'GEOM-B'): SiteDesign {
  const r = resource(demandKwh);
  return { factoryId, access, kpis: designKpis(panels, MODULE_W, r, access), panelSource: `Canonical fixture proposal (${geom})`, resource: r };
}

export const SITE_DESIGNS: SiteDesign[] = [
  design('FAC-01', 400, 0.9994058262198533, 1_200_000, 'GEOM-A'),
  design('FAC-02', 600, 0.9977448483672062, 1_800_000, 'GEOM-B'),
  // Factory 03 is an illustrative model only: no roof geometry, so no layout or production.
  { factoryId: 'FAC-03', access: null, kpis: null, panelSource: null, resource: null },
];

export function siteDesignFor(factoryId: string | null | undefined): SiteDesign | null {
  return SITE_DESIGNS.find((d) => d.factoryId === factoryId) ?? null;
}
