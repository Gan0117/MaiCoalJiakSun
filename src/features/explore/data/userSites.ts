/**
 * Map-side views of the factory sites the user defines in the Site Editor
 * (records live in '@/domain/sites/userSite'): each becomes an enterprise
 * factory record and map features, labelled as user-drawn and unverified.
 */
import type { Factory, FactoryState, SolarStatus } from '@/domain/enterprise/factories';
import { centroid } from '@/domain/geometry/polygon';
import type { UserFactoryType, UserSite } from '@/domain/sites/userSite';
import type { MapFeature } from './mapFeatures';

export const USER_FACTORY_TYPES: { id: UserFactoryType; label: string; hint: string }[] = [
  { id: 'PLANNED', label: 'Planned factory', hint: 'Not built yet: land and a proposed building' },
  { id: 'EXISTING_NO_SOLAR', label: 'Existing, no solar', hint: 'Operating factory without solar panels' },
  { id: 'EXISTING_SOLAR', label: 'Existing, solar installed', hint: 'Operating factory that already has solar' },
];

const STATE: Record<UserFactoryType, FactoryState> = { PLANNED: 'PLANNED', EXISTING_NO_SOLAR: 'EXISTING', EXISTING_SOLAR: 'EXISTING' };

export const siteFeatureId = (site: UserSite) => `${site.id}-SITE`;
export const buildingFeatureId = (site: UserSite) => `${site.id}-BLDG`;

export function userFactory(site: UserSite): Factory {
  const [lon, lat] = site.building?.frame.origin ?? site.boundary.frame.origin;
  const solar: SolarStatus = site.solar.installed ? 'INSTALLED' : 'NOT_INSTALLED';
  return {
    id: site.id,
    code: site.code,
    name: site.name || site.code,
    state: STATE[site.type],
    solar,
    lifecycle: 'Defined in the Site Editor · awaiting assessment',
    projectId: null,
    siteId: site.id,
    historyProjectIds: [],
    featureIds: site.building ? [buildingFeatureId(site), siteFeatureId(site)] : [siteFeatureId(site)],
    anchor: [lon, lat],
    locationLabel: `User-drawn site near ${lat.toFixed(4)}, ${lon.toFixed(4)}`,
    studio: 'UNAVAILABLE',
    studioNote: 'Defined in the Site Editor. There is no building model or roof layout yet; start the assessment first.',
    provenance: 'USER_DRAFT',
    provenanceNote: 'Boundary, footprint and height were drawn and entered by the user. Not surveyed or verified.',
  };
}

export function userSiteFeatures(site: UserSite): MapFeature[] {
  const planned = site.type === 'PLANNED';
  const common = {
    siteId: site.id,
    mode: planned ? ('FUTURE' as const) : ('EXISTING' as const),
    geometryStatus: 'ESTIMATED' as const,
    sourceLabel: 'Drawn by the user in the Site Editor',
    sourceDate: site.updatedAt.slice(0, 10),
    props: {},
  };
  const out: MapFeature[] = [
    {
      ...common,
      id: siteFeatureId(site),
      layer: 'development-plots',
      name: `${site.code} site boundary`,
      ring: site.boundary.ring,
      anchor: centroid(site.boundary.ring),
      areaM2: site.boundary.areaM2,
      heightM: null,
      planningStatus: planned ? 'Planned site (user-defined)' : 'Existing site (user-defined)',
    },
  ];
  const b = site.building;
  if (b) {
    out.push({
      ...common,
      id: buildingFeatureId(site),
      layer: planned ? 'proposed-developments' : 'existing-buildings',
      name: planned ? `${site.code} proposed building` : `${site.code} building`,
      ring: b.footprint,
      anchor: b.frame.origin,
      areaM2: b.footprintAreaM2,
      heightM: b.heightM,
      planningStatus: planned ? 'Proposed (user-defined)' : 'Existing (user-defined)',
    });
  }
  return out;
}
