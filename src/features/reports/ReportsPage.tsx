/**
 * Report Centre Page (§6.12, FR-080, FR-096–099, NFR-020, NFR-023, NFR-034):
 * - Root container includes `data-tour="report"` for GuidedTour.tsx.
 * - Works on both `/app/reports` and `/app/projects/:projectId/reports`.
 * - Supports all 9 §6.12 templates (BRIEF, TECHNICAL, LANDLORD, RFQ, FINANCE,
 *   COMPLIANCE, ESG, MONITOR, REGIONAL).
 * - Exact scenario snapshot/revision selector merging canonical snapshots
 *   (SNAP-A-001, SNAP-C-001) + live Studio snapshots (`useSnapshots().snapshots`).
 * - Live template preview matching exported HTML 1:1 (sandboxed iframe),
 *   field-level redaction toggles, static-file non-recall disclosure,
 *   REGIONAL strict aggregate-only DTO guard (<5 group suppression),
 *   A4 print CSS (report-only iframe/popup print) + HTML-escaped download, and report history.
 */
import { useEffect, useMemo, useRef, useState } from 'react';
import { useParams } from 'react-router-dom';
import {
  AlertTriangle,
  BookmarkCheck,
  CheckCircle2,
  Download,
  Eye,
  FileText,
  History,
  Lock,
  Printer,
  Share2,
  ShieldAlert,
} from 'lucide-react';
import type { ScenarioResult } from '@/contracts/domain';
import type {
  RegionalAggregateDto,
  ReportRecord,
  ReportTemplateId,
  ShareRecipientRole,
} from '@/contracts/p04';
import rawFixture from '@/fixtures/enerpath.v1.json';
import {
  buildReportHtml,
  buildReportRecord,
  filterAccessibleReports,
  REPORT_TEMPLATES,
  resolveAccessiblePreviewReport,
} from '@/domain/adoption/reports';
import { downloadHtml, useSnapshots } from '@/features/studio/snapshots';
import { services } from '@/services';
import { subscribe } from '@/stores/events';
import { useP04Adoption } from '@/stores/p04Adoption';
import { useP04Monitoring } from '@/stores/p04Monitoring';
import { useP04Sharing } from '@/stores/p04Sharing';
import { useProjects } from '@/stores/projects';
import { useSession } from '@/stores/session';
import { Page } from '@/components/layout/Page';
import { ProjectContextHeader } from '@/components/p04/ProjectContextHeader';
import { ConfirmShareDialog, type ConfirmSharePayload } from '@/components/p04/ConfirmShareDialog';
import { SimulationBanner } from '@/components/evidence/SimulationBanner';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';

interface CanonicalFixtureSnapshot {
  id: string;
  name: string;
  createdAt: string;
  status?: string;
  input: {
    projectId: string;
    siteId: string;
    scenarioId: string;
    revision: number;
    policyVersionIds?: string[];
  };
  result: ScenarioResult;
}

interface ReportSnapshotOption {
  id: string;
  label: string;
  origin: 'CANONICAL' | 'STUDIO_LIVE';
  projectId: string;
  projectLabel: string;
  scenarioId: string;
  revision: number;
  scenarioStatus: 'DRAFT' | 'APPROVED_DEMO' | 'INSTALLED_SIMULATED';
  policyVersionIds: string[];
  result: ScenarioResult;
  createdAt: string;
}

const PROJECT_LABELS: Record<string, string> = {
  'PROJ-A': 'Factory 01 — Kulai',
  'PROJ-B': 'Future Industrial Plot — Senai',
  'PROJ-C': 'Installed Reference Site — Johor (Simulated)',
};

