/**
 * Smart Assessment wizard (FR-010–FR-020, §6.04). Seven steps with
 * mode-dependent required fields, save-and-resume, explicit "unknown"
 * answers, demo document extraction, automated enrichment and an evidence
 * review with conflict resolution. Uploaded files are never persisted.
 */
import { InfoTip } from '@/components/ui/InfoTip';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  ArrowLeft,
  ArrowRight,
  Camera,
  CheckCircle2,
  Circle,
  CircleAlert,
  FileText,
  Loader2,
  RotateCcw,
  Sparkles,
  Upload,
} from 'lucide-react';
import { Page } from '@/components/layout/Page';
import { EmptyState, ErrorState, LoadingBlock } from '@/components/feedback/States';
import { Badge, type Tone } from '@/components/ui/Badge';
import { Button, ButtonLink } from '@/components/ui/Button';
import { Card, CardBody, CardHeader, PageHeader } from '@/components/ui/Card';
import { FieldShell, SegmentedControl, inputClass } from '@/components/ui/Field';
import { EvidenceBadge } from '@/components/evidence/EvidenceBadge';
import { BarList, CHART_COLORS, ColumnChart, Donut, Legend, ProgressRing } from '@/components/charts';
import { cn } from '@/components/ui/cn';
import type { AcquisitionTask, DataQuality, ProjectMode } from '@/contracts/domain';
import { detectConflicts } from '@/domain/assessment/conflicts';
import { summariseBills } from '@/domain/assessment/bills';
import { type Answer, type FieldDef, type StepId, FIELD_BY_KEY, STEPS, fieldsForStep, isAnswered } from '@/domain/assessment/fields';
import { overallProgress, qualityCoverage, rankQuestions, seedAnswersFromSite, stepProgress } from '@/domain/assessment/progress';
import { useP02Project } from '@/hooks/useP02Project';
import { useFormat, useT, type TKey } from '@/i18n';
import { services } from '@/services';
import { toServiceError } from '@/services/errors';
import type { DemoDocument } from '@/services/contracts/ServiceAdapter';
import { useAssessment, type AssessmentDraft } from '@/stores/assessment';
import { useSession } from '@/stores/session';

const QUALITY_COLOR: Record<DataQuality, string> = {
  VERIFIED: CHART_COLORS.success,
  ESTIMATED: CHART_COLORS.info,
  ASSUMED: CHART_COLORS.amber,
  MISSING: CHART_COLORS.danger,
};
const QUALITY_LABEL: Record<DataQuality, string> = { VERIFIED: 'Verified', ESTIMATED: 'Estimated', ASSUMED: 'Assumed', MISSING: 'Missing or unknown' };

export default function AssessmentPage() {
  const t = useT();
  const role = useSession((s) => s.role);
  const { project, status, error, reload } = useP02Project();
  const draft = useAssessment((s) => (project ? s.drafts[project.id] : undefined));
  const initDraft = useAssessment((s) => s.initDraft);
  const [seedError, setSeedError] = useState<string | null>(null);

  // Seed a draft from the site profile on first open (save-and-resume afterwards).
  useEffect(() => {
    if (!project || draft) return;
    let live = true;
    services
      .getSite(project.siteId, { role })
      .then((d) => live && initDraft(project.id, project.mode, seedAnswersFromSite(d.site, new Date().toISOString())))
      .catch((e) => {
        if (!live) return;
        // User-created shells have no fixture site: start blank rather than inventing values.
        if (toServiceError(e).code === 'NOT_FOUND') initDraft(project.id, project.mode, {});
        else setSeedError(toServiceError(e).message);
      });
    return () => {
      live = false;
    };
  }, [project, draft, initDraft, role]);

  if (status === 'loading' || status === 'idle') return <Page title={t('nav.assessment')}><LoadingBlock rows={5} /></Page>;
  if (error) return <Page title={t('nav.assessment')}><ErrorState error={error} onRetry={reload} /></Page>;
  if (!project)
    return (
      <Page title={t('nav.assessment')}>
        <EmptyState
          title="Choose a project to assess"
          body="Pick a factory or draw a new site on the Factory Map."
          action={<ButtonLink to="/app/explore" variant="primary">Open Factory Map</ButtonLink>}
        />
      </Page>
    );
  if (seedError) return <Page title={t('nav.assessment')}><ErrorState error={{ code: 'SEED', message: seedError, retryable: true, requestId: '-' }} onRetry={() => setSeedError(null)} /></Page>;
  if (!draft) return <Page title={t('nav.assessment')}><LoadingBlock rows={5} label="Preparing assessment draft" /></Page>;

  return <Wizard projectName={project.name} draft={draft} />;
}

