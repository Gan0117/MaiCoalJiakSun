import { humanize } from '@/lib/humanize';
import { Page } from '@/components/layout/Page';
import { EmptyState, ErrorState, LoadingBlock } from '@/components/feedback/States';
import { Badge } from '@/components/ui/Badge';
import { ButtonLink } from '@/components/ui/Button';
import { PageHeader } from '@/components/ui/Card';
import { useP02Project } from '@/hooks/useP02Project';
import { useT } from '@/i18n';
import { EnergyAssessmentSection } from '@/features/energy/EnergyAssessmentSection';

export default function EvidenceReviewPage() {
  const t = useT();
  const { project, status, error, reload } = useP02Project();

  if (status === 'loading' || status === 'idle') {
    return (
      <Page title={t('nav.assessment')}>
        <LoadingBlock rows={4} />
      </Page>
    );
  }

  if (error) {
    return (
      <Page title={t('nav.assessment')}>
        <ErrorState error={error} onRetry={reload} />
      </Page>
    );
  }

  if (!project) {
    return (
      <Page title={t('nav.assessment')}>
        <EmptyState
          title="No project selected"
          body="Select a project from the Factory Map to review evidence and energy assessment results."
          action={<ButtonLink to="/app/explore" variant="primary">{t('nav.factoryMap')}</ButtonLink>}
        />
      </Page>
    );
  }

  return (
    <Page title={`${project.name} · Evidence & Energy Review`}>
      <PageHeader
        meta={
          <>
            <Badge tone="sim">Demo data</Badge>
            <Badge tone="neutral">{humanize(project.mode)}</Badge>
          </>
        }
        title="Evidence Review & Energy Assessment"
        subtitle="Demand, yield and energy balance by evidence quality."
      />
      <div className="space-y-6">
        <div data-p01-slot="evidence-review" />
        <EnergyAssessmentSection />
      </div>
    </Page>
  );
}
