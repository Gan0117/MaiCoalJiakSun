export interface ProgrammeGuide {
  id: string;
  what: string;
  benefit: string;
  applicability: string;
  preparation: string;
}

const GUIDES: Record<string, ProgrammeGuide> = {
  'ATAP-2026': {
    id: 'ATAP-2026',
    what: 'Solar ATAP (Accelerated Transition Action Programme) — grid-connected self-consumption with time-bounded export credit rules.',
    benefit: 'Avoids daytime retail energy charges and may earn capped export credits where verified tariff clauses apply.',
    applicability: 'Direct TNB commercial/industrial accounts with roof/land rights and verified network capacity.',
    preparation: 'Confirm TNB account ownership, landlord consent (if rented), and network cap/connection study.',
  },
  'SELCO-2026': {
    id: 'SELCO-2026',
    what: 'Self-Consumption (SELCO) — behind-the-meter solar generation with zero grid export credit.',
    benefit: 'Reduces daytime grid import without export quota dependency; suited to high daytime factory loads.',
    applicability: 'Sites with strong daytime load coincidence where zero-export protection is acceptable.',
    preparation: 'Verify inverter zero-export relay, roof structural/consent readiness, and ST registration rules.',
  },
  'GET-2025': {
    id: 'GET-2025',
    what: 'Green Electricity Tariff (GET) — contractual green electricity procurement via TNB.',
    benefit: 'Zero on-site CAPEX and immediate Scope 2 renewable electricity claim when certificates are valid.',
    applicability: 'Rented or roof-constrained factories needing renewable share without physical installation.',
    preparation: 'Check active TNB account, available GET quota, and certificate attribution rules.',
  },
  'CRESS-2026': {
    id: 'CRESS-2026',
    what: 'Corporate Renewable Energy Supply Scheme (CRESS) — third-party wheeling / bilateral corporate PPA.',
    benefit: 'Enables larger off-site renewable supply for high-demand industrial users.',
    applicability: 'Manual-review scheme subject to grid access charges, minimum demand, and bilateral terms.',
    preparation: 'Prepare load profile, connection voltage details, and legal/regulatory review.',
  },
  'GITA-2024': {
    id: 'GITA-2024',
    what: 'Green Investment Tax Allowance (GITA) / GITE — tax incentive administered by MGTC / MIDA.',
    benefit: 'Potentially offsets qualifying capital expenditure against statutory income (excluded from base case until verified).',
    applicability: 'Tax-paying Malaysian entities meeting qualifying green asset/project criteria and validity dates.',
    preparation: 'Verify qualifying asset list, taxable income position, and application deadline before commitment.',
  },
  'NEM-LEGACY': {
    id: 'NEM-LEGACY',
    what: 'Legacy Net Energy Metering (NEM) — historical export-offsetting regime.',
    benefit: 'Relevant only for existing installations with valid legacy NEM approvals.',
    applicability: 'Closed to new applications; check transition/modification rules before expanding an existing system.',
    preparation: 'Retrieve original SEDA approval certificate and check whether expansion triggers re-application.',
  },
  'PPA-ATAP': {
    id: 'PPA-ATAP',
    what: 'Third-party Power Purchase Agreement (PPA) / Solar Leasing — zero-upfront EPC-financed installation.',
    benefit: 'Preserves working capital and operating reserves while securing a discounted tariff over the contract term.',
    applicability: 'Factories with roof access and creditworthy operations, including tenants with landlord consent.',
    preparation: 'Confirm lease tenure vs PPA term, roof restoration clauses, and buyout/end-of-term terms.',
  },
  'GTFS-REVIEW': {
    id: 'GTFS-REVIEW',
    what: 'Green Technology Financing Scheme (GTFS) / participating green bank facilities.',
    benefit: 'Provides financing guarantee or preferential green loan terms via participating financial institutions.',
    applicability: 'Subject to lender credit underwriting, MGTC eligibility, and programme window.',
    preparation: 'Assemble SSM registration, financial statements, technical proposal, and confirmed EPC quote.',
  },
  'FIT-REVIEW': {
    id: 'FIT-REVIEW',
    what: 'Feed-in Tariff (FiT) — quota-based renewable generation tariff.',
    benefit: 'Fixed export tariff for eligible non-solar technologies (e.g. biogas/biomass) when quota opens.',
    applicability: 'Requires verified feedstock/resource and active SEDA e-FiT quota; solar FiT is closed.',
    preparation: 'Confirm technology eligibility, feedstock supply contracts, and SEDA quota schedule.',
  },
  'PBT-REVIEW': {
    id: 'PBT-REVIEW',
    what: 'Local Authority (PBT) & IRDA Regional Planning Review.',
    benefit: 'Identifies structural, setback, zoning, and Johor planning requirements early.',
    applicability: 'All physical installations and future industrial developments (e.g. Kulai–Sedenak).',
    preparation: 'Verify land use, building height/setback, and structural load sign-off with qualified persons.',
  },
};

export function programmeGuide(id: string, ruleSetId?: string): ProgrammeGuide {
  const key = GUIDES[id] ? id : ruleSetId && GUIDES[ruleSetId] ? ruleSetId : '';
  return (
    GUIDES[key] ?? {
      id,
      what: 'Versioned policy or programme rule in the MaiCoalJiakSun evaluation register.',
      benefit: 'Contributes screening checks and compatibility rules to the active scenario.',
      applicability: 'Applies when selected in the active scenario policy set.',
      preparation: 'Review the rule trace and required evidence before internal approval.',
    }
  );
}