const FIELD_LABELS: Record<string, { label: string; sensitive?: boolean }> = {
  projectSummary: { label: 'Project & scenario version summary' },
  energyMetrics: { label: 'Energy generation & self-use metrics' },
  capacity: { label: 'Proposed DC / AC capacity' },
  financialIndicators: { label: 'Financial indicators (NPV, payback, cashflow)' },
  policyStatus: { label: 'Policy & incentive screening status' },
  blockers: { label: 'Unresolved blockers & owners' },
  nextSteps: { label: 'Recommended next steps' },
  layoutSummary: { label: 'Roof layout summary' },
  loadEvidence: { label: 'Load & tariff evidence quality' },
  limitations: { label: 'Assumptions & limitations disclosure' },
  siteSchematic: { label: 'Site schematic & installation zones' },
  proposalDates: { label: 'Lease & PPA term dates' },
  responsibilities: { label: 'Maintenance, insurance & restoration terms' },
  leaseGapTerms: { label: '5-year lease / PPA gap disclosure' },
  technicalScope: { label: 'RFQ technical scope & equipment' },
  siteSummary: { label: 'Site roof & area summary' },
  capacityRange: { label: 'Capacity range (kWp)' },
  expectedGeneration: { label: 'Expected annual generation' },
  warrantyRequirements: { label: 'Warranty requirements' },
  financingChecklist: { label: 'Financing document checklist' },
  stressTestSummary: { label: 'Downside stress test summary' },
  ruleChecks: { label: 'Versioned policy rule checks' },
  requiredDocuments: { label: 'Required regulatory documents' },
  renewableShare: { label: 'On-site renewable share (%)' },
  emissionsMethodology: { label: 'Provisional Peninsular GEF emissions method' },
  baselineSummary: { label: 'Locked immutable baseline (SNAP-C-001)' },
  monitoringObservations: { label: 'Monthly monitoring observations' },
  deviationAnalysis: { label: 'Baseline vs weather-adjusted deviations' },
  regionalAggregates: { label: 'Consented regional adoption funnel' },
  barrierCounts: { label: 'Overlapping regional barrier counts' },
  suppressionNotice: { label: 'Privacy threshold (<5) suppression notice' },
  rawBills: { label: 'Raw utility bills', sensitive: true },
  bankStatements: { label: 'Bank statements & financial docs', sensitive: true },
  accountNumber: { label: 'TNB account number', sensitive: true },
  availableCashRm: { label: 'Available cash / working capital', sensitive: true },
  competingQuotes: { label: 'Competing EPC quotations', sensitive: true },
  companyName: { label: 'Company name (blocked in regional)', sensitive: true },
  exactLocation: { label: 'Exact site address/coordinates (blocked)', sensitive: true },
  financials: { label: 'Private enterprise financials (blocked)', sensitive: true },
  contracts: { label: 'Private contracts (blocked)', sensitive: true },
};

function loadCanonicalSnapshots(): ReportSnapshotOption[] {
  const rawSnaps = (rawFixture as unknown as { scenarioSnapshots?: CanonicalFixtureSnapshot[] }).scenarioSnapshots ?? [];
  return rawSnaps.map((s) => ({
    id: s.id,
    label: `${s.id} · ${s.input.projectId} / ${s.input.scenarioId} rev ${s.input.revision} — ${s.name}`,
    origin: 'CANONICAL',
    projectId: s.input.projectId,
    projectLabel: PROJECT_LABELS[s.input.projectId] ?? s.input.projectId,
    scenarioId: s.input.scenarioId,
    revision: s.input.revision,
    scenarioStatus: s.input.projectId === 'PROJ-C' ? 'INSTALLED_SIMULATED' : 'DRAFT',
    policyVersionIds: s.input.policyVersionIds ?? ['ATAP-2026', 'TARIFF-2025'],
    result: s.result,
    createdAt: s.createdAt,
  }));
}

