/**
 * Headline figures for a planned or user-defined site, before any roof
 * layout exists: land and footprint areas, site coverage, and a rough
 * rooftop solar capacity from the footprint alone. Pure module.
 */

/** Share of a flat roof assumed usable for panels after edge setbacks, access paths and plant. */
export const ROOF_USABLE_SHARE = 0.6;
/** Rated module power per square metre of module (500 W modules of about 2.2 m²). */
export const MODULE_KWP_PER_M2 = 0.5 / 2.2;

export interface SiteFigures {
  landM2: number | null;
  footprintM2: number | null;
  heightM: number | null;
  /** Footprint ÷ land, 0–1. */
  coverage: number | null;
  /** Rough rooftop capacity, kWp, rounded to 10. */
  capacityKwp: number | null;
}

export function siteFigures(landM2: number | null, footprintM2: number | null, heightM: number | null): SiteFigures {
  const coverage = landM2 && footprintM2 ? footprintM2 / landM2 : null;
  const capacityKwp = footprintM2 ? Math.round((footprintM2 * ROOF_USABLE_SHARE * MODULE_KWP_PER_M2) / 10) * 10 : null;
  return { landM2, footprintM2, heightM, coverage, capacityKwp };
}

export const CAPACITY_METHOD = `Rough estimate: ${Math.round(ROOF_USABLE_SHARE * 100)}% of the roof footprint usable, 500 W modules of about 2.2 m². Not a panel layout.`;