function Wizard({ projectName, draft }: { projectName: string; draft: AssessmentDraft }) {
  const t = useT();
  const fmt = useFormat();
  const a = useAssessment();
  const pid = draft.projectId;
  const mode = draft.mode;
  const progress = overallProgress(mode, draft.answers);
  const questions = rankQuestions(mode, draft.answers);
  const stepIndex = STEPS.findIndex((s) => s.id === draft.currentStep);
  const [showErrors, setShowErrors] = useState(false);
  const formStep = ['site', 'operations', 'finance', 'goals'].includes(draft.currentStep);
  const sp = formStep ? stepProgress(draft.currentStep, mode, draft.answers) : null;

  const goto = (step: StepId) => {
    setShowErrors(false);
    a.setStep(pid, step);
    window.scrollTo?.({ top: 0 });
  };
  const next = () => {
    if (sp && sp.missingRequired.length > 0) {
      setShowErrors(true);
      return;
    }
    a.completeStep(pid, draft.currentStep);
    if (stepIndex < STEPS.length - 1) goto(STEPS[stepIndex + 1].id);
  };

  return (
    <Page title={`${projectName} · ${t('nav.assessment')}`}>
      <PageHeader
        meta={
          <>
            <Badge tone="sim">Demo data</Badge>
            <Badge tone="neutral">Draft revision {draft.revision}</Badge>
            <span className="text-xs text-muted">Saved {fmt.date(draft.updatedAt)}</span>
          </>
        }
        title="Smart Assessment"
        detail={projectName}
        actions={
          <SegmentedControl<ProjectMode>
            label="Assessment mode"
            value={mode}
            onChange={(m) => a.setMode(pid, m)}
            options={[
              { value: 'EXISTING', label: 'Existing business' },
              { value: 'FUTURE', label: 'Future development' },
            ]}
          />
        }
      />

      {/* Stepper: each step shows its own completion ring */}
      <nav aria-label="Assessment steps" className="mb-6 overflow-x-auto">
        <ol className="flex min-w-max gap-2">
          {STEPS.map((s, i) => {
            const done = draft.completedSteps.includes(s.id);
            const current = s.id === draft.currentStep;
            const p = ['site', 'operations', 'finance', 'goals'].includes(s.id) ? stepProgress(s.id, mode, draft.answers) : null;
            return (
              <li key={s.id}>
                <button
                  type="button"
                  onClick={() => goto(s.id)}
                  aria-current={current ? 'step' : undefined}
                  className={cn(
                    'flex min-h-11 items-center gap-2 rounded-lg border px-3 py-2 text-left text-[13px] transition-colors',
                    current ? 'border-accent bg-accent-soft text-ink' : 'border-border bg-surface text-muted hover:text-ink',
                  )}
                >
                  {done ? (
                    <CheckCircle2 className="h-4 w-4 text-success" aria-hidden />
                  ) : p && p.required > 0 ? (
                    <ProgressRing size={20} value={p.requiredDone} max={p.required} label={`${p.requiredDone} of ${p.required} required`}>
                      <span />
                    </ProgressRing>
                  ) : (
                    <Circle className="h-4 w-4" aria-hidden />
                  )}
                  <span className="font-medium">
                    {i + 1}. {t(`step.${s.id}` as TKey)}
                  </span>
                </button>
              </li>
            );
          })}
        </ol>
      </nav>

      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_320px]">
        <div className="min-w-0 space-y-6">
          {formStep && <FieldsStep draft={draft} step={draft.currentStep} showErrors={showErrors} />}
          {draft.currentStep === 'documents' && <DocumentsStep draft={draft} />}
          {draft.currentStep === 'enrichment' && <EnrichmentStep draft={draft} />}
          {draft.currentStep === 'review' && <ReviewStep draft={draft} />}

          {showErrors && sp && sp.missingRequired.length > 0 && (
            <div role="alert" className="flex items-start gap-2 rounded-md border border-[#f8c4c4] bg-danger-soft px-3 py-2 text-[13px] text-danger">
              <CircleAlert className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
              Answer or mark unknown: {sp.missingRequired.map((d) => d.label).join(', ')}.
            </div>
          )}

          <div className="flex flex-wrap items-center justify-between gap-3">
            <Button icon={<ArrowLeft className="h-4 w-4" />} disabled={stepIndex === 0} onClick={() => goto(STEPS[Math.max(0, stepIndex - 1)].id)}>
              Back
            </Button>
            <div className="flex flex-wrap gap-2">
              {sp && sp.required === 0 && stepIndex < STEPS.length - 1 && (
                <Button variant="ghost" onClick={() => goto(STEPS[stepIndex + 1].id)}>
                  Skip optional step
                </Button>
              )}
              {stepIndex < STEPS.length - 1 ? (
                <Button variant="primary" icon={<ArrowRight className="h-4 w-4" />} onClick={next}>
                  Save and continue
                </Button>
              ) : (
                <ButtonLink variant="primary" to="/app/studio" icon={<ArrowRight className="h-4 w-4" />}>
                  Continue to Energy Studio
                </ButtonLink>
              )}
            </div>
          </div>
        </div>

        <aside className="space-y-4">
          <Card>
            <CardBody className="flex items-center gap-4">
              <ProgressRing size={76} value={progress.done} max={progress.required} label={`${progress.done} of ${progress.required} required answers`} />
              <div>
                <div className="flex items-center gap-1 text-[15px] font-semibold text-ink">
                  {progress.done} of {progress.required} required
                  <InfoTip>An explicit “unknown” counts as answered, never as zero.</InfoTip>
                </div>
              </div>
            </CardBody>
            <div className="border-t border-border px-4 py-3">
              <BarList
                items={progress.steps.map((s) => ({
                  label: t(`step.${s.step}` as TKey),
                  value: s.required ? s.requiredDone : null,
                  color: s.requiredDone === s.required ? CHART_COLORS.success : CHART_COLORS.accent,
                  note: s.required ? undefined : 'No required questions in this mode',
                }))}
                max={Math.max(1, ...progress.steps.map((s) => s.required))}
                format={(v) => `${v}`}
              />
            </div>
          </Card>
          <Card>
            <CardHeader title="Questions that matter most" detail={`${questions.length} high-impact answers still missing`} />
            <ol className="divide-y divide-border">
              {questions.slice(0, 5).map((q, i) => (
                <li key={q.def.key} className="px-4 py-3">
                  <div className="flex items-start gap-2">
                    <span className="mt-0.5 grid h-5 w-5 shrink-0 place-items-center rounded-full bg-accent-soft text-[11px] font-semibold text-accent-strong">{i + 1}</span>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-1 text-[13px] font-semibold text-ink">{q.def.label}<InfoTip size={13}>{q.reason}</InfoTip></div>
                      <div className="mt-1.5 flex flex-wrap gap-1">
                        <Badge tone={q.def.impact === 'HIGH' ? 'warning' : 'neutral'}>{q.def.impact === 'HIGH' ? 'High impact' : 'Medium impact'}</Badge>
                        {q.affectedPathways.map((p) => (
                          <Badge key={p} tone="info">{p}</Badge>
                        ))}
                      </div>
                    </div>
                    <Button size="sm" variant="ghost" onClick={() => goto(q.def.step)}>
                      Answer
                    </Button>
                  </div>
                </li>
              ))}
              {questions.length === 0 && <li className="px-4 py-4 text-[13px] text-muted">All high-impact questions answered or marked unknown.</li>}
            </ol>
          </Card>
        </aside>
      </div>
    </Page>
  );
}

