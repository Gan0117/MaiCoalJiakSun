import { Page } from '@/components/layout/Page';
import { useT } from '@/i18n';

/** Assessment: smart site and energy assessment. Build the page content inside <Page>. */
export default function AssessmentPage() {
  const t = useT();
  return <Page title={t('nav.assessment')} />;
}
