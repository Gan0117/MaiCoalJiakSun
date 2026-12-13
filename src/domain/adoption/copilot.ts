/**
 * Deterministic Scripted AI Copilot Engine (§6.11, FR-091–093, NFR-032, NFR-036).
 * - Identifies itself as a scripted demo assistant (no live LLM connected).
 * - Covers all 11 §6.11 intents plus forbidden-action refusal.
 * - Role-scoped citations: blocks REGIONAL role from private project data.
 * - Confirmation-gated typed tool-actions: never auto-applies material changes.
 * - Grounded non-promissory low-weather response citing 25,000 / 20,800 / 20,000 kWh.
 */
import type { Role, ScenarioResult } from '@/contracts/domain';
import type {
  CopilotContextChips,
  CopilotIntent,
  CopilotMessage,
  CopilotToolAction,
} from '@/contracts/p04';

export interface CopilotQueryInput {
  prompt: string;
  role: Role;
  projectId: string;
  scenarioId: string;
  panel: string;
  dataTimestamp: string;
  scenarioResult?: ScenarioResult | null;
  now?: string;
}

const FORBIDDEN_PATTERNS = [
  /\b(approve|sign|submit|accept|execute|buy|purchase|order|disburse)\b.*\b(loan|consent|contract|panel|equipment|finance|application|expansion)\b/i,
  /\b(send|email|share)\b.*\b(bank|bill|private|financial|statement)\b/i,
  /\b(overwrite|replace|change|mutate)\b.*\b(baseline|installed)\b/i,
];

export function classifyCopilotIntent(prompt: string): CopilotIntent {
  const q = prompt.trim();
  if (FORBIDDEN_PATTERNS.some((rx) => rx.test(q))) return 'FORBIDDEN_ACTION';
  if (/low[- ]?weather|prolonged|poor weather|worst[- ]?case|\brainy\b.*simulat/i.test(q)) return 'SIMULATE_LOW_WEATHER';
  if (/why.*generat|lower generat|\bdrop\b|20,000|20800|25,000|diagnos|\brain(y|fall)?\b|\bfault\b|\bresidual\b/i.test(q)) return 'DIAGNOSE_GENERATION';
  if (/expan|demand growth|50\s*kwp|100\s*kwp|add.*panel|\b2028\b/i.test(q)) return 'ASSESS_EXPANSION';
  if (/\bconsent\b|\blandlord\b|\blease\b|\brent(ed|al)?\b|\btenant\b|5[- ]?year/i.test(q)) return 'RESOLVE_CONSENT';
  if (/checklist|draft.*list|bank doc|document list/i.test(q)) return 'GENERATE_CHECKLIST';
  if (/\bmissing\b|\bevidence\b|\bunknown\b|\bblocker\b|\bgap\b/i.test(q)) return 'IDENTIFY_MISSING_EVIDENCE';
  if (/\bbill(s)?\b|\btnb\b|\btariff\b|\b310\b|300\s*kw|1,200,000|\bimport\b/i.test(q)) return 'INTERPRET_BILL';
  if (/\bpolicy\b|\batap\b|\bselco\b|\bget\b|\bclause\b|\brule\b|\bseda\b|year 11/i.test(q)) return 'EXPLAIN_POLICY';
  if (/financ|\bloan\b|\bppa\b|\bcash\b|\bdebt\b|\brepayment\b|\binterest\b|\breserve\b|\bquote\b|\bbudget\b/i.test(q)) return 'COMPARE_FINANCING';
  if (/exclud|why not|\breject\b|\bineligible\b|cash purchase|why.*second/i.test(q)) return 'WHY_EXCLUDED';
  if (/recommend|\bexplain\b|why.*top|\bpathway\b|\bsummary\b|\boverview\b/i.test(q)) return 'EXPLAIN_RECOMMENDATION';
  return 'GENERAL';
}

let msgCounter = 0;
function nextId(prefix: string): string {
  msgCounter += 1;
  return `${prefix}-${Date.now()}-${msgCounter}`;
}