function FieldsStep({ draft, step, showErrors }: { draft: AssessmentDraft; step: StepId; showErrors: boolean }) {
  const t = useT();
  const defs = fieldsForStep(step, draft.mode, draft.answers);
  return (
    <Card>
      <CardHeader
        title={t(`step.${step}` as TKey)}
        subtitle={draft.mode === 'FUTURE' ? 'Projected and assumed values for a planned development.' : 'Actual values where you have them; mark anything you do not know.'}
      />
      <CardBody className="grid gap-5 sm:grid-cols-2">
        {defs.map((d) => (
          <AnswerField key={d.key} draft={draft} def={d} showErrors={showErrors} />
        ))}
        {step === 'operations' && draft.mode === 'FUTURE' && <FutureDemandCases projectId={draft.projectId} />}
      </CardBody>
    </Card>
  );
}

function AnswerField({ draft, def, showErrors }: { draft: AssessmentDraft; def: FieldDef; showErrors: boolean }) {
  const a = useAssessment();
  const answer = draft.answers[def.key];
  const id = `f-${def.key}`;
  const required = def.requiredFor.includes(draft.mode);
  const err = showErrors && required && !isAnswered(answer) ? 'Required: answer or mark unknown' : null;
  const val = answer && !answer.unknown && answer.value !== null ? String(answer.value) : '';
  const set = (raw: string) => {
    if (def.kind === 'number') {
      if (raw === '') return a.setAnswer(draft.projectId, def.key, null);
      const n = Number(raw);
      if (!Number.isFinite(n)) return;
      a.setAnswer(draft.projectId, def.key, n);
    } else a.setAnswer(draft.projectId, def.key, raw === '' ? null : raw);
  };
  const outOfRange = def.kind === 'number' && val !== '' && ((def.min !== undefined && Number(val) < def.min) || (def.max !== undefined && Number(val) > def.max));

  return (
    <FieldShell
      label={`${def.label}${def.unit ? ` (${def.unit})` : ''}`}
      htmlFor={id}
      required={required}
      error={err ?? (outOfRange ? `Allowed range ${def.min ?? '…'} to ${def.max ?? '…'}` : null)}
      hint={answer?.original ? `Original: ${String(answer.original.value ?? 'unknown')} · ${answer.original.sourceLabel}` : def.help}
      trailing={answer && <EvidenceBadge compact evidence={{ quality: answer.unknown ? 'MISSING' : answer.quality, origin: answer.origin, sourceLabel: answer.sourceLabel, date: answer.updatedAt, original: answer.original ? { value: answer.original.value, sourceLabel: answer.original.sourceLabel } : null }} />}
    >
      <div className="flex gap-2">
        {def.kind === 'select' ? (
          <select id={id} className={cn(inputClass, err && 'border-danger')} value={val} onChange={(e) => set(e.target.value)}>
            <option value="">{answer?.unknown ? 'Marked unknown' : 'Select…'}</option>
            {def.options!.map((o) => (
              <option key={o.value} value={o.value}>
                {o.label}
              </option>
            ))}
          </select>
        ) : (
          <input
            id={id}
            className={cn(inputClass, err && 'border-danger')}
            type={def.kind === 'number' ? 'number' : def.kind === 'date' ? 'date' : 'text'}
            inputMode={def.kind === 'number' ? 'decimal' : undefined}
            min={def.min}
            max={def.max}
            placeholder={answer?.unknown ? 'Marked unknown' : undefined}
            value={val}
            onChange={(e) => set(e.target.value)}
          />
        )}
        {def.allowUnknown && (
          <Button
            variant={answer?.unknown ? 'dark' : 'secondary'}
            aria-pressed={Boolean(answer?.unknown)}
            onClick={() => a.markUnknown(draft.projectId, def.key)}
            title="Mark as unknown; it stays unknown and is never treated as zero"
          >
            Unknown
          </Button>
        )}
      </div>
    </FieldShell>
  );
}