export default function ReportsPage() {
  const { projectId: routeProjectId } = useParams<{ projectId?: string }>();
  const role = useSession((s) => s.role);
  const activeProjectId = useProjects((s) => s.activeProjectId);

  const studioSnapshots = useSnapshots((s) => s.snapshots);
  const observations = useP04Monitoring((s) => s.observations);
  const adoptionByProject = useP04Adoption((s) => s.byProject);
  const loadProjectAdoption = useP04Adoption((s) => s.loadProjectAdoption);
  const addReportRecord = useP04Adoption((s) => s.addReportRecord);
  const createShareGrant = useP04Sharing((s) => s.createShareGrant);

  const resolvedProjectId = routeProjectId ?? activeProjectId ?? 'PROJ-A';
  const isRegionalRole = role === 'REGIONAL';

  const [templateId, setTemplateId] = useState<ReportTemplateId>(isRegionalRole ? 'REGIONAL' : 'BRIEF');
  const [regionalAggregates, setRegionalAggregates] = useState<RegionalAggregateDto[]>([]);
  const [selectedZoneId, setSelectedZoneId] = useState<string>('');
  const [purpose, setPurpose] = useState('Internal decision review and stakeholder alignment');
  const [includedFields, setIncludedFields] = useState<string[]>([
    ...(REPORT_TEMPLATES.find((t) => t.id === (isRegionalRole ? 'REGIONAL' : 'BRIEF'))?.defaultIncludedFields ?? []),
  ]);
  const [shareOpen, setShareOpen] = useState(false);
  const [statusNotice, setStatusNotice] = useState<string | null>(null);
  const [viewingHistoryReport, setViewingHistoryReport] = useState<ReportRecord | null>(null);

  const iframeRef = useRef<HTMLIFrameElement>(null);

  // Enforce REGIONAL lock and clear any enterprise history preview on role transition
  useEffect(() => {
    if (isRegionalRole) {
      setViewingHistoryReport((prev) => (prev && prev.templateId === 'REGIONAL' ? prev : null));
      if (templateId !== 'REGIONAL') {
        setTemplateId('REGIONAL');
        const regMeta = REPORT_TEMPLATES.find((t) => t.id === 'REGIONAL');
        if (regMeta) setIncludedFields([...regMeta.defaultIncludedFields]);
      }
    }
  }, [isRegionalRole, templateId]);

  // Load adoption slice (for LANDLORD, RFQ, FINANCE context) & regional aggregates
  useEffect(() => {
    if (!isRegionalRole && !adoptionByProject[resolvedProjectId]?.loaded) {
      void loadProjectAdoption(resolvedProjectId);
    }
  }, [isRegionalRole, resolvedProjectId, adoptionByProject, loadProjectAdoption]);

  useEffect(() => {
    let active = true;
    const loadRegional = () => {
      services
        .getRegionalAggregates({ role })
        .then((rows) => {
          if (!active) return;
          setRegionalAggregates(rows);
          if (rows.length > 0 && !selectedZoneId) {
            setSelectedZoneId(rows[0].zoneId);
          }
        })
        .catch(() => {
          if (active) setRegionalAggregates([]);
        });
    };
    loadRegional();
    const unsub = subscribe((ev) => {
      if (ev.type === 'REGIONAL_CONSENT_REVOKED' || ev.type === 'CONSENT_CHANGED') {
        if (ev.type === 'REGIONAL_CONSENT_REVOKED') {
          setViewingHistoryReport(null);
        }
        loadRegional();
      }
    });
    return () => {
      active = false;
      unsub();
    };
  }, [role, selectedZoneId]);

  // Merge canonical snapshots (SNAP-A-001, SNAP-C-001) + live Studio snapshots (FR-080)
  const snapshotOptions = useMemo<ReportSnapshotOption[]>(() => {
    const canonical = loadCanonicalSnapshots();
    const live: ReportSnapshotOption[] = studioSnapshots.map((s) => ({
      id: s.id,
      label: `${s.id} · ${s.projectId} / ${s.scenarioId} rev ${s.revision} — ${s.name} (Live Studio)`,
      origin: 'STUDIO_LIVE',
      projectId: s.projectId,
      projectLabel: PROJECT_LABELS[s.projectId] ?? s.projectId,
      scenarioId: s.scenarioId,
      revision: s.revision,
      scenarioStatus: 'DRAFT',
      policyVersionIds: s.policyVersionIds,
      result: s.result,
      createdAt: s.createdAt,
    }));
    return [...live, ...canonical];
  }, [studioSnapshots]);

  const defaultSnapshotId = useMemo(() => {
    const matchForProject = snapshotOptions.find((s) => s.projectId === resolvedProjectId);
    return matchForProject?.id ?? snapshotOptions[0]?.id ?? '';
  }, [snapshotOptions, resolvedProjectId]);

  const [selectedSnapshotId, setSelectedSnapshotId] = useState<string>('');
  const effectiveSnapshotId =
    snapshotOptions.some((s) => s.id === selectedSnapshotId) ? selectedSnapshotId : defaultSnapshotId;

  const selectedSnapshot = useMemo(
    () => snapshotOptions.find((s) => s.id === effectiveSnapshotId) ?? snapshotOptions[0] ?? null,
    [snapshotOptions, effectiveSnapshotId],
  );

  const effectiveTemplateId: ReportTemplateId = isRegionalRole ? 'REGIONAL' : templateId;

  const activeTemplate = useMemo(
    () => REPORT_TEMPLATES.find((t) => t.id === effectiveTemplateId) ?? REPORT_TEMPLATES[0],
    [effectiveTemplateId],
  );

  const effectiveIncludedFields = useMemo(() => {
    if (isRegionalRole && templateId !== 'REGIONAL') {
      return [...activeTemplate.defaultIncludedFields];
    }
    return includedFields;
  }, [isRegionalRole, templateId, activeTemplate, includedFields]);

  const handleSelectTemplate = (nextId: ReportTemplateId) => {
    if (isRegionalRole && nextId !== 'REGIONAL') return;
    setTemplateId(nextId);
    setViewingHistoryReport(null);
    const meta = REPORT_TEMPLATES.find((t) => t.id === nextId);
    if (meta) {
      setIncludedFields([...meta.defaultIncludedFields]);
      if (nextId === 'MONITOR') {
        const snapC = snapshotOptions.find((s) => s.id === 'SNAP-C-001');
        if (snapC) setSelectedSnapshotId(snapC.id);
      }
    }
  };

  // All toggleable fields for the current template
  const templateFieldKeys = useMemo(() => {
    return [...new Set([...activeTemplate.defaultIncludedFields, ...activeTemplate.defaultExcludedFields])];
  }, [activeTemplate]);

  const excludedFields = useMemo(
    () => templateFieldKeys.filter((k) => !effectiveIncludedFields.includes(k)),
    [templateFieldKeys, effectiveIncludedFields],
  );

  const toggleField = (key: string) => {
    // In REGIONAL mode, private excluded fields are strictly locked
    if (effectiveTemplateId === 'REGIONAL' && activeTemplate.defaultExcludedFields.includes(key)) {
      return;
    }
    setViewingHistoryReport(null);
    setIncludedFields((prev) => (prev.includes(key) ? prev.filter((k) => k !== key) : [...prev, key]));
  };

  const adoptionSlice = adoptionByProject[selectedSnapshot?.projectId ?? resolvedProjectId];
  const selectedRegionalDto =
    regionalAggregates.find((r) => r.zoneId === selectedZoneId) ?? regionalAggregates[0] ?? null;

  // Live 1:1 report built deterministically from exact snapshot + redaction toggles
  const liveReport = useMemo<ReportRecord>(() => {
    return buildReportRecord({
      templateId: effectiveTemplateId,
      projectId: effectiveTemplateId === 'REGIONAL' ? 'REGIONAL-AGGREGATE' : selectedSnapshot?.projectId ?? resolvedProjectId,
      projectLabel:
        effectiveTemplateId === 'REGIONAL'
          ? 'Regional Aggregate'
          : selectedSnapshot?.projectLabel ?? PROJECT_LABELS[resolvedProjectId] ?? resolvedProjectId,
      scenarioResult: effectiveTemplateId === 'REGIONAL' ? null : selectedSnapshot?.result ?? null,
      scenarioStatus: selectedSnapshot?.scenarioStatus ?? 'DRAFT',
      policyVersionIds: selectedSnapshot?.policyVersionIds ?? ['ATAP-2026', 'TARIFF-2025'],
      recipientRole: effectiveTemplateId === 'REGIONAL' ? 'REGIONAL' : activeTemplate.scope,
      purpose: purpose.trim() || activeTemplate.description,
      includedFields: effectiveIncludedFields,
      excludedFields,
      financeApplication: effectiveTemplateId === 'REGIONAL' ? null : adoptionSlice?.financeApplication ?? null,
      landlordProposal: effectiveTemplateId === 'REGIONAL' ? null : adoptionSlice?.landlordProposal ?? null,
      rfqDraft: effectiveTemplateId === 'REGIONAL' ? null : adoptionSlice?.rfqDraft ?? null,
      observations: effectiveTemplateId === 'MONITOR' ? observations : undefined,
      regionalAggregate: effectiveTemplateId === 'REGIONAL' ? selectedRegionalDto : null,
      now: '2026-12-05T09:00:00Z',
    });
  }, [
    effectiveTemplateId,
    selectedSnapshot,
    resolvedProjectId,
    activeTemplate,
    purpose,
    effectiveIncludedFields,
    excludedFields,
    adoptionSlice,
    observations,
    selectedRegionalDto,
  ]);

  const previewReport = resolveAccessiblePreviewReport(viewingHistoryReport, liveReport, role);
  const historyKey = isRegionalRole || effectiveTemplateId === 'REGIONAL' ? 'REGIONAL-AGGREGATE' : (selectedSnapshot?.projectId ?? resolvedProjectId);
  const historyReports = filterAccessibleReports(adoptionByProject[historyKey]?.reports ?? [], role);

  const handleSaveToHistory = () => {
    if (isRegionalRole && liveReport.templateId !== 'REGIONAL') return;
    const id = `RPT-${liveReport.templateId}-${Date.now()}`;
    const generatedAt = new Date().toISOString();
    const stamped: ReportRecord = {
      ...liveReport,
      id,
      generatedAt,
    };
    stamped.htmlPreview = buildReportHtml(stamped, activeTemplate.onePagePrintable);
    addReportRecord(historyKey, stamped);
    setStatusNotice(`Saved ${stamped.id} (${stamped.title}) to session report history.`);
  };

  const handleDownloadHtml = () => {
    if (!previewReport || previewReport.suppressed) return;
    if (isRegionalRole && previewReport.templateId !== 'REGIONAL') return;
    const filename = `${previewReport.projectId}-${previewReport.templateId}-rev${previewReport.scenarioRevision}.html`.toLowerCase();
    downloadHtml(filename, previewReport.htmlPreview);
    setStatusNotice(`Downloaded HTML-escaped report ${filename}. Static exported files cannot be recalled after download.`);
  };

  const handlePrint = () => {
    if (!previewReport || previewReport.suppressed) return;
    if (isRegionalRole && previewReport.templateId !== 'REGIONAL') return;
    try {
      const win = iframeRef.current?.contentWindow;
      if (win) {
        win.focus();
        win.print();
        return;
      }
    } catch {
      // Fallback: open a dedicated report-only window containing ONLY the report HTML
    }
    const blobUrl = URL.createObjectURL(new Blob([previewReport.htmlPreview], { type: 'text/html;charset=utf-8' }));
    const popup = window.open(blobUrl, '_blank', 'noopener,noreferrer');
    if (popup) {
      popup.addEventListener('load', () => {
        popup.focus();
        popup.print();
        setTimeout(() => URL.revokeObjectURL(blobUrl), 60_000);
      });
      return;
    }
    URL.revokeObjectURL(blobUrl);
    setStatusNotice(
      'Unable to open a report-only print window (pop-ups may be blocked). Allow pop-ups for this site or click "Download HTML" to print the exported report file.',
    );
  };

  const handleConfirmShare = (payload: ConfirmSharePayload) => {
    const grant = createShareGrant({
      projectId: selectedSnapshot?.projectId ?? resolvedProjectId,
      scenarioId: selectedSnapshot?.scenarioId ?? 'P-LOAN',
      scenarioRevision: selectedSnapshot?.revision ?? 1,
      templateId,
      recipientRole: payload.recipientRole,
      recipientLabel: payload.recipientLabel,
      purpose: payload.purpose,
      includedFields: payload.includedFields,
      excludedFields: payload.excludedFields,
      expiresInDays: payload.expiresInDays,
      grantedByRole: role,
      staticExportDisclaimerAccepted: payload.staticExportDisclaimerAccepted,
    });
    setStatusNotice(`Created scoped share grant ${grant.id} (${grant.shareUrl}) with consent receipt ${grant.consentReceipt.id}.`);
  };

  const shareRecipientDefault: ShareRecipientRole =
    templateId === 'LANDLORD'
      ? 'LANDLORD'
      : templateId === 'RFQ'
        ? 'PROVIDER'
        : templateId === 'FINANCE'
          ? 'FINANCE'
          : 'APPROVER';

  return (
    <Page title="Report Centre">
      <div data-tour="report" className="space-y-5">
        <ProjectContextHeader
          projectId={templateId === 'REGIONAL' ? 'REGIONAL-AGGREGATE' : selectedSnapshot?.projectId ?? resolvedProjectId}
          projectName={
            templateId === 'REGIONAL'
              ? 'IRDA Regional Aggregate (Privacy-Guarded)'
              : selectedSnapshot?.projectLabel ?? PROJECT_LABELS[resolvedProjectId] ?? resolvedProjectId
          }
          scenarioId={templateId === 'REGIONAL' ? 'AGGREGATE' : selectedSnapshot?.scenarioId ?? 'P-LOAN'}
          scenarioRevision={templateId === 'REGIONAL' ? 1 : selectedSnapshot?.revision ?? 1}
          scenarioStatus={templateId === 'REGIONAL' ? 'DRAFT' : selectedSnapshot?.scenarioStatus ?? 'DRAFT'}
          role={role}
        />

        {/* Static-file non-recall disclosure */}
        <SimulationBanner kind="warning">
          <strong>Version-Bound Export &amp; Static-File Disclosure:</strong> Every report is bound to an exact scenario snapshot and revision. Once downloaded or printed, static files <strong>cannot be recalled</strong> even if a scoped share link is later revoked.
        </SimulationBanner>

        {statusNotice && (
          <div role="status" className="flex items-center gap-2 rounded-xl border border-[#bbf0cc] bg-success-soft px-3.5 py-2.5 text-xs text-success">
            <CheckCircle2 size={15} className="shrink-0" />
            <span className="text-ink">{statusNotice}</span>
          </div>
        )}

        {/* Main 2-column workspace: Controls (left) + Live 1:1 Preview (right) */}
        <div className="grid gap-5 lg:grid-cols-12">
          {/* Left Column: Template Selector, Snapshot Selector, Field Redaction */}
          <div className="space-y-4 lg:col-span-5 print:hidden">
            {/* 1. All 9 Templates (§6.12) */}
            <div className="rounded-xl border border-border bg-surface p-4">
              <div className="flex items-center justify-between gap-2">
                <h2 className="flex items-center gap-1.5 text-sm font-semibold text-ink">
                  <FileText size={15} className="text-accent-strong" />
                  Report Templates ({REPORT_TEMPLATES.length})
                </h2>
                {isRegionalRole && <Badge tone="warning">Regional scope only</Badge>}
              </div>
              <div className="mt-3 grid gap-2 sm:grid-cols-2 lg:grid-cols-1">
                {REPORT_TEMPLATES.map((tpl) => {
                  const selected = tpl.id === templateId;
                  const lockedOut = isRegionalRole && tpl.id !== 'REGIONAL';
                  return (
                    <button
                      key={tpl.id}
                      type="button"
                      disabled={lockedOut}
                      onClick={() => handleSelectTemplate(tpl.id)}
                      className={`rounded-lg border p-2.5 text-left transition-colors ${
                        selected
                          ? 'border-accent-strong bg-accent-soft/40'
                          : 'border-border bg-surface hover:bg-surface-sunken'
                      } disabled:cursor-not-allowed disabled:opacity-45`}
                    >
                      <div className="flex flex-wrap items-center justify-between gap-1.5">
                        <span className="text-xs font-semibold text-ink">{tpl.title}</span>
                        <div className="flex items-center gap-1">
                          <Badge tone={selected ? 'accent' : 'neutral'}>{tpl.id}</Badge>
                          {tpl.onePagePrintable && <Badge tone="info">A4 1-page</Badge>}
                        </div>
                      </div>
                      <p className="mt-1 text-[11px] text-muted">{tpl.description}</p>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* 2. Exact Scenario Snapshot Selector (or Regional Zone Selector) */}
            <div className="rounded-xl border border-border bg-surface p-4 space-y-3">
              {templateId === 'REGIONAL' ? (
                <>
                  <div className="flex items-center justify-between gap-2">
                    <h3 className="text-xs font-semibold uppercase tracking-wide text-muted">
                      Regional Aggregate Cohort (Strict DTO Guard)
                    </h3>
                    <Badge tone="sim">FR-096 / NFR-023</Badge>
                  </div>
                  <label htmlFor="rpt-zone" className="block text-xs font-semibold text-ink">
                    Select industrial zone / cohort
                  </label>
                  <select
                    id="rpt-zone"
                    value={selectedRegionalDto?.zoneId ?? ''}
                    onChange={(e) => {
                      setSelectedZoneId(e.target.value);
                      setViewingHistoryReport(null);
                    }}
                    className="w-full rounded-lg border border-border-strong bg-surface px-2.5 py-2 text-xs text-ink"
                  >
                    {regionalAggregates.map((agg) => (
                      <option key={agg.zoneId} value={agg.zoneId}>
                        {agg.zoneId} ({agg.period}) —{' '}
                        {agg.suppressed || agg.groupCount === null || agg.groupCount === undefined || agg.groupCount < 5
                          ? 'Suppressed (<5 or unknown group size)'
                          : `${agg.groupCount} consented businesses`}
                      </option>
                    ))}
                  </select>
                  <p className="text-[11px] text-muted">
                    Groups with fewer than 5 businesses are automatically suppressed as &ldquo;Insufficient group size&rdquo;. Enterprise names, bills, locations, and financials are strictly blocked.
                  </p>
                </>
              ) : (
                <>
                  <div className="flex items-center justify-between gap-2">
                    <h3 className="text-xs font-semibold uppercase tracking-wide text-muted">
                      Exact Scenario Snapshot / Revision (FR-080)
                    </h3>
                    <Badge tone="info">{studioSnapshots.length} live Studio</Badge>
                  </div>
                  <label htmlFor="rpt-snapshot" className="block text-xs font-semibold text-ink">
                    Bind report to immutable snapshot
                  </label>
                  <select
                    id="rpt-snapshot"
                    value={effectiveSnapshotId}
                    onChange={(e) => {
                      setSelectedSnapshotId(e.target.value);
                      setViewingHistoryReport(null);
                    }}
                    className="w-full rounded-lg border border-border-strong bg-surface px-2.5 py-2 text-xs text-ink"
                  >
                    {snapshotOptions.map((opt) => (
                      <option key={opt.id} value={opt.id}>
                        {opt.label}
                      </option>
                    ))}
                  </select>
                  {selectedSnapshot && (
                    <div className="flex flex-wrap gap-1.5 text-[11px]">
                      <Badge tone={selectedSnapshot.origin === 'STUDIO_LIVE' ? 'accent' : 'sim'}>
                        {selectedSnapshot.origin === 'STUDIO_LIVE' ? 'Live Studio Snapshot' : 'Canonical Fixture'}
                      </Badge>
                      <Badge tone="neutral">{selectedSnapshot.result.calculationVersion}</Badge>
                      <Badge tone="neutral">{selectedSnapshot.policyVersionIds.join(', ')}</Badge>
                    </div>
                  )}
                </>
              )}

              <div>
                <label htmlFor="rpt-purpose" className="block text-xs font-semibold text-ink">
                  Stated report purpose
                </label>
                <input
                  id="rpt-purpose"
                  type="text"
                  value={purpose}
                  onChange={(e) => setPurpose(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-border-strong bg-surface px-2.5 py-1.5 text-xs text-ink"
                />
              </div>
            </div>

            {/* 3. Field-Level Redaction Toggles */}
            <div className="rounded-xl border border-border bg-surface p-4">
              <div className="flex items-center justify-between gap-2">
                <h3 className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-muted">
                  <Lock size={13} />
                  Field-Level Redaction Toggles
                </h3>
                <Badge tone="neutral">{excludedFields.length} redacted</Badge>
              </div>
              <p className="mt-1 text-[11px] text-muted">
                Unchecked fields are removed from both the live preview and the exported HTML file.
              </p>

              <div className="mt-2.5 space-y-1.5">
                {templateFieldKeys.map((key) => {
                  const meta = FIELD_LABELS[key] ?? { label: key };
                  const checked = includedFields.includes(key);
                  const lockedPrivate =
                    templateId === 'REGIONAL' && activeTemplate.defaultExcludedFields.includes(key);
                  return (
                    <label
                      key={key}
                      className={`flex items-center justify-between gap-2 rounded-lg border border-border/70 px-2.5 py-1.5 text-xs ${
                        lockedPrivate ? 'bg-surface-sunken/70 opacity-75 cursor-not-allowed' : 'cursor-pointer hover:bg-surface-sunken'
                      }`}
                    >
                      <span className="flex items-center gap-2">
                        <input
                          type="checkbox"
                          checked={checked}
                          disabled={lockedPrivate}
                          onChange={() => toggleField(key)}
                        />
                        <span className="text-ink">{meta.label}</span>
                      </span>
                      {lockedPrivate ? (
                        <Badge tone="danger" icon={<Lock size={10} />}>
                          Blocked
                        </Badge>
                      ) : meta.sensitive ? (
                        <Badge tone={checked ? 'warning' : 'neutral'}>
                          {checked ? 'Sensitive included' : 'Redacted'}
                        </Badge>
                      ) : (
                        <Badge tone={checked ? 'success' : 'neutral'}>
                          {checked ? 'Included' : 'Redacted'}
                        </Badge>
                      )}
                    </label>
                  );
                })}
              </div>
            </div>
          </div>

          {/* Right Column: Live 1:1 Template Preview + Export Actions + History */}
          <div className="space-y-4 lg:col-span-7">
            <div className="rounded-xl border border-border bg-surface p-4 space-y-3">
              {!previewReport ? (
                <div role="status" className="rounded-lg border border-border bg-surface-sunken p-6 text-center text-xs text-muted">
                  Switching to aggregate-only regional preview…
                </div>
              ) : (
                <>
                  <div className="flex flex-wrap items-center justify-between gap-2 print:hidden">
                    <div className="flex flex-wrap items-center gap-2">
                      <Eye size={15} className="text-accent-strong" />
                      <h2 className="text-sm font-semibold text-ink">
                        Live 1:1 Export Preview — {previewReport.title}
                      </h2>
                      {viewingHistoryReport && previewReport.id === viewingHistoryReport.id && (
                        <Badge tone="warning">Viewing saved history ({viewingHistoryReport.id})</Badge>
                      )}
                    </div>

                    <div className="flex flex-wrap gap-2">
                      {viewingHistoryReport && previewReport.id === viewingHistoryReport.id && (
                        <Button size="sm" variant="ghost" onClick={() => setViewingHistoryReport(null)}>
                          Return to live builder
                        </Button>
                      )}
                      <Button size="sm" variant="secondary" icon={<BookmarkCheck size={14} />} onClick={handleSaveToHistory}>
                        Save snapshot
                      </Button>
                      {effectiveTemplateId !== 'REGIONAL' && (
                        <Button size="sm" variant="secondary" icon={<Share2 size={14} />} onClick={() => setShareOpen(true)}>
                          Scoped share
                        </Button>
                      )}
                      <Button
                        size="sm"
                        variant="secondary"
                        icon={<Printer size={14} />}
                        disabled={previewReport.suppressed}
                        onClick={handlePrint}
                      >
                        Print / A4 PDF
                      </Button>
                      <Button
                        size="sm"
                        variant="primary"
                        icon={<Download size={14} />}
                        disabled={previewReport.suppressed}
                        onClick={handleDownloadHtml}
                      >
                        Download HTML
                      </Button>
                    </div>
                  </div>

                  {previewReport.suppressed && (
                    <div role="alert" className="flex items-start gap-2 rounded-lg border border-[#f8c4c4] bg-danger-soft p-3 text-xs text-danger">
                      <ShieldAlert size={16} className="mt-0.5 shrink-0" />
                      <div>
                        <p className="font-semibold">Insufficient group size — export suppressed (FR-096 / NFR-023)</p>
                        <p className="mt-0.5 text-ink">{previewReport.suppressionReason}</p>
                      </div>
                    </div>
                  )}

                  {/* Exact 1:1 HTML preview inside sandboxed iframe */}
                  <div className="overflow-hidden rounded-xl border border-border bg-white">
                    <iframe
                      ref={iframeRef}
                      title={`Live preview: ${previewReport.title}`}
                      srcDoc={previewReport.htmlPreview}
                      sandbox="allow-same-origin allow-modals"
                      className="h-[620px] w-full bg-white"
                    />
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-muted print:hidden">
                    <span>
                      Version: <strong>{previewReport.scenarioId}</strong> rev {previewReport.scenarioRevision} · {previewReport.calculationVersion}
                    </span>
                    <span className="flex items-center gap-1">
                      <AlertTriangle size={12} className="text-warning" />
                      Preview matches downloaded HTML 1:1 (HTML-escaped, A4 print CSS)
                    </span>
                  </div>
                </>
              )}
            </div>

            {/* Generated Report History */}
            <div className="rounded-xl border border-border bg-surface p-4 print:hidden">
              <div className="flex items-center justify-between gap-2">
                <h3 className="flex items-center gap-1.5 text-sm font-semibold text-ink">
                  <History size={15} className="text-accent-strong" />
                  Generated Report History ({historyReports.length})
                </h3>
                <Badge tone="neutral">Session memory only</Badge>
              </div>
              {historyReports.length === 0 ? (
                <p className="mt-2 text-xs text-muted">
                  No reports saved to history yet. Click <strong>Save snapshot</strong> above to record an immutable copy for this session.
                </p>
              ) : (
                <ul className="mt-3 space-y-2">
                  {historyReports.map((rpt) => (
                    <li
                      key={rpt.id}
                      className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border p-2.5 text-xs"
                    >
                      <div>
                        <div className="flex flex-wrap items-center gap-1.5">
                          <Badge tone="info">{rpt.templateId}</Badge>
                          <span className="font-semibold text-ink">{rpt.title}</span>
                          <span className="text-[11px] text-muted">{rpt.id}</span>
                        </div>
                        <p className="mt-0.5 text-[11px] text-muted">
                          {rpt.projectId} · {rpt.scenarioId} rev {rpt.scenarioRevision} · Generated {rpt.generatedAt.slice(0, 19).replace('T', ' ')}
                        </p>
                      </div>
                      <div className="flex items-center gap-1.5">
                        <Button size="sm" variant="ghost" onClick={() => setViewingHistoryReport(rpt)}>
                          Preview
                        </Button>
                        <Button
                          size="sm"
                          variant="secondary"
                          disabled={rpt.suppressed}
                          onClick={() =>
                            downloadHtml(
                              `${rpt.projectId}-${rpt.templateId}-rev${rpt.scenarioRevision}.html`.toLowerCase(),
                              rpt.htmlPreview,
                            )
                          }
                        >
                          Download
                        </Button>
                      </div>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </div>
        </div>

        {/* Scoped Share Dialog */}
        <ConfirmShareDialog
          open={shareOpen}
          onClose={() => setShareOpen(false)}
          defaultRecipientRole={shareRecipientDefault}
          defaultRecipientLabel={
            shareRecipientDefault === 'LANDLORD'
              ? 'Demo Property Landlord (fictional)'
              : shareRecipientDefault === 'PROVIDER'
                ? 'Shortlisted EPC Providers (demo)'
                : shareRecipientDefault === 'FINANCE'
                  ? 'Demo Commercial Bank Partner'
                  : 'Internal Business Approver'
          }
          defaultPurpose={purpose}
          availableFields={templateFieldKeys.map((key) => ({
            key,
            label: FIELD_LABELS[key]?.label ?? key,
            sensitive: FIELD_LABELS[key]?.sensitive,
          }))}
          defaultIncluded={includedFields}
          onConfirmShare={handleConfirmShare}
        />
      </div>
    </Page>
  );
}