export function generateCopilotResponse(input: CopilotQueryInput): CopilotMessage {
  const createdAt = input.now ?? new Date().toISOString();
  const contextChips: CopilotContextChips = {
    projectId: input.projectId,
    scenarioId: input.scenarioId,
    panel: input.panel,
    dataTimestamp: input.dataTimestamp,
  };

  // Regional role privacy guard (FR-096, §6.11): regional bot cannot inspect private project documents.
  if (input.role === 'REGIONAL') {
    const privateTerms = /bill|bank|quote|loan|cash|tenant|landlord|kulai precision|beyonics|proj-a|proj-c/i;
    if (privateTerms.test(input.prompt)) {
      return {
        id: nextId('COP'),
        projectId: input.projectId,
        role: 'assistant',
        intent: 'FORBIDDEN_ACTION',
        isScriptedDemo: true,
        refusal: true,
        createdAt,
        contextChips: { ...contextChips, projectId: 'REGIONAL-AGGREGATE', scenarioId: 'AGGREGATE' },
        content:
          '[Scripted Demo Assistant] Access restricted: the IRDA Regional Analyst role can only inspect consented aggregate regional datasets (groups of 5 or more). Private enterprise bills, quotes, financial statements, and company-level records are not accessible in this role.',
        citations: [
          {
            id: 'CIT-REG-AGG',
            label: 'Regional Aggregate Reports (consented synthetic cohort)',
            route: '/app/reports',
            evidenceQuality: 'ASSUMED',
            detail: '20 synthetic businesses across Kulai & Sedenak; small groups (<5) suppressed.',
          },
        ],
        limitations: ['Client-side role scope is a prototype UX guard; production requires server-side RLS & authorization.'],
      };
    }

    return {
      id: nextId('COP'),
      projectId: 'REGIONAL-AGGREGATE',
      role: 'assistant',
      intent: 'GENERAL',
      isScriptedDemo: true,
      createdAt,
      contextChips: { ...contextChips, projectId: 'REGIONAL-AGGREGATE', scenarioId: 'AGGREGATE' },
      content:
        '[Scripted Demo Assistant] In the Regional workspace, the synthetic Johor cohort shows 20 assessed businesses, 8 feasible+, 6 RFQ+, 4 financed+, 3 signed+, and 2 demo-implemented (200 kWp). Overlapping barriers are Financing (5), Landlord (4), Policy (4), and Technical (2). Groups under 5 are suppressed.',
      citations: [
        {
          id: 'CIT-REG-FUNNEL',
          label: 'Regional Aggregate Reports (consented synthetic cohort)',
          route: '/app/reports',
          evidenceQuality: 'ASSUMED',
          detail: 'Aggregate-only DTO; no individual enterprise records exposed.',
        },
      ],
      limitations: ['Synthetic 20-business dataset — not official IRDA statistics.'],
    };
  }

  const intent = classifyCopilotIntent(input.prompt);
  const res = input.scenarioResult;
  const pid = input.projectId;
  const sid = input.scenarioId;

  const baseNote = '[Scripted Demo Assistant — offline deterministic responses, no live LLM connected]';

  if (intent === 'FORBIDDEN_ACTION') {
    return {
      id: nextId('COP'),
      projectId: pid,
      role: 'assistant',
      intent,
      isScriptedDemo: true,
      refusal: true,
      createdAt,
      contextChips,
      content: `${baseNote}\nI cannot approve loans, grant landlord consent, sign contracts, purchase equipment, transmit private documents externally, or overwrite an approved/installed baseline. Those actions require authorised human review and recorded evidence.`,
      citations: [
        {
          id: 'CIT-GOV',
          label: 'Adoption Workspace — Human Approval & Audit',
          route: `/app/projects/${pid}/adoption`,
          detail: 'All material commitments and external approvals require explicit human confirmation.',
        },
      ],
      limitations: ['Human oversight boundary (NFR-032 / FR-076 / FR-078).'],
    };
  }

  if (intent === 'DIAGNOSE_GENERATION') {
    return {
      id: nextId('COP'),
      projectId: pid,
      role: 'assistant',
      intent,
      isScriptedDemo: true,
      createdAt,
      contextChips,
      content: `${baseNote}\nI understand the concern about lower generation. For March 2027 (OBS-RAIN), the immutable approved baseline expected 25,000 kWh, actual generation was 20,000 kWh (−20.00% vs original), and the weather-adjusted expectation was 20,800 kWh (−3.85% residual, 100% data coverage, simulated irradiance factor 0.832).\n\nBecause the weather-adjusted residual is within the ±10% band for a single period, evidence points toward possible weather variation rather than a confirmed fault — though correlation does not prove causation, and I cannot promise that future weather will recover. By contrast, April (OBS-FAULT-1: −21.74% adjusted) and May (OBS-FAULT-2: −24.44% adjusted) breach −10% for two consecutive periods, which warrants professional inverter/soiling/shading inspection and model validation before considering any expansion.`,
      citations: [
        {
          id: 'CIT-OBS-RAIN',
          label: 'Energy Monitor — OBS-RAIN (2027-03: 25,000 / 20,800 / 20,000 kWh)',
          route: `/app/projects/${pid}/monitor`,
          evidenceQuality: 'ASSUMED',
          detail: 'Baseline −20.00%, weather-adjusted −3.85%; recommended action: MAINTAIN_AND_OBSERVE.',
        },
        {
          id: 'CIT-OBS-FAULT',
          label: 'Diagnosis Review — OBS-FAULT-1 & OBS-FAULT-2',
          route: `/app/projects/${pid}/monitor/review/DIAG-OBS-FAULT-2`,
          evidenceQuality: 'ASSUMED',
          detail: 'Two consecutive periods below −10% adjusted residual trigger inspection & model check.',
        },
      ],
      proposedAction: {
        id: nextId('ACT'),
        kind: 'OPEN_LOW_WEATHER_WHATIF',
        label: 'Simulate prolonged low-weather sensitivity (P-LOAN-WORST)',
        description: 'Open a non-binding what-if draft with −20% persistent yield sensitivity without altering the installed baseline.',
        targetRoute: `/app/projects/${pid}/finance`,
        payload: { scenarioId: 'P-LOAN-WORST', weatherFactor: 0.8, preserveBaseline: true },
        previewInputs: ['Scenario: P-LOAN-WORST (−20% persistent irradiance)', 'Installed baseline: unchanged (SNAP-C-001)'],
        previewEffects: ['Shows downside Year 1 equity cashflow (RM 24,031.26) vs base case (RM 36,181.26)', 'Does not alter approved or installed assets'],
        limitations: ['Illustrative sensitivity only; weather outcomes are uncertain and not guaranteed.'],
        requiresConfirmation: true,
        status: 'PROPOSED',
      },
      limitations: [
        'Synthetic future monitoring data; weather correlation is not causal proof.',
        'No guarantee of future weather recovery; June (OBS-MISSING, 60% coverage) requires more readings.',
      ],
    };
  }

  if (intent === 'SIMULATE_LOW_WEATHER') {
    const action: CopilotToolAction = {
      id: nextId('ACT'),
      kind: 'OPEN_LOW_WEATHER_WHATIF',
      label: 'Open prolonged low-weather what-if (P-LOAN-WORST)',
      description: 'Compare base case against −20% sustained yield stress case in a separate draft.',
      targetRoute: `/app/projects/${pid}/finance`,
      payload: { scenarioId: 'P-LOAN-WORST', weatherFactor: 0.8 },
      previewInputs: ['Yield multiplier: 0.80 (−20% sustained)', 'Horizon: 25 years'],
      previewEffects: ['Loads P-LOAN-WORST cashflow comparison', 'Preserves original approved snapshot'],
      limitations: ['Stress test is illustrative and does not predict actual irradiance.'],
      requiresConfirmation: true,
      status: 'PROPOSED',
    };
    return {
      id: nextId('COP'),
      projectId: pid,
      role: 'assistant',
      intent,
      isScriptedDemo: true,
      createdAt,
      contextChips,
      content: `${baseNote}\nYou can test a prolonged −20% low-weather scenario (P-LOAN-WORST) where Year 1 equity cashflow drops to RM 24,031.26 (vs RM 36,181.26 base). Confirm the action below to open this what-if comparison without changing your approved baseline.`,
      citations: [
        {
          id: 'CIT-WORST',
          label: 'Finance Hub — Stress Test (P-LOAN-WORST)',
          route: `/app/projects/${pid}/finance`,
          evidenceQuality: 'ESTIMATED',
          detail: 'Prolonged −20% yield downside case.',
        },
      ],
      proposedAction: action,
      limitations: ['Sensitivity draft only; does not modify installed or approved state.'],
    };
  }

  if (intent === 'ASSESS_EXPANSION') {
    const action: CopilotToolAction = {
      id: nextId('ACT'),
      kind: 'OPEN_STUDIO_DRAFT',
      label: 'Open +50 kWp expansion draft in Energy Studio (REV-C-002)',
      description: 'Opens a separate proposed revision draft (+50 kWp) in Studio while keeping actual installed capacity at 200 kWp.',
      targetRoute: `/app/projects/${pid}/studio`,
      payload: { revisionId: 'REV-C-002', proposedAdditionalKwp: 50, actualInstalledKwp: 200 },
      previewInputs: ['Demand: 1,500,000 kWh/yr (+25%)', 'Proposed addition: +50 kWp (total 250 kWp)', 'Incremental CAPEX: RM 150,000'],
      previewEffects: ['Opens separate Studio draft; installed 200 kWp remains unchanged', 'Requires internal approval, utility check & policy review'],
      limitations: ['Incremental simple payback is ~10.96 years; maintain/operational scheduling/procurement should also be compared.'],
      requiresConfirmation: true,
      status: 'PROPOSED',
    };
    return {
      id: nextId('COP'),
      projectId: pid,
      role: 'assistant',
      intent,
      isScriptedDemo: true,
      createdAt,
      contextChips,
      content: `${baseNote}\nUnder the 2028 +25% demand growth scenario (1,500,000 kWh/yr), maintaining the installed 200 kWp yields 16.83% on-site renewable share. Adding +50 kWp (REV-C-002) raises share to 19.08% with RM 150,000 incremental CAPEX and RM 13,687.50/yr incremental net benefit (~10.96-year simple payback) and requires policy/MD review. Adding +100 kWp gives 21.33% share at ~10.96-year payback. Expansion is not automatically recommended — compare maintain, load scheduling, procurement, and inspection first.`,
      citations: [
        {
          id: 'CIT-REV-C-002',
          label: 'Revision Review — REV-C-002 (+50 kWp proposal)',
          route: `/app/projects/${pid}/monitor/review/REV-C-002`,
          evidenceQuality: 'ESTIMATED',
          detail: 'Installed capacity remains 200 kWp until commissioning evidence is recorded.',
        },
      ],
      proposedAction: action,
      limitations: ['Current post-expansion MD is unknown; existing ATAP term does not automatically restart.'],
    };
  }

  if (intent === 'RESOLVE_CONSENT') {
    return {
      id: nextId('COP'),
      projectId: pid,
      role: 'assistant',
      intent,
      isScriptedDemo: true,
      createdAt,
      contextChips,
      content: `${baseNote}\nLandlord proposal LAND-A highlights a 5-year gap between the current lease end (2031-12-31) and an assumed 10-year PPA term (2036-12-31). Resolving this requires written landlord permission covering roof access, maintenance/insurance, and lease-end extension or removal terms. Share only the limited landlord proposal (bank statements, raw TNB bills, and available cash are excluded by default). If the tenant lacks a direct TNB account in a multi-tenant building, Solar ATAP is ineligible and GET Greenpath should be investigated instead.`,
      citations: [
        {
          id: 'CIT-LAND-A',
          label: 'Adoption Workspace — Landlord Proposal (LAND-A)',
          route: `/app/projects/${pid}/adoption`,
          evidenceQuality: 'ASSUMED',
          detail: 'Lease end 2031-12-31 vs PPA end 2036-12-31 (5-year gap).',
        },
      ],
      proposedAction: {
        id: nextId('ACT'),
        kind: 'NAVIGATE',
        label: 'Open Landlord Proposal in Adoption Workspace',
        description: 'Review shared vs excluded fields and prepare limited landlord consent view.',
        targetRoute: `/app/projects/${pid}/adoption`,
        payload: { tab: 'landlord' },
        previewInputs: ['Proposal: LAND-A'],
        previewEffects: ['Navigates to Adoption Workspace landlord panel without sending data'],
        limitations: ['Prototype share links are local simulations.'],
        requiresConfirmation: false,
        status: 'PROPOSED',
      },
    };
  }

  if (intent === 'COMPARE_FINANCING') {
    return {
      id: nextId('COP'),
      projectId: pid,
      role: 'assistant',
      intent,
      isScriptedDemo: true,
      createdAt,
      contextChips,
      content: `${baseNote}\nFor the 200 kWp base case (RM 600,000 CAPEX, RM 220,000 cash, RM 100,000 reserve → RM 120,000 deployable cash):\n• Loan (P-LOAN): RM 120,000 equity, RM 480,000 principal (5%, 10 yrs), RM 5,091.14/mo debt service, RM 36,181.26 Year 1 equity cashflow.\n• PPA (P-PPA): RM 0 upfront, RM 22,950.00 Year 1 net benefit, subject to 10-year contract & landlord consent.\n• Cash purchase (P-CASH): RM 480,000 funding gap (breaches operating reserve).\n• Quotes: QUOTE-A (RM 660,000 10-yr CAPEX+O&M) vs QUOTE-C (RM 661,500). QUOTE-B (RM 550,000) is missing O&M scope and cannot be ranked cheapest without an explicit sensitivity.`,
      citations: [
        {
          id: 'CIT-FIN',
          label: 'Finance Hub — Comparison & Quotes',
          route: `/app/projects/${pid}/finance`,
          evidenceQuality: 'ESTIMATED',
          detail: 'Reconciled against MAICOALJIAKSUN-FIXTURE-1.0.0.',
        },
      ],
      limitations: ['Illustrative terms only; not a bank offer or financial advice.'],
    };
  }

  if (intent === 'EXPLAIN_POLICY') {
    return {
      id: nextId('COP'),
      projectId: pid,
      role: 'assistant',
      intent,
      isScriptedDemo: true,
      createdAt,
      contextChips,
      content: `${baseNote}\nCurrent screening checks ATAP-2026 and SELCO-2026 partial extracts:\n• AC capacity (180 kWac) is within maximum demand (300 kW).\n• Network/grid study and site engineering remain UNKNOWN (conditional screening, never official approval).\n• Solar ATAP export credits expire after Year 10 (Year 11 credit = RM 0 in model); base case excludes unverified credits.\n• SELCO curtails 40,500 kWh/yr surplus with zero export credit.\n• Multi-tenant sites without a direct TNB account are ineligible for ATAP.`,
      citations: [
        {
          id: 'CIT-POL',
          label: 'Policy Centre — Rule Trace & Versions',
          route: `/app/projects/${pid}/policy`,
          evidenceQuality: 'VERIFIED',
          detail: 'Partial source extracts (S-ATAP, S-SELCO, S-GET); screening only.',
        },
      ],
      limitations: ['Official eligibility requires SEDA / ST / TNB clause-level verification.'],
    };
  }

  if (intent === 'INTERPRET_BILL') {
    return {
      id: nextId('COP'),
      projectId: pid,
      role: 'assistant',
      intent,
      isScriptedDemo: true,
      createdAt,
      contextChips,
      content: `${baseNote}\nThe synthetic 12-month bill history for Project A totals 1,200,000 kWh/yr (~RM 600,000/yr) with mean Maximum Demand of 300 kW (November BILL-A-12 MD: 310 kW). The model uses an illustrative RM 0.45/kWh avoidable energy rate and assumes zero MD charge savings because monthly bills cannot prove peak coincidence.`,
      citations: [
        {
          id: 'CIT-BILL',
          label: 'Smart Assessment — Synthetic Bill Evidence',
          route: '/app/assessment',
          evidenceQuality: 'ASSUMED',
          detail: 'Synthetic demo bills — not issued by TNB.',
        },
      ],
      limitations: ['Monthly aggregate bills cannot establish interval load coincidence or MD savings.'],
    };
  }

  if (intent === 'WHY_EXCLUDED') {
    return {
      id: nextId('COP'),
      projectId: pid,
      role: 'assistant',
      intent,
      isScriptedDemo: true,
      createdAt,
      contextChips,
      content: `${baseNote}\nAlternatives are downgraded or conditional for specific evidence-backed reasons:\n• Direct Cash (P-CASH): requires RM 600,000 upfront vs RM 120,000 deployable cash (RM 480,000 funding gap).\n• Green Electricity Tariff (P-GET): incurs an illustrative −RM 86,400/yr net cost and provides contractual procurement rather than on-site physical generation.\n• QUOTE-B: lower headline CAPEX (RM 550,000) omits annual O&M scope (MISSING_SCOPE), so it cannot be ranked cheapest.`,
      citations: [
        {
          id: 'CIT-RANK',
          label: 'Energy Studio — Pathway Ranking & Exclusions',
          route: `/app/projects/${pid}/studio`,
          evidenceQuality: 'ESTIMATED',
          detail: 'Deterministic ranking under documented constraints.',
        },
      ],
    };
  }

  if (intent === 'IDENTIFY_MISSING_EVIDENCE') {
    const blockerList = (res?.blockers ?? [])
      .filter((b) => b.status !== 'RESOLVED')
      .map((b) => `• ${b.id} (${b.category}, ${b.severity}): requires ${b.requiredEvidence.join(', ')}`)
      .join('\n');
    return {
      id: nextId('COP'),
      projectId: pid,
      role: 'assistant',
      intent,
      isScriptedDemo: true,
      createdAt,
      contextChips,
      content: `${baseNote}\nKey missing evidence & open blockers for ${pid} (${sid}):\n${blockerList || '• 4/7 bank documents missing (financial statements, bank statements, board authorisation, site/technical evidence).\n• Authorised GIS zoning/flood layer and structural roof verification pending.\n• Landlord written consent (LAND-A) pending.'}`,
      citations: [
        {
          id: 'CIT-BLK',
          label: 'Adoption Workspace — Milestones & Blockers',
          route: `/app/projects/${pid}/adoption`,
          evidenceQuality: 'MISSING',
          detail: 'Blockers stay open until real evidence is recorded.',
        },
      ],
    };
  }

  if (intent === 'GENERATE_CHECKLIST') {
    const action: CopilotToolAction = {
      id: nextId('ACT'),
      kind: 'GENERATE_CHECKLIST_DRAFT',
      label: 'Create financing & adoption readiness checklist draft',
      description: 'Prepares a non-binding document and approval checklist in Finance Hub / Adoption Workspace.',
      targetRoute: `/app/projects/${pid}/finance`,
      payload: { projectId: pid, scenarioId: sid, checklistType: 'FINANCE_AND_ADOPTION' },
      previewInputs: ['Missing finance docs: 4 items', 'Open milestones: Internal approval, Property consent, RFQ, Financing'],
      previewEffects: ['Opens Finance Hub readiness checklist with missing items highlighted', 'No external submission or approval performed'],
      limitations: ['Illustrative bank checklist — real lenders may require additional underwriting documents.'],
      requiresConfirmation: true,
      status: 'PROPOSED',
    };
    return {
      id: nextId('COP'),
      projectId: pid,
      role: 'assistant',
      intent,
      isScriptedDemo: true,
      createdAt,
      contextChips,
      content: `${baseNote}\nDraft readiness checklist for ${pid} (${sid}):\n1. Internal version-bound approval (Approver)\n2. Missing bank documents (4/7): Financial statements, Bank statements, Board authorisation, Site/technical evidence\n3. Landlord written consent & 5-year lease/PPA gap terms (LAND-A)\n4. Confirmed EPC quote with complete O&M scope\n5. SEDA / ST / TNB regulatory & metering evidence`,
      citations: [
        {
          id: 'CIT-CHK',
          label: 'Finance Hub — Financing Readiness Checklist',
          route: `/app/projects/${pid}/finance`,
          detail: '3/7 demo documents received; 4 missing.',
        },
      ],
      proposedAction: action,
    };
  }

  // Default: EXPLAIN_RECOMMENDATION or GENERAL
  const cap = res?.capacityKwp.value != null ? `${res.capacityKwp.value} kWp` : '200 kWp';
  const gen = res?.annualGenerationKwh.value != null ? `${res.annualGenerationKwh.value.toLocaleString('en-MY')} kWh/yr` : '270,000 kWh/yr';
  const net = res?.annualNetRm.value != null ? `RM ${res.annualNetRm.value.toLocaleString('en-MY', { maximumFractionDigits: 2 })}/yr` : 'RM 36,181.26/yr';

  return {
    id: nextId('COP'),
    projectId: pid,
    role: 'assistant',
    intent: intent === 'GENERAL' ? 'EXPLAIN_RECOMMENDATION' : intent,
    isScriptedDemo: true,
    createdAt,
    contextChips,
    content: `${baseNote}\nActive scenario ${sid} for ${pid} models ${cap} generating ~${gen}, with Year 1 equity cashflow of ${net} and screening status ${res?.screening ?? 'CONDITIONAL'}. Commitment remains gated on internal approval, missing finance documents, and site/consent checks. Ask me to compare financing, explain policy clauses, diagnose generation drops, check missing evidence, or draft a checklist.`,
    citations: [
      {
        id: 'CIT-SCEN',
        label: `Scenario ${sid} — Energy Studio`,
        route: `/app/projects/${pid}/studio`,
        evidenceQuality: 'ESTIMATED',
        detail: `Calculation version: ${res?.calculationVersion ?? 'MAICOALJIAKSUN-FIXTURE-1.0.0'}`,
      },
    ],
    limitations: ['All numbers are illustrative prototype outputs, not guaranteed returns or official approvals.'],
  };
}