function FutureDemandCases({ projectId }: { projectId: string }) {
  const fmt = useFormat();
  const [cases, setCases] = useState<Awaited<ReturnType<typeof services.getFutureDemandCases>> | null>(null);
  useEffect(() => {
    services.getFutureDemandCases(projectId).then(setCases, () => setCases([]));
  }, [projectId]);
  if (!cases || cases.length === 0) return null;
  const labels = ['Low', 'Base', 'High'];
  return (
    <div className="sm:col-span-2 rounded-md border border-border p-4">
      <div className="mb-3 flex items-center justify-between gap-2">
        <div className="text-[13px] font-semibold text-ink">Projected annual demand by case</div>
        <Badge tone="warning">Assumed</Badge>
      </div>
      <ColumnChart
        label="Projected demand for low, base and high cases"
        items={cases.map((c, i) => ({ label: labels[i] ?? `Case ${i + 1}`, value: c.demandKwh, color: i === 1 ? CHART_COLORS.accent : CHART_COLORS.accentSoft }))}
        format={(v) => `${fmt.number(v / 1000)} MWh`}
      />
    </div>
  );
}

const ACCEPT = '.pdf,.png,.jpg,.jpeg,.csv,application/pdf,image/png,image/jpeg,text/csv';
const MIME_BY_EXT: Record<string, string> = { pdf: 'application/pdf', png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', csv: 'text/csv' };

interface UploadRow {
  id: string;
  name: string;
  size: number;
  status: 'checking' | 'no-extraction' | 'rejected' | 'cancelled';
  message: string;
  ctrl?: AbortController;
}

function DocumentsStep({ draft }: { draft: AssessmentDraft }) {
  const fmt = useFormat();
  const a = useAssessment();
  const [docs, setDocs] = useState<DemoDocument[] | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [uploads, setUploads] = useState<UploadRow[]>([]);
  const [camera, setCamera] = useState<'idle' | 'asking' | 'denied' | 'unavailable' | 'granted'>('idle');
  const [drag, setDrag] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);
  const camRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    services.listDemoDocuments(draft.projectId).then(setDocs, () => setDocs([]));
  }, [draft.projectId]);

  const extract = async (doc: DemoDocument) => {
    setBusy(doc.id);
    setErr(null);
    try {
      const r = await services.extractDocument({ demoDocumentId: doc.id });
      if (r.fields.length) a.setExtraction(draft.projectId, { documentId: r.documentId, label: r.label, adapter: r.adapter, fields: r.fields, confirmed: false }, r.bills);
      else a.setExtraction(draft.projectId, draft.extraction, r.bills);
    } catch (e) {
      setErr(toServiceError(e).message);
    } finally {
      setBusy(null);
    }
  };

  // Files are only inspected for type and size and are never stored (NFR-022).
  const addFiles = (files: FileList | null) => {
    if (!files) return;
    for (const f of Array.from(files)) {
      const ext = f.name.split('.').pop()?.toLowerCase() ?? '';
      const ctrl = new AbortController();
      const row: UploadRow = { id: `${f.name}-${f.size}-${Date.now()}`, name: f.name, size: f.size, status: 'checking', message: 'Checking file…', ctrl };
      setUploads((u) => [row, ...u]);
      services
        .extractDocument({ fileName: f.name, mimeType: f.type || MIME_BY_EXT[ext] || 'application/octet-stream', sizeBytes: f.size }, ctrl.signal)
        .then(
          (r) => setUploads((u) => u.map((x) => (x.id === row.id ? { ...x, status: 'no-extraction', message: r.label, ctrl: undefined } : x))),
          (e) => {
            const se = toServiceError(e);
            setUploads((u) => u.map((x) => (x.id === row.id ? { ...x, status: se.code === 'CANCELLED' ? 'cancelled' : 'rejected', message: se.message, ctrl: undefined } : x)));
          },
        );
    }
  };

  const askCamera = async () => {
    if (!navigator.mediaDevices?.getUserMedia) {
      setCamera('unavailable');
      return;
    }
    setCamera('asking');
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' } });
      stream.getTracks().forEach((tr) => tr.stop());
      setCamera('granted');
      camRef.current?.click();
    } catch {
      setCamera('denied');
    }
  };

  const ex = draft.extraction;
  const bills = summariseBills(draft.billHistory);

  return (
    <>
      <Card>
        <CardHeader title="Documents" subtitle={draft.mode === 'FUTURE' ? 'Masterplan, site plan or concept documents (optional). No bill is needed.' : 'TNB bills, meter CSV, lease, ESG letter or existing system documents.'} />
        <CardBody className="space-y-4">
          <div
            onDragOver={(e) => {
              e.preventDefault();
              setDrag(true);
            }}
            onDragLeave={() => setDrag(false)}
            onDrop={(e) => {
              e.preventDefault();
              setDrag(false);
              addFiles(e.dataTransfer.files);
            }}
            className={cn('flex flex-col items-center gap-3 rounded-lg border-2 border-dashed px-4 py-8 text-center', drag ? 'border-accent bg-accent-soft' : 'border-border-strong')}
          >
            <Upload className="h-6 w-6 text-muted" aria-hidden />
            <div className="text-[13px] text-ink">Drop files here</div>
            <div className="text-xs text-muted">PDF, PNG, JPEG, CSV · 10 MB</div>
            <div className="flex flex-wrap justify-center gap-2">
              <Button icon={<FileText className="h-4 w-4" />} onClick={() => fileRef.current?.click()}>
                Browse files
              </Button>
              <Button icon={<Camera className="h-4 w-4" />} onClick={askCamera} disabled={camera === 'asking'}>
                Use camera
              </Button>
            </div>
            <input ref={fileRef} type="file" accept={ACCEPT} multiple className="sr-only" onChange={(e) => addFiles(e.target.files)} aria-label="Choose documents" />
            <input ref={camRef} type="file" accept="image/*" capture="environment" className="sr-only" onChange={(e) => addFiles(e.target.files)} aria-label="Capture a document photo" />
            {(camera === 'denied' || camera === 'unavailable') && (
              <p className="text-xs text-warning">
                {camera === 'denied' ? 'Camera permission was denied.' : 'No camera is available here.'} Upload a file instead.
              </p>
            )}
          </div>

          {uploads.length > 0 && (
            <ul className="divide-y divide-border rounded-md border border-border">
              {uploads.map((u) => (
                <li key={u.id} className="flex flex-wrap items-center gap-3 px-3 py-2 text-[13px]">
                  {u.status === 'checking' ? <Loader2 className="h-4 w-4 animate-spin text-muted" aria-hidden /> : u.status === 'rejected' ? <CircleAlert className="h-4 w-4 text-danger" aria-hidden /> : <FileText className="h-4 w-4 text-muted" aria-hidden />}
                  <span className="min-w-0 flex-1 truncate font-medium text-ink">{u.name}</span>
                  <span className="text-xs text-muted">{fmt.number(u.size / 1024)} KB</span>
                  <span className={cn('basis-full text-xs sm:basis-auto', u.status === 'rejected' ? 'text-danger' : 'text-muted')}>{u.message}</span>
                  {u.ctrl ? (
                    <Button size="sm" variant="ghost" onClick={() => u.ctrl?.abort()}>
                      Cancel
                    </Button>
                  ) : (
                    <Button size="sm" variant="ghost" onClick={() => setUploads((x) => x.filter((r) => r.id !== u.id))}>
                      Remove
                    </Button>
                  )}
                </li>
              ))}
            </ul>
          )}

          {docs && docs.length > 0 && (
            <div>
              <div className="mb-2 text-[13px] font-semibold text-ink">Sample documents</div>
              <ul className="grid gap-2 sm:grid-cols-2">
                {docs.map((d) => (
                  <li key={d.id} className="flex flex-col gap-2 rounded-md border border-border p-3">
                    <div className="flex items-center gap-1 text-[13px] font-medium text-ink">{d.name}<InfoTip size={13}>{d.description} {d.watermark}</InfoTip></div>
                    <Button size="sm" variant="primary" className="self-start" onClick={() => extract(d)} disabled={busy !== null} icon={busy === d.id ? <Loader2 className="h-4 w-4 animate-spin" /> : <Sparkles className="h-4 w-4" />}>
                      Extract
                    </Button>
                  </li>
                ))}
              </ul>
            </div>
          )}
          {err && <p role="alert" className="text-[13px] text-danger">{err}</p>}
        </CardBody>
      </Card>

      {ex && (
        <Card>
          <CardHeader
            title="Extracted fields"
            detail={ex.label}
            action={
              <>
                <Badge tone={ex.adapter === 'MOCK' ? 'sim' : 'success'}>{ex.adapter === 'MOCK' ? 'Demo extraction' : 'Verified adapter'}</Badge>
                <Button size="sm" variant="primary" disabled={ex.confirmed} onClick={() => a.confirmExtraction(draft.projectId)}>
                  {ex.confirmed ? 'Confirmed' : 'Confirm fields'}
                </Button>
              </>
            }
          />
          <div className="overflow-x-auto">
            <table className="w-full min-w-[640px] text-[13px]">
              <thead className="bg-surface-sunken text-left text-xs text-muted">
                <tr>
                  <th className="px-4 py-2 font-medium">Field</th>
                  <th className="px-4 py-2 font-medium">Extracted</th>
                  <th className="px-4 py-2 font-medium">Your correction</th>
                  <th className="px-4 py-2 font-medium">Source</th>
                  <th className="px-4 py-2 font-medium">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {ex.fields.map((f) => (
                  <tr key={f.key}>
                    <td className="px-4 py-2 font-medium text-ink">{f.label}</td>
                    <td className="px-4 py-2 tabular-nums text-muted">
                      {f.originalValue ?? 'Not on document'} {f.originalValue !== null && f.unit}
                    </td>
                    <td className="px-4 py-2">
                      <input
                        aria-label={`Correct ${f.label}`}
                        className={cn(inputClass, 'h-8 w-40')}
                        defaultValue={f.correctedValue === undefined || f.correctedValue === null ? '' : String(f.correctedValue)}
                        onBlur={(e) => {
                          const v = e.target.value.trim();
                          if (v === '' && f.correctedValue === undefined) return;
                          a.correctField(draft.projectId, f.key, v === '' ? null : typeof f.originalValue === 'number' && Number.isFinite(Number(v)) ? Number(v) : v);
                        }}
                      />
                    </td>
                    <td className="px-4 py-2 text-xs text-muted">{f.sourcePage}{f.confidence !== null ? ` · ${Math.round(f.confidence * 100)}% demo confidence` : ''}</td>
                    <td className="px-4 py-2">
                      <Badge tone={f.status === 'CONFIRMED' ? 'success' : f.status === 'CORRECTED' ? 'info' : f.status === 'UNKNOWN' ? 'danger' : 'warning'}>{f.status.replace('_', ' ').toLowerCase()}</Badge>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      )}

      {bills.count > 0 && (
        <Card>
          <CardHeader title={`${bills.count} months of bills loaded`} detail={bills.annualImportKwh !== null ? `Annual import ${fmt.kwh(bills.annualImportKwh)} · peak MD ${fmt.number(bills.peakMaximumDemandKw)} kW` : 'Annual totals need a complete 12-month set'} />
          <CardBody>
            <ColumnChart
              label="Monthly import from bills"
              items={[...draft.billHistory].sort((x, y) => x.period.localeCompare(y.period)).map((b) => ({ label: fmt.date(b.period).split(' ')[0], value: b.importKwh }))}
              format={(v) => `${fmt.number(v / 1000)}k`}
            />
          </CardBody>
        </Card>
      )}
    </>
  );
}

const TASK_TONE: Record<AcquisitionTask['status'], Tone> = {
  QUEUED: 'neutral',
  RUNNING: 'info',
  COMPLETE: 'success',
  FAILED: 'danger',
  NOT_AVAILABLE: 'neutral',
  NEEDS_REVIEW: 'warning',
};

function EnrichmentStep({ draft }: { draft: AssessmentDraft }) {
  const fmt = useFormat();
  const a = useAssessment();
  const [running, setRunning] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [retrying, setRetrying] = useState<string | null>(null);
  const [overrideFor, setOverrideFor] = useState<string | null>(null);
  const [ov, setOv] = useState({ value: '', reason: '' });
  const ctrl = useRef<AbortController | null>(null);

  const run = async () => {
    ctrl.current?.abort();
    const c = new AbortController();
    ctrl.current = c;
    setRunning(true);
    setErr(null);
    a.setTasks(draft.projectId, ['Bill extraction', 'Location matching', 'Building footprint', 'Solar / weather data', 'Zoning / land-use layer', 'Policy sources', 'Industry assumption'].map((label, i) => ({ id: `Q-${i}`, label, status: 'RUNNING', source: '…', method: '…', quality: 'MISSING', detail: 'Running' })));
    try {
      const tasks = await services.enrichAssessment(draft.projectId, draft.mode, c.signal);
      a.setTasks(draft.projectId, tasks);
    } catch (e) {
      const se = toServiceError(e);
      a.setTasks(draft.projectId, []);
      if (se.code !== 'CANCELLED') setErr(se.message);
    } finally {
      setRunning(false);
    }
  };
  const retry = async (id: string) => {
    setRetrying(id);
    try {
      a.upsertTask(draft.projectId, await services.retryAcquisitionTask(draft.projectId, id));
    } catch (e) {
      setErr(toServiceError(e).message);
    } finally {
      setRetrying(null);
    }
  };

  const counts = useMemo(() => {
    const c: Record<string, number> = {};
    for (const t of draft.tasks) c[t.status] = (c[t.status] ?? 0) + 1;
    return c;
  }, [draft.tasks]);

  return (
    <Card>
      <CardHeader
        title="Automated enrichment"
        subtitle="Failed sources never block you: retry or enter a value."
        action={
          running ? (
            <Button size="sm" onClick={() => ctrl.current?.abort()}>
              Cancel
            </Button>
          ) : (
            <Button size="sm" variant="primary" icon={<RotateCcw className="h-4 w-4" />} onClick={run}>
              {draft.tasks.length ? 'Run again' : 'Run enrichment'}
            </Button>
          )
        }
      />
      {draft.tasks.length > 0 && !running && (
        <CardBody className="flex flex-wrap items-center gap-6 border-b border-border">
          <Donut
            size={96}
            label="Enrichment task status"
            segments={[
              { label: 'Complete', value: counts.COMPLETE ?? 0, color: CHART_COLORS.success },
              { label: 'Needs review', value: counts.NEEDS_REVIEW ?? 0, color: CHART_COLORS.amber },
              { label: 'Failed', value: counts.FAILED ?? 0, color: CHART_COLORS.danger },
              { label: 'Not available', value: counts.NOT_AVAILABLE ?? 0, color: CHART_COLORS.slate },
            ]}
            center={<span className="text-[15px] font-bold text-ink">{draft.tasks.length}</span>}
          />
          <Legend
            items={[
              { label: 'Complete', value: counts.COMPLETE ?? 0, color: CHART_COLORS.success },
              { label: 'Needs review', value: counts.NEEDS_REVIEW ?? 0, color: CHART_COLORS.amber },
              { label: 'Failed', value: counts.FAILED ?? 0, color: CHART_COLORS.danger },
              { label: 'Not available', value: counts.NOT_AVAILABLE ?? 0, color: CHART_COLORS.slate },
            ]}
          />
        </CardBody>
      )}
      <CardBody className="grid gap-3 sm:grid-cols-2">
        {draft.tasks.length === 0 && !running && <p className="text-[13px] text-muted sm:col-span-2">Not run yet</p>}
        {draft.tasks.map((task) => (
          <div key={task.id} className="flex flex-col gap-2 rounded-md border border-border p-3">
            <div className="flex items-center justify-between gap-2">
              <span className="flex items-center gap-1 text-[13px] font-semibold text-ink">
                {task.label}
                {task.status !== 'RUNNING' && (
                  <InfoTip size={13}>
                    {task.source} · {task.method}
                    {task.date ? ` · ${fmt.date(task.date)}` : ''}
                  </InfoTip>
                )}
              </span>
              <Badge tone={TASK_TONE[task.status]} icon={task.status === 'RUNNING' ? <Loader2 className="h-3 w-3 animate-spin" /> : undefined}>
                {task.status.replace('_', ' ').toLowerCase()}
              </Badge>
            </div>
            {task.status !== 'RUNNING' && (
              <>
                <div className="text-xs text-muted">{task.detail}</div>
                {task.override && (
                  <div className="rounded bg-warning-soft px-2 py-1 text-xs text-warning">
                    Manual value “{task.override.value}”: {task.override.reason}
                  </div>
                )}
                <div className="flex flex-wrap gap-2">
                  {task.status === 'FAILED' && (
                    <Button size="sm" onClick={() => retry(task.id)} disabled={retrying === task.id} icon={retrying === task.id ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : undefined}>
                      Retry
                    </Button>
                  )}
                  {(task.status === 'FAILED' || task.status === 'NOT_AVAILABLE' || task.status === 'NEEDS_REVIEW') && (
                    <Button size="sm" variant="ghost" onClick={() => setOverrideFor(overrideFor === task.id ? null : task.id)}>
                      Enter manual value
                    </Button>
                  )}
                </div>
                {overrideFor === task.id && (
                  <form
                    className="space-y-2"
                    onSubmit={(e) => {
                      e.preventDefault();
                      if (!ov.value.trim() || !ov.reason.trim()) return;
                      a.overrideTask(draft.projectId, task.id, ov.value.trim(), ov.reason.trim());
                      setOv({ value: '', reason: '' });
                      setOverrideFor(null);
                    }}
                  >
                    <input aria-label="Manual value" className={cn(inputClass, 'h-9')} placeholder="Value, e.g. 1,350 kWh/kWp/yr" value={ov.value} onChange={(e) => setOv({ ...ov, value: e.target.value })} />
                    <input aria-label="Reason" className={cn(inputClass, 'h-9')} placeholder="Reason and source" value={ov.reason} onChange={(e) => setOv({ ...ov, reason: e.target.value })} />
                    <Button size="sm" type="submit" variant="primary" disabled={!ov.value.trim() || !ov.reason.trim()}>
                      Save manual value
                    </Button>
                  </form>
                )}
              </>
            )}
          </div>
        ))}
        {err && <p role="alert" className="text-[13px] text-danger sm:col-span-2">{err}</p>}
      </CardBody>
    </Card>
  );
}

function ReviewStep({ draft }: { draft: AssessmentDraft }) {
  const fmt = useFormat();
  const a = useAssessment();
  const cov = qualityCoverage(draft.mode, draft.answers);
  const total = Object.values(cov).reduce((s, n) => s + n, 0);
  const conflicts = detectConflicts(draft.answers, draft.billHistory.length ? summariseBills(draft.billHistory) : null, draft.conflictResolutions);
  const rows = Object.entries(draft.answers)
    .filter(([k]) => FIELD_BY_KEY[k])
    .sort(([x], [y]) => FIELD_BY_KEY[x].label.localeCompare(FIELD_BY_KEY[y].label));
  const segs = (Object.keys(cov) as DataQuality[]).map((q) => ({ label: QUALITY_LABEL[q], value: cov[q], color: QUALITY_COLOR[q] }));
  const show = (ans: Answer, def: FieldDef) => (ans.unknown ? 'Unknown' : ans.value === null || ans.value === '' ? '—' : typeof ans.value === 'number' ? `${fmt.number(ans.value)}${def.unit ? ` ${def.unit}` : ''}` : (def.options?.find((o) => o.value === ans.value)?.label ?? String(ans.value)));

  return (
    <>
      <Card>
        <CardHeader title="Evidence coverage" detail={`${total} material inputs for this ${draft.mode === 'FUTURE' ? 'development' : 'site'}`} />
        <CardBody className="flex flex-wrap items-center gap-8">
          <Donut size={140} thickness={18} label="Evidence quality across inputs" segments={segs} center={<div><div className="text-[22px] font-bold text-ink">{cov.VERIFIED + cov.ESTIMATED}</div><div className="text-[11px] text-muted">backed by a source</div></div>} />
          <div className="min-w-[200px] flex-1">
            <Legend items={segs} />
          </div>
        </CardBody>
      </Card>

      <Card>
        <CardHeader title={conflicts.length ? `${conflicts.length} values disagree with your documents` : 'No conflicting values'} subtitle="A conflict stays flagged until you choose which value to use. Both values are kept for audit." />
        {conflicts.length > 0 && (
          <CardBody className="space-y-3">
            {conflicts.map((c) => (
              <div key={c.key} className="rounded-md border border-border p-3">
                <div className="mb-2 flex items-center justify-between gap-2">
                  <span className="text-[13px] font-semibold text-ink">{c.label}</span>
                  <Badge tone={c.resolution ? 'success' : 'warning'}>{c.resolution ? `Using ${c.resolution === 'DOCUMENT' ? 'document' : 'manual'} value` : 'Unresolved'}</Badge>
                </div>
                <BarList
                  items={[
                    { label: `Document · ${c.documentSource}`, value: c.documentValue, color: CHART_COLORS.info, strong: c.resolution === 'DOCUMENT' },
                    { label: `Manual · ${c.manualSource}`, value: c.manualValue, color: CHART_COLORS.amber, strong: c.resolution === 'MANUAL' },
                  ]}
                  format={(v) => `${fmt.number(v)} ${c.unit}`}
                />
                <div className="mt-3 flex flex-wrap gap-2">
                  <Button size="sm" variant={c.resolution === 'DOCUMENT' ? 'primary' : 'secondary'} onClick={() => a.resolveConflict(draft.projectId, c.key, 'DOCUMENT', c.documentValue, c.documentSource)}>
                    Use document value
                  </Button>
                  <Button size="sm" variant={c.resolution === 'MANUAL' ? 'primary' : 'secondary'} onClick={() => a.resolveConflict(draft.projectId, c.key, 'MANUAL', c.documentValue, c.documentSource)}>
                    Keep manual value
                  </Button>
                </div>
              </div>
            ))}
          </CardBody>
        )}
      </Card>

      <Card>
        <CardHeader title="Every input and where it came from" action={<ButtonLink size="sm" to="/app/assessment/review">Open energy assessment</ButtonLink>} />
        <div className="overflow-x-auto">
          <table className="w-full min-w-[560px] text-[13px]">
            <thead className="bg-surface-sunken text-left text-xs text-muted">
              <tr>
                <th className="px-4 py-2 font-medium">Input</th>
                <th className="px-4 py-2 font-medium">Value</th>
                <th className="px-4 py-2 font-medium">Evidence</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {rows.map(([k, ans]) => {
                const def = FIELD_BY_KEY[k];
                return (
                  <tr key={k}>
                    <td className="px-4 py-2 font-medium text-ink">{def.label}</td>
                    <td className="px-4 py-2 tabular-nums">
                      {show(ans, def)}
                      {ans.original && <div className="text-[11px] text-muted">was {String(ans.original.value ?? 'unknown')}</div>}
                    </td>
                    <td className="px-4 py-2">
                      <EvidenceBadge compact evidence={{ quality: ans.unknown ? 'MISSING' : ans.quality, origin: ans.origin, sourceLabel: ans.sourceLabel, date: ans.updatedAt, original: ans.original ? { value: ans.original.value, sourceLabel: ans.original.sourceLabel } : null }} />
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        <CardBody className="border-t border-border text-xs text-muted">
          You can continue to the Studio with missing evidence; results stay labelled as conditional. <Link className="text-accent-strong underline" to="/app/privacy">How we handle your documents</Link>
        </CardBody>
      </Card>
    </>
  );
}
