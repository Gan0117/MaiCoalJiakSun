import { useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { ArrowLeft, CheckCircle2, FileDiff, RotateCcw, ShieldCheck } from 'lucide-react';
import { Page } from '@/components/layout/Page';
import { SimulationBanner } from '@/components/evidence/SimulationBanner';
import { ErrorState, LoadingBlock, UnauthorisedState } from '@/components/feedback/States';
import { Badge, type Tone } from '@/components/ui/Badge';
import { Button, ButtonLink } from '@/components/ui/Button';
import { Card, CardBody, CardHeader, PageHeader } from '@/components/ui/Card';
import { SelectInput, TextInput } from '@/components/ui/Field';
import { comparePolicyVersions, type PolicyDraft, type PolicyDraftStatus } from '@/domain/policy/versions';
import { useAsync } from '@/hooks/useAsync';
import { useT } from '@/i18n';
import { services } from '@/services';
import { useSession } from '@/stores/session';

const STATUS_TONE: Record<PolicyDraftStatus, Tone> = {
  DRAFT: 'neutral',
  IN_REVIEW: 'info',
  ACCEPTED: 'success',
  REJECTED: 'danger',
  PUBLISHED_DEMO: 'sim',
};

export function PolicyAdminListPage() {
  const t = useT();
  const role = useSession((s) => s.role);
  const navigate = useNavigate();
  const versions = useAsync(() => services.listPolicyVersions(), [], true);
  const drafts = useAsync(() => services.listPolicyAdminDrafts({ role }), [role], role === 'POLICY_ADMIN');

  const [baseVersionId, setBaseVersionId] = useState('ATAP-2026');
  const [versionId, setVersionId] = useState('ATAP-2026-V2');
  const [authorId, setAuthorId] = useState('policy-author-demo');
  const [ruleSummaries, setRuleSummaries] = useState('Updated export credit verification clause pending reviewer sign-off');
  const [error, setError] = useState<string | null>(null);

  if (role !== 'POLICY_ADMIN') {
    return (
      <Page title={t('nav.policyAdmin')}>
        <UnauthorisedState action={<ButtonLink to="/app/policy" variant="primary">Back to Policy Centre</ButtonLink>} />
      </Page>
    );
  }

  if (versions.status === 'loading' || versions.status === 'idle' || drafts.status === 'loading' || drafts.status === 'idle') {
    return (
      <Page title={t('nav.policyAdmin')}>
        <LoadingBlock rows={5} />
      </Page>
    );
  }

  if (versions.status === 'error') return <Page title={t('nav.policyAdmin')}><ErrorState error={versions.error} onRetry={versions.reload} /></Page>;
  if (drafts.status === 'error') return <Page title={t('nav.policyAdmin')}><ErrorState error={drafts.error} onRetry={drafts.reload} /></Page>;

  async function createDraft() {
    try {
      setError(null);
      const created = await services.createPolicyAdminDraft(
        {
          baseVersionId,
          versionId: versionId.trim(),
          authorId: authorId.trim(),
          ruleSummaries: ruleSummaries.split('\n').map((s) => s.trim()).filter(Boolean),
        },
        { role },
      );
      navigate(`/admin/policies/${encodeURIComponent(created.draftId)}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not create policy draft.');
    }
  }

  return (
    <Page title={t('nav.policyAdmin')}>
      <PageHeader
        meta={<Badge tone="sim">DEMO · Policy Admin</Badge>}
        title={t('nav.policyAdmin')}
        subtitle="Create versioned policy drafts, run required test cases, enforce separate reviewer sign-off, and inspect reference-only scenario impacts."
      />

      <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
        <Card className="lg:col-span-5">
          <CardHeader title="Create new policy draft" subtitle="Clones a base version without mutating historical snapshots" />
          <CardBody className="space-y-3">
            <SelectInput
              label="Base policy version"
              value={baseVersionId}
              onChange={(e) => setBaseVersionId(e.target.value)}
              options={versions.data.map((v) => ({ value: v.id, label: `${v.id} · ${v.programme}` }))}
            />
            <TextInput label="New version ID" value={versionId} onChange={(e) => setVersionId(e.target.value)} />
            <TextInput label="Author ID" value={authorId} onChange={(e) => setAuthorId(e.target.value)} />
            <TextInput label="Rule summary" value={ruleSummaries} onChange={(e) => setRuleSummaries(e.target.value)} />
            {error && <p className="text-xs text-danger">{error}</p>}
            <Button variant="primary" onClick={createDraft}>
              Create draft
            </Button>
          </CardBody>
        </Card>

        <Card className="lg:col-span-7">
          <CardHeader title="Review queue & drafts" subtitle={`${drafts.data.length} draft(s) in register`} />
          <CardBody className="space-y-2.5">
            {drafts.data.length === 0 ? (
              <p className="text-[13px] text-muted">No policy drafts created yet. Create a draft on the left to test the review and publish workflow.</p>
            ) : (
              drafts.data.map((draft) => (
                <div key={draft.draftId} className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-border p-3">
                  <div>
                    <div className="flex items-center gap-2">
                      <Badge tone={STATUS_TONE[draft.status]}>{draft.status}</Badge>
                      <span className="text-[13px] font-semibold text-ink">{draft.version.id}</span>
                    </div>
                    <p className="mt-0.5 text-xs text-muted">
                      Base: {draft.baseVersionId} · Author: {draft.authorId}
                    </p>
                  </div>
                  <Link to={`/admin/policies/${encodeURIComponent(draft.draftId)}`} className="text-xs font-semibold text-accent-strong hover:underline">
                    Review &amp; publish →
                  </Link>
                </div>
              ))
            )}
          </CardBody>
        </Card>
      </div>
    </Page>
  );
}

export function PolicyAdminDetailPage() {
  const { id = '' } = useParams();
  const t = useT();
  const role = useSession((s) => s.role);
  const navigate = useNavigate();

  const versions = useAsync(() => services.listPolicyVersions(), [], true);
  const drafts = useAsync(() => services.listPolicyAdminDrafts({ role }), [role], role === 'POLICY_ADMIN');
  const impact = useAsync(() => services.getPolicyImpact(drafts.data?.find((d) => d.draftId === id)?.baseVersionId ?? 'ATAP-2026', { role }), [id, role, drafts.data], role === 'POLICY_ADMIN');

  const [reviewerId, setReviewerId] = useState('policy-reviewer-demo');
  const [reviewNotes, setReviewNotes] = useState('Clause diff and test outcomes verified for demo publication.');
  const [actionError, setActionError] = useState<string | null>(null);

  if (role !== 'POLICY_ADMIN') {
    return (
      <Page title={t('nav.policyAdmin')}>
        <UnauthorisedState action={<ButtonLink to="/app/policy" variant="primary">Back to Policy Centre</ButtonLink>} />
      </Page>
    );
  }

  if (versions.status === 'loading' || versions.status === 'idle' || drafts.status === 'loading' || drafts.status === 'idle') {
    return <Page title={t('nav.policyAdmin')}><LoadingBlock rows={5} /></Page>;
  }

  const draft: PolicyDraft | undefined = drafts.data?.find((d) => d.draftId === decodeURIComponent(id));
  if (!draft) {
    return (
      <Page title={t('nav.policyAdmin')}>
        <ErrorState error={{ code: 'NOT_FOUND', message: `Policy draft "${id}" not found.`, retryable: false, requestId: 'P02-ADMIN' }} />
      </Page>
    );
  }

  const baseVersion = versions.data?.find((v) => v.id === draft.baseVersionId);
  const diffs = baseVersion ? comparePolicyVersions(baseVersion, draft.version) : [];

  async function runAction(fn: () => Promise<unknown>) {
    try {
      setActionError(null);
      await fn();
      drafts.reload();
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Action failed.');
    }
  }

  return (
    <Page title={`${draft.version.id} · ${t('nav.policyAdmin')}`}>
      <PageHeader
        meta={
          <>
            <Badge tone={STATUS_TONE[draft.status]}>{draft.status}</Badge>
            <Badge tone="neutral">Base: {draft.baseVersionId}</Badge>
          </>
        }
        title={`Policy Version Review: ${draft.version.id}`}
        subtitle="Publication requires passed tests and an independent reviewer (author cannot self-approve)."
        actions={
          <ButtonLink to="/admin/policies" variant="secondary" icon={<ArrowLeft size={14} />}>
            All drafts
          </ButtonLink>
        }
      />

      <div className="space-y-5">
        <SimulationBanner kind="demo">
          Policy Admin sees reference-only impact IDs ({impact.data?.length ?? 0} scenario/snapshot references). Private enterprise bills and financials are excluded.
        </SimulationBanner>

        {actionError && <p className="rounded-lg border border-[#f8c4c4] bg-danger-soft px-3.5 py-2 text-xs text-danger">{actionError}</p>}

        <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
          <Card className="lg:col-span-7">
            <CardHeader title="Version diff & required tests" action={<FileDiff size={16} className="text-muted" />} />
            <CardBody className="space-y-4">
              {diffs.length > 0 ? (
                <div className="space-y-2">
                  {diffs.map((d) => (
                    <div key={String(d.field)} className="rounded-lg border border-border bg-surface-sunken p-2.5 text-xs">
                      <p className="font-semibold text-ink">{String(d.field)}</p>
                      <p className="mt-1 text-danger">- {d.before}</p>
                      <p className="text-success">+ {d.after}</p>
                    </div>
                  ))}
                </div>
              ) : (
                <p className="text-xs text-muted">No field differences from {draft.baseVersionId}.</p>
              )}

              <div className="space-y-2 border-t border-border pt-3">
                <div className="flex items-center justify-between">
                  <h3 className="text-[13px] font-semibold text-ink">Required test suite ({draft.requiredTestIds.length})</h3>
                  <Button size="sm" variant="secondary" onClick={() => void runAction(() => services.runPolicyAdminTests(draft.draftId, 'qa-runner-demo', { role }))}>
                    Run required tests
                  </Button>
                </div>
                {draft.testOutcomes.map((outcome) => (
                  <div key={outcome.testId} className="flex items-center justify-between rounded border border-border px-3 py-1.5 text-xs">
                    <span className="font-mono text-ink">{outcome.testId}</span>
                    <Badge tone={outcome.passed ? 'success' : 'danger'}>{outcome.passed ? 'PASS' : 'FAIL'}</Badge>
                  </div>
                ))}
              </div>
            </CardBody>
          </Card>

          <Card className="lg:col-span-5">
            <CardHeader title="Review & publication workflow" />
            <CardBody className="space-y-3">
              <TextInput label="Reviewer ID (must differ from author)" value={reviewerId} onChange={(e) => setReviewerId(e.target.value)} />
              <TextInput label="Reviewer notes" value={reviewNotes} onChange={(e) => setReviewNotes(e.target.value)} />
              <div className="flex flex-wrap gap-2 pt-1">
                <Button
                  size="sm"
                  variant="secondary"
                  disabled={draft.status !== 'DRAFT'}
                  onClick={() => void runAction(() => services.submitPolicyAdminDraft(draft.draftId, draft.authorId, { role }))}
                >
                  Submit for review
                </Button>
                <Button
                  size="sm"
                  variant="primary"
                  disabled={draft.status !== 'IN_REVIEW'}
                  icon={<CheckCircle2 size={14} />}
                  onClick={() => void runAction(() => services.reviewPolicyAdminDraft(draft.draftId, 'ACCEPT', reviewerId, reviewNotes, { role }))}
                >
                  Accept
                </Button>
                <Button
                  size="sm"
                  variant="danger"
                  disabled={draft.status !== 'IN_REVIEW'}
                  onClick={() => void runAction(() => services.reviewPolicyAdminDraft(draft.draftId, 'REJECT', reviewerId, reviewNotes, { role }))}
                >
                  Reject
                </Button>
                <Button
                  size="sm"
                  variant="dark"
                  disabled={draft.status !== 'ACCEPTED'}
                  icon={<ShieldCheck size={14} />}
                  onClick={() => void runAction(() => services.publishPolicyAdminDraft(draft.draftId, reviewerId, { role }))}
                >
                  Publish (demo)
                </Button>
              </div>

              {draft.status === 'PUBLISHED_DEMO' && baseVersion && (
                <div className="border-t border-border pt-3">
                  <Button
                    size="sm"
                    variant="secondary"
                    icon={<RotateCcw size={14} />}
                    onClick={() =>
                      void runAction(async () => {
                        const rollback = await services.rollbackPolicyAdminVersion(
                          draft.version.id,
                          baseVersion.id,
                          `${draft.version.id}-ROLLBACK`,
                          'policy-author-demo',
                          { role },
                        );
                        navigate(`/admin/policies/${encodeURIComponent(rollback.draftId)}`);
                      })
                    }
                  >
                    Create rollback successor
                  </Button>
                </div>
              )}

              <div className="border-t border-border pt-3">
                <h3 className="mb-1.5 text-xs font-semibold text-ink">Audit history</h3>
                <ul className="space-y-1 text-xs text-muted">
                  {draft.history.map((h, i) => (
                    <li key={`${h.action}-${i}`}>
                      <span className="font-medium text-ink">{h.action}</span> by {h.actorId}
                    </li>
                  ))}
                </ul>
              </div>
            </CardBody>
          </Card>
        </div>
      </div>
    </Page>
  );
}
