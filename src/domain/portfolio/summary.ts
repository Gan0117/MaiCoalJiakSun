/** Portfolio totals over unique site IDs (FR-009). Unknown stays unknown. */
export interface PortfolioSite {
  siteId: string;
  areaM2: number | null;
  annualDemandKwh: number | null;
}

export interface PortfolioSummary {
  uniqueSiteCount: number;
  siteIds: string[];
  totalAreaM2: number | null;
  totalAnnualDemandKwh: number | null;
  unknownAreaCount: number;
  unknownDemandCount: number;
}

export function summarisePortfolio(sites: readonly PortfolioSite[]): PortfolioSummary {
  const byId = new Map<string, PortfolioSite>();
  for (const s of sites) if (!byId.has(s.siteId)) byId.set(s.siteId, s);
  const unique = [...byId.values()];
  const unknownArea = unique.filter((s) => s.areaM2 === null).length;
  const unknownDemand = unique.filter((s) => s.annualDemandKwh === null).length;
  return {
    uniqueSiteCount: unique.length,
    siteIds: unique.map((s) => s.siteId).sort(),
    totalAreaM2: unknownArea ? null : unique.reduce((t, s) => t + (s.areaM2 as number), 0),
    totalAnnualDemandKwh: unknownDemand ? null : unique.reduce((t, s) => t + (s.annualDemandKwh as number), 0),
    unknownAreaCount: unknownArea,
    unknownDemandCount: unknownDemand,
  };
}
